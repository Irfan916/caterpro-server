import { Router, Response } from 'express';
import { verifyToken, verifyCustomer, AuthRequest } from '../middleware/auth';
import { CateringPackage } from '../models/Package';
import { Booking } from '../models/Booking';
import { Payment } from '../models/Payment';
import { Review } from '../models/Review';
import { Favorite } from '../models/Favorite';
import { cleanString, isValidId, serverError, toNumber } from '../utils/helpers';

const router = Router();

// ---------------------------------------------------------------- bookings

// POST /api/bookings — server validates and computes the total; any
// client-sent amount/price is ignored.
router.post('/bookings', verifyToken, verifyCustomer, async (req: AuthRequest, res: Response) => {
  try {
    const body = req.body ?? {};
    if (!isValidId(body.packageId)) {
      return res.status(400).json({ message: 'A valid packageId is required.' });
    }
    const pkg: any = await CateringPackage.findOne({
      _id: body.packageId,
      isVisible: true,
    }).lean();
    if (!pkg) return res.status(404).json({ message: 'Package not found' });

    const eventType = cleanString(body.eventType);
    const eventLocation = cleanString(body.eventLocation);
    if (!eventType) return res.status(400).json({ message: 'Event type is required.' });
    if (!eventLocation) return res.status(400).json({ message: 'Event location is required.' });

    const eventDate = new Date(body.eventDate);
    if (Number.isNaN(eventDate.getTime())) {
      return res.status(400).json({ message: 'A valid event date is required.' });
    }
    if (eventDate.getTime() <= Date.now()) {
      return res.status(400).json({ message: 'Event date must be in the future.' });
    }

    const guestCount = Math.floor(toNumber(body.guestCount));
    if (!Number.isFinite(guestCount) || guestCount <= 0) {
      return res.status(400).json({ message: 'Guest count must be a positive number.' });
    }
    if (guestCount < pkg.minGuests) {
      return res.status(400).json({
        message: `This package requires at least ${pkg.minGuests} guests.`,
      });
    }

    const booking = await Booking.create({
      packageId: pkg._id,
      packageName: pkg.name,
      packageImage: pkg.image,
      pricePerPerson: pkg.pricePerPerson,
      menuItems: pkg.menuItems,
      category: pkg.category,
      customerEmail: req.user!.email,
      customerName: req.user!.name ?? '',
      customerPhone: cleanString(body.customerPhone) || req.user!.phone || '',
      managerEmail: pkg.managerEmail,
      businessName: pkg.businessName ?? '',
      eventType,
      eventDate,
      eventLocation,
      guestCount,
      specialInstructions: cleanString(body.specialInstructions),
      totalAmount: pkg.pricePerPerson * guestCount,
      bookingStatus: 'pending',
      paymentStatus: 'pending',
      statusHistory: [{ status: 'pending', at: new Date() }],
    });

    res.status(201).json({ booking });
  } catch (error) {
    serverError(res, error, 'Create booking failed:');
  }
});

// GET /api/my-bookings
router.get('/my-bookings', verifyToken, verifyCustomer, async (req: AuthRequest, res: Response) => {
  try {
    const bookings = await Booking.find({ customerEmail: req.user!.email })
      .sort({ createdAt: -1 })
      .lean();
    res.json({ bookings });
  } catch (error) {
    serverError(res, error, 'List my bookings failed:');
  }
});

// GET /api/my-bookings/:id — own only, else 404
router.get('/my-bookings/:id', verifyToken, verifyCustomer, async (req: AuthRequest, res: Response) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(404).json({ message: 'Booking not found' });
    }
    const booking = await Booking.findOne({
      _id: req.params.id,
      customerEmail: req.user!.email,
    }).lean();
    if (!booking) return res.status(404).json({ message: 'Booking not found' });
    res.json(booking);
  } catch (error) {
    serverError(res, error, 'Get my booking failed:');
  }
});

// PATCH /api/my-bookings/:id/cancel — pending only
router.patch(
  '/my-bookings/:id/cancel',
  verifyToken,
  verifyCustomer,
  async (req: AuthRequest, res: Response) => {
    try {
      if (!isValidId(req.params.id)) {
        return res.status(404).json({ message: 'Booking not found' });
      }
      const booking = await Booking.findOne({
        _id: req.params.id,
        customerEmail: req.user!.email,
      });
      if (!booking) return res.status(404).json({ message: 'Booking not found' });
      if (booking.bookingStatus !== 'pending') {
        return res
          .status(400)
          .json({ message: 'Only a pending booking request can be cancelled.' });
      }
      booking.bookingStatus = 'cancelled';
      booking.statusHistory.push({ status: 'cancelled', at: new Date() } as any);
      await booking.save();
      res.json({ message: 'Booking cancelled.', booking });
    } catch (error) {
      serverError(res, error, 'Cancel booking failed:');
    }
  }
);

