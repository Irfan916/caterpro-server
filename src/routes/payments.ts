import { Router, Response } from 'express';
import Stripe from 'stripe';
import { verifyToken, verifyCustomer, AuthRequest } from '../middleware/auth';
import { Booking } from '../models/Booking';
import { Payment } from '../models/Payment';
import { isValidId, serverError } from '../utils/helpers';

const router = Router();
router.use('/payments', verifyToken, verifyCustomer);
router.use('/my-payments', verifyToken, verifyCustomer);

const NOT_CONFIGURED =
  'Online payment is not configured yet. Please contact the CaterPro team to complete your payment.';

const getStripe = (): Stripe | null => {
  const key = process.env.STRIPE_SECRET_KEY;
  return key ? new Stripe(key) : null;
};

const clientUrl = () =>
  (process.env.CLIENT_URL || 'http://localhost:3000').split(',')[0].trim().replace(/\/$/, '');

// POST /api/payments/create-checkout-session { bookingId } -> { url }
// Pay-after-service: only a completed, unpaid, own booking can be paid.
// The amount always comes from the booking in the database.
router.post('/payments/create-checkout-session', async (req: AuthRequest, res: Response) => {
  try {
    const { bookingId } = req.body ?? {};
    if (!isValidId(bookingId)) {
      return res.status(400).json({ message: 'A valid bookingId is required.' });
    }
    const booking = await Booking.findById(bookingId);
    if (!booking || booking.customerEmail !== req.user!.email) {
      return res.status(404).json({ message: 'Booking not found' });
    }
    if (booking.paymentStatus === 'paid') {
      return res.status(400).json({ message: 'This booking has already been paid for.' });
    }
    if (booking.bookingStatus !== 'completed') {
      return res.status(400).json({
        message: 'Payment is available only after the event is completed.',
      });
    }

    const stripe = getStripe();
    if (!stripe) return res.status(503).json({ message: NOT_CONFIGURED });

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      payment_method_types: ['card'],
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: 'bdt',
            unit_amount: Math.round(booking.totalAmount * 100),
            product_data: {
              name: booking.packageName,
              description: `CaterPro catering for ${booking.guestCount} guests (${booking.eventType})`,
            },
          },
        },
      ],
      success_url: `${clientUrl()}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${clientUrl()}/payment/cancel`,
      customer_email: req.user!.email,
      metadata: { bookingId: String(booking._id), customerEmail: req.user!.email },
    });

    booking.stripeSessionId = session.id;
    await booking.save();

    res.json({ url: session.url });
  } catch (error) {
    serverError(res, error, 'Create checkout session failed:');
  }
});

// POST /api/payments/verify { sessionId } -> { booking, payment, message }
// Idempotent: verifying an already-paid booking returns the existing payment
// without creating a second one. Unique transactionId/bookingId indexes make
// a duplicate successful payment impossible.
router.post('/payments/verify', async (req: AuthRequest, res: Response) => {
  try {
    const { sessionId } = req.body ?? {};
    if (typeof sessionId !== 'string' || !sessionId) {
      return res.status(400).json({ message: 'A sessionId is required.' });
    }

    const stripe = getStripe();
    if (!stripe) return res.status(503).json({ message: NOT_CONFIGURED });

    const session = await stripe.checkout.sessions.retrieve(sessionId);

    let booking = await Booking.findOne({ stripeSessionId: sessionId });
    if (!booking && session.metadata?.bookingId && isValidId(session.metadata.bookingId)) {
      booking = await Booking.findById(session.metadata.bookingId);
    }
    if (!booking || booking.customerEmail !== req.user!.email) {
      return res.status(404).json({ message: 'Booking not found for this payment session' });
    }

    // Idempotent: already verified once
    if (booking.paymentStatus === 'paid') {
      const payment = await Payment.findOne({ bookingId: booking._id });
      return res.json({ message: 'Payment already verified', booking, payment });
    }

    if (session.payment_status !== 'paid') {
      return res.status(400).json({ message: 'Payment has not been completed yet.' });
    }
    if (
      typeof session.amount_total === 'number' &&
      session.amount_total !== Math.round(booking.totalAmount * 100)
    ) {
      return res.status(400).json({ message: 'Paid amount does not match the booking total.' });
    }

    const transactionId =
      typeof session.payment_intent === 'string'
        ? session.payment_intent
        : session.payment_intent?.id ?? session.id;

    let payment;
    try {
      payment = await Payment.create({
        bookingId: booking._id,
        customerEmail: booking.customerEmail,
        customerName: booking.customerName ?? '',
        managerEmail: booking.managerEmail,
        amount: booking.totalAmount,
        currency: session.currency || 'bdt',
        transactionId,
        method: 'card',
        status: 'paid',
        paidAt: new Date(),
      });
    } catch (error: any) {
      if (error?.code === 11000) {
        // Concurrent verify won the race — reuse its payment record.
        payment =
          (await Payment.findOne({ transactionId })) ??
          (await Payment.findOne({ bookingId: booking._id }));
        if (!payment) throw error;
      } else {
        throw error;
      }
    }

    booking.paymentStatus = 'paid';
    booking.stripeSessionId = sessionId;
    await booking.save();

    res.json({ message: 'Payment verified successfully', booking, payment });
  } catch (error) {
    serverError(res, error, 'Verify payment failed:');
  }
});

// GET /api/my-payments
router.get('/my-payments', async (req: AuthRequest, res: Response) => {
  try {
    const payments = await Payment.find({ customerEmail: req.user!.email })
      .sort({ paidAt: -1, createdAt: -1 })
      .lean();
    res.json({ payments });
  } catch (error) {
    serverError(res, error, 'List my payments failed:');
  }
});

export default router;
