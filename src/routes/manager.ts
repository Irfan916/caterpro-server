import { Router, Response } from 'express';
import { verifyToken, verifyManager, AuthRequest } from '../middleware/auth';
import { CateringPackage } from '../models/Package';
import { Booking, BOOKING_STATUSES, NEXT_STATUS } from '../models/Booking';
import { Payment } from '../models/Payment';
import { cleanString, isValidId, serverError } from '../utils/helpers';
import { parsePackageInput, resolveCategory } from '../utils/packageInput';
import {
  awaitingPaymentTotals,
  monthlyRevenue,
  paymentTotals,
  popularPackages,
  statusDistribution,
} from '../utils/analytics';

const router = Router();
router.use('/manager', verifyToken, verifyManager);

// GET /api/manager/overview — aggregation pipelines, scoped to this manager
router.get('/manager/overview', async (req: AuthRequest, res: Response) => {
  try {
    const email = req.user!.email;
    const bookingMatch = { managerEmail: email };
    const [
      totalPackages,
      totalRequests,
      confirmedBookings,
      completedEvents,
      totals,
      awaiting,
      monthly,
      distribution,
      popular,
    ] = await Promise.all([
      CateringPackage.countDocuments({ managerEmail: email }),
      Booking.countDocuments(bookingMatch),
      Booking.countDocuments({ ...bookingMatch, bookingStatus: 'confirmed' }),
      Booking.countDocuments({ ...bookingMatch, bookingStatus: 'completed' }),
      paymentTotals(bookingMatch),
      awaitingPaymentTotals(bookingMatch),
      monthlyRevenue(bookingMatch),
      statusDistribution(bookingMatch),
      popularPackages(bookingMatch),
    ]);
    res.json({
      totalPackages,
      totalRequests,
      confirmedBookings,
      completedEvents,
      totalRevenue: totals.totalRevenue,
      successfulTransactions: totals.successfulTransactions,
      awaitingPayment: awaiting.awaitingPayment,
      awaitingPaymentAmount: awaiting.awaitingPaymentAmount,
      monthlyRevenue: monthly,
      statusDistribution: distribution,
      popularPackages: popular,
    });
  } catch (error) {
    serverError(res, error, 'Manager overview failed:');
  }
});

// ------------------------------------------------------------ own packages

// GET /api/manager/packages — own packages, including hidden ones
router.get('/manager/packages', async (req: AuthRequest, res: Response) => {
  try {
    const packages = await CateringPackage.find({ managerEmail: req.user!.email })
      .sort({ createdAt: -1 })
      .lean();
    res.json({ packages });
  } catch (error) {
    serverError(res, error, 'List manager packages failed:');
  }
});

// POST /api/manager/packages
router.post('/manager/packages', async (req: AuthRequest, res: Response) => {
  try {
    const { data, error } = parsePackageInput(req.body ?? {}, false);
    if (error || !data) return res.status(400).json({ message: error });
    const categoryError = await resolveCategory(data);
    if (categoryError) return res.status(400).json({ message: categoryError });

    const pkg = await CateringPackage.create({
      ...data,
      managerEmail: req.user!.email,
      managerName: req.user!.name ?? '',
      businessName: req.user!.businessName || cleanString(req.body?.businessName) || '',
    });
    res.status(201).json({ message: 'Package created successfully.', package: pkg });
  } catch (error) {
    serverError(res, error, 'Create package failed:');
  }
});

// PATCH /api/manager/packages/:id — own only
router.patch('/manager/packages/:id', async (req: AuthRequest, res: Response) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(404).json({ message: 'Package not found' });
    }
    const { data, error } = parsePackageInput(req.body ?? {}, true);
    if (error || !data) return res.status(400).json({ message: error });
    const categoryError = await resolveCategory(data);
    if (categoryError) return res.status(400).json({ message: categoryError });

    const pkg = await CateringPackage.findOneAndUpdate(
      { _id: req.params.id, managerEmail: req.user!.email },
      {
        $set: {
          ...data,
          managerName: req.user!.name ?? '',
          ...(req.user!.businessName ? { businessName: req.user!.businessName } : {}),
        },
      },
      { new: true, runValidators: true }
    );
    if (!pkg) return res.status(404).json({ message: 'Package not found' });
    res.json({ message: 'Package updated successfully.', package: pkg });
  } catch (error) {
    serverError(res, error, 'Update package failed:');
  }
});

// DELETE /api/manager/packages/:id — own only; blocked when bookings exist
router.delete('/manager/packages/:id', async (req: AuthRequest, res: Response) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(404).json({ message: 'Package not found' });
    }
    const pkg = await CateringPackage.findOne({
      _id: req.params.id,
      managerEmail: req.user!.email,
    }).lean();
    if (!pkg) return res.status(404).json({ message: 'Package not found' });

    const bookings = await Booking.countDocuments({ packageId: pkg._id });
    if (bookings > 0) {
      return res.status(409).json({
        message:
          'This package has bookings and cannot be deleted. Hide it instead so booking history stays intact.',
      });
    }
    await CateringPackage.deleteOne({ _id: pkg._id });
    res.json({ message: 'Package deleted successfully.' });
  } catch (error) {
    serverError(res, error, 'Delete package failed:');
  }
});