// GET /api/customer/overview
router.get(
  '/customer/overview',
  verifyToken,
  verifyCustomer,
  async (req: AuthRequest, res: Response) => {
    try {
      const email = req.user!.email;
      const [totalBookings, pendingRequests, confirmedBookings, completedEvents, paidRows, recentBookings] =
        await Promise.all([
          Booking.countDocuments({ customerEmail: email }),
          Booking.countDocuments({ customerEmail: email, bookingStatus: 'pending' }),
          Booking.countDocuments({ customerEmail: email, bookingStatus: 'confirmed' }),
          Booking.countDocuments({ customerEmail: email, bookingStatus: 'completed' }),
          Payment.aggregate([
            { $match: { customerEmail: email, status: 'paid' } },
            { $group: { _id: null, totalPaid: { $sum: '$amount' } } },
          ]),
          Booking.find({ customerEmail: email }).sort({ createdAt: -1 }).limit(5).lean(),
        ]);
      res.json({
        totalBookings,
        pendingRequests,
        confirmedBookings,
        completedEvents,
        totalPaid: paidRows[0]?.totalPaid ?? 0,
        recentBookings,
      });
    } catch (error) {
      serverError(res, error, 'Customer overview failed:');
    }
  }
);

// ----------------------------------------------------------------- reviews

// POST /api/reviews — completed + paid own booking only, one per booking
router.post('/reviews', verifyToken, verifyCustomer, async (req: AuthRequest, res: Response) => {
  try {
    const body = req.body ?? {};
    if (!isValidId(body.bookingId)) {
      return res.status(400).json({ message: 'A valid bookingId is required.' });
    }
    const rating = toNumber(body.rating);
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ message: 'Rating must be between 1 and 5.' });
    }
    const comment = cleanString(body.comment);
    if (!comment) return res.status(400).json({ message: 'A comment is required.' });

    const booking: any = await Booking.findOne({
      _id: body.bookingId,
      customerEmail: req.user!.email,
    }).lean();
    if (!booking) return res.status(404).json({ message: 'Booking not found' });
    if (booking.bookingStatus !== 'completed' || booking.paymentStatus !== 'paid') {
      return res.status(400).json({
        message: 'You can review a booking only after the event is completed and paid for.',
      });
    }

    const existing = await Review.findOne({ bookingId: booking._id }).lean();
    if (existing) {
      return res.status(409).json({ message: 'You have already reviewed this booking.' });
    }

    const review = await Review.create({
      customerName: req.user!.name || booking.customerName || 'CaterPro Customer',
      customerImage: req.user!.image ?? '',
      customerEmail: req.user!.email,
      rating,
      comment,
      packageId: booking.packageId,
      packageName: booking.packageName,
      bookingId: booking._id,
    });
    res.status(201).json({ message: 'Review submitted. Thank you!', review });
  } catch (error: any) {
    if (error?.code === 11000) {
      return res.status(409).json({ message: 'You have already reviewed this booking.' });
    }
    serverError(res, error, 'Create review failed:');
  }
});

// --------------------------------------------------------------- favorites

// GET /api/favorites — with package snapshots
router.get('/favorites', verifyToken, verifyCustomer, async (req: AuthRequest, res: Response) => {
  try {
    const favorites: any[] = await Favorite.find({ customerEmail: req.user!.email })
      .sort({ createdAt: -1 })
      .lean();
    const packages = await CateringPackage.find({
      _id: { $in: favorites.map((favorite) => favorite.packageId) },
    }).lean();
    const byId = new Map(packages.map((pkg: any) => [String(pkg._id), pkg]));
    res.json({
      favorites: favorites.map((favorite) => ({
        ...favorite,
        package: byId.get(String(favorite.packageId)) ?? null,
      })),
    });
  } catch (error) {
    serverError(res, error, 'List favorites failed:');
  }
});

// POST /api/favorites { packageId }
router.post('/favorites', verifyToken, verifyCustomer, async (req: AuthRequest, res: Response) => {
  try {
    const packageId = req.body?.packageId;
    if (!isValidId(packageId)) {
      return res.status(400).json({ message: 'A valid packageId is required.' });
    }
    const pkg: any = await CateringPackage.findOne({ _id: packageId, isVisible: true }).lean();
    if (!pkg) return res.status(404).json({ message: 'Package not found' });

    const existing = await Favorite.findOne({
      customerEmail: req.user!.email,
      packageId: pkg._id,
    }).lean();
    if (existing) {
      return res.json({ message: 'Package is already in your favorites.', favorite: existing });
    }

    const favorite = await Favorite.create({
      customerEmail: req.user!.email,
      packageId: pkg._id,
      packageName: pkg.name,
      packageImage: pkg.image,
      category: pkg.category,
      pricePerPerson: pkg.pricePerPerson,
      minGuests: pkg.minGuests,
      businessName: pkg.businessName ?? '',
    });
    res.status(201).json({ message: 'Added to favorites.', favorite });
  } catch (error: any) {
    if (error?.code === 11000) {
      return res.json({ message: 'Package is already in your favorites.' });
    }
    serverError(res, error, 'Add favorite failed:');
  }
});

// DELETE /api/favorites/:packageId
router.delete(
  '/favorites/:packageId',
  verifyToken,
  verifyCustomer,
  async (req: AuthRequest, res: Response) => {
    try {
      if (!isValidId(req.params.packageId)) {
        return res.status(400).json({ message: 'A valid packageId is required.' });
      }
      await Favorite.deleteOne({
        customerEmail: req.user!.email,
        packageId: req.params.packageId,
      });
      res.json({ message: 'Removed from favorites.' });
    } catch (error) {
      serverError(res, error, 'Remove favorite failed:');
    }
  }
);

export default router;
