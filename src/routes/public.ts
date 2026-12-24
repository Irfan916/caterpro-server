import { Router, Request, Response } from 'express';
import { dbState } from '../config/db';
import { CateringPackage } from '../models/Package';
import { Category } from '../models/Category';
import { Review } from '../models/Review';
import { Booking } from '../models/Booking';
import { User } from '../models/User';
import {
  cleanString,
  escapeRegex,
  isValidId,
  parsePagination,
  serverError,
  toNumber,
} from '../utils/helpers';

const router = Router();

export const healthHandler = (req: Request, res: Response) => {
  res.json({
    status: 'ok',
    message: 'CaterPro Server is running!',
    db: dbState(),
    stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
    aiConfigured: Boolean(process.env.GEMINI_API_KEY),
  });
};

// GET /api/health
router.get('/health', healthHandler);

// GET /api/packages?search=&category=&minPrice=&maxPrice=&sort=&page=&limit=&featured=
// Visible packages only; search/filter/sort/pagination all run in MongoDB.
router.get('/packages', async (req: Request, res: Response) => {
  try {
    const filter: Record<string, unknown> = { isVisible: true };

    const search = cleanString(req.query.search);
    if (search) {
      const regex = { $regex: escapeRegex(search), $options: 'i' };
      filter.$or = [{ name: regex }, { description: regex }, { category: regex }, { businessName: regex }];
    }

    const category = cleanString(req.query.category);
    if (category && category.toLowerCase() !== 'all') {
      // Contains-match so "Wedding" also finds "Wedding Catering".
      filter.category = { $regex: escapeRegex(category), $options: 'i' };
    }

    const minPrice = toNumber(req.query.minPrice);
    const maxPrice = toNumber(req.query.maxPrice);
    if (Number.isFinite(minPrice) || Number.isFinite(maxPrice)) {
      const range: Record<string, number> = {};
      if (Number.isFinite(minPrice)) range.$gte = minPrice;
      if (Number.isFinite(maxPrice)) range.$lte = maxPrice;
      filter.pricePerPerson = range;
    }

    if (req.query.featured === 'true') filter.featured = true;

    const sortParam = cleanString(req.query.sort);
    const sort: Record<string, 1 | -1> =
      sortParam === 'price-asc'
        ? { pricePerPerson: 1, createdAt: -1 }
        : sortParam === 'price-desc'
          ? { pricePerPerson: -1, createdAt: -1 }
          : { createdAt: -1 }; // newest (default)

    const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
    const [packages, total] = await Promise.all([
      CateringPackage.find(filter).sort(sort).skip(skip).limit(limit).lean(),
      CateringPackage.countDocuments(filter),
    ]);

    res.json({
      packages,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  } catch (error) {
    serverError(res, error, 'List packages failed:');
  }
});

// GET /api/packages/:id — visible packages only
router.get('/packages/:id', async (req: Request, res: Response) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(404).json({ message: 'Package not found' });
    }
    const pkg = await CateringPackage.findOne({ _id: req.params.id, isVisible: true }).lean();
    if (!pkg) return res.status(404).json({ message: 'Package not found' });
    res.json(pkg);
  } catch (error) {
    serverError(res, error, 'Get package failed:');
  }
});

// GET /api/categories
router.get('/categories', async (req: Request, res: Response) => {
  try {
    const [categories, counts] = await Promise.all([
      Category.find().sort({ createdAt: 1 }).lean(),
      CateringPackage.aggregate([
        { $match: { isVisible: true } },
        { $group: { _id: '$category', count: { $sum: 1 } } },
      ]),
    ]);
    const countByName = new Map(counts.map((row: any) => [row._id, row.count]));
    res.json({
      categories: categories.map((category: any) => ({
        ...category,
        packageCount: countByName.get(category.name) ?? 0,
      })),
    });
  } catch (error) {
    serverError(res, error, 'List categories failed:');
  }
});

// GET /api/reviews?limit=
router.get('/reviews', async (req: Request, res: Response) => {
  try {
    const { limit } = parsePagination(req.query as Record<string, unknown>, 20, 50);
    const reviews = await Review.find().sort({ createdAt: -1 }).limit(limit).lean();
    res.json({ reviews });
  } catch (error) {
    serverError(res, error, 'List reviews failed:');
  }
});

// GET /api/stats — home page counters
router.get('/stats', async (req: Request, res: Response) => {
  try {
    const [totalPackages, totalManagers, totalCustomers, totalBookings, completedEvents] =
      await Promise.all([
        CateringPackage.countDocuments({ isVisible: true }),
        User.countDocuments({ role: 'manager' }),
        User.countDocuments({ role: 'customer' }),
        Booking.countDocuments(),
        Booking.countDocuments({ bookingStatus: 'completed' }),
      ]);
    res.json({ totalPackages, totalManagers, totalCustomers, totalBookings, completedEvents });
  } catch (error) {
    serverError(res, error, 'Stats failed:');
  }
});

export default router;