// ---------------------------------------------------------- booking requests

// GET /api/manager/bookings?status=
router.get('/manager/bookings', async (req: AuthRequest, res: Response) => {
  try {
    const filter: Record<string, unknown> = { managerEmail: req.user!.email };
    const status = cleanString(req.query.status);
    if (status && (BOOKING_STATUSES as readonly string[]).includes(status)) {
      filter.bookingStatus = status;
    }
    const bookings = await Booking.find(filter).sort({ createdAt: -1 }).lean();
    res.json({ bookings });
  } catch (error) {
    serverError(res, error, 'List manager bookings failed:');
  }
});

const decideBooking = (decision: 'confirmed' | 'rejected') =>
  async (req: AuthRequest, res: Response) => {
    try {
      if (!isValidId(req.params.id)) {
        return res.status(404).json({ message: 'Booking not found' });
      }
      const booking = await Booking.findOne({
        _id: req.params.id,
        managerEmail: req.user!.email,
      });
      if (!booking) return res.status(404).json({ message: 'Booking not found' });
      if (booking.bookingStatus !== 'pending') {
        return res
          .status(400)
          .json({ message: 'Only a pending booking request can be accepted or rejected.' });
      }
      booking.bookingStatus = decision;
      booking.statusHistory.push({ status: decision, at: new Date() } as any);
      await booking.save();
      res.json({
        message: decision === 'confirmed' ? 'Booking accepted.' : 'Booking rejected.',
        booking,
      });
    } catch (error) {
      serverError(res, error, 'Decide booking failed:');
    }
  };

// PATCH /api/manager/bookings/:id/accept | /reject — pending only
router.patch('/manager/bookings/:id/accept', decideBooking('confirmed'));
router.patch('/manager/bookings/:id/reject', decideBooking('rejected'));

// ------------------------------------------------------------------- events

// GET /api/manager/events — confirmed and beyond
router.get('/manager/events', async (req: AuthRequest, res: Response) => {
  try {
    const events = await Booking.find({
      managerEmail: req.user!.email,
      bookingStatus: { $in: ['confirmed', 'preparation', 'in-progress', 'completed'] },
    })
      .sort({ eventDate: 1 })
      .lean();
    res.json({ events, bookings: events });
  } catch (error) {
    serverError(res, error, 'List manager events failed:');
  }
});

// PATCH /api/manager/events/:id/status { status } — next step only.
// paymentStatus is never touched here; only Stripe verify can mark paid.
router.patch('/manager/events/:id/status', async (req: AuthRequest, res: Response) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(404).json({ message: 'Booking not found' });
    }
    const nextStatus = cleanString(req.body?.status);
    const booking = await Booking.findOne({
      _id: req.params.id,
      managerEmail: req.user!.email,
    });
    if (!booking) return res.status(404).json({ message: 'Booking not found' });

    const allowed = NEXT_STATUS[booking.bookingStatus];
    if (!allowed) {
      return res.status(400).json({
        message: `A ${booking.bookingStatus} booking cannot move to another event status.`,
      });
    }
    if (nextStatus !== allowed) {
      return res.status(400).json({
        message: `Event status can only move one step forward: ${booking.bookingStatus} → ${allowed}.`,
      });
    }
    booking.bookingStatus = allowed;
    booking.statusHistory.push({ status: allowed, at: new Date() } as any);
    await booking.save();
    res.json({ message: `Event status updated to ${allowed}.`, booking });
  } catch (error) {
    serverError(res, error, 'Update event status failed:');
  }
});

// ----------------------------------------------------------------- payments

// GET /api/manager/payments
router.get('/manager/payments', async (req: AuthRequest, res: Response) => {
  try {
    const email = req.user!.email;
    const [payments, totals, awaitingPayment] = await Promise.all([
      Payment.find({ managerEmail: email }).sort({ paidAt: -1, createdAt: -1 }).lean(),
      paymentTotals({ managerEmail: email }),
      Booking.find({
        managerEmail: email,
        bookingStatus: 'completed',
        paymentStatus: 'pending',
      })
        .sort({ eventDate: 1 })
        .lean(),
    ]);
    res.json({
      payments,
      totalRevenue: totals.totalRevenue,
      awaitingPayment,
      awaitingPaymentAmount: awaitingPayment.reduce(
        (sum, booking: any) => sum + (booking.totalAmount ?? 0),
        0
      ),
    });
  } catch (error) {
    serverError(res, error, 'Manager payments failed:');
  }
});

export default router;
