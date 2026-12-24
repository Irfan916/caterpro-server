import { Router, Response } from 'express';
import { verifyToken, verifyAdmin, AuthRequest } from '../middleware/auth';
import { User, ROLES, toPublicUser } from '../models/User';
import { Category } from '../models/Category';
import { CateringPackage } from '../models/Package';
import { Booking, BOOKING_STATUSES, PAYMENT_STATUSES } from '../models/Booking';
import { Payment } from '../models/Payment';
import {
  cleanString,
  escapeRegex,
  isValidId,
  parsePagination,
  serverError,
} from '../utils/helpers';
import { parsePackageInput, resolveCategory } from '../utils/packageInput';
import {
  awaitingPaymentTotals,
  monthlyRevenue,
  paymentTotals,
  popularPackages,
  statusDistribution,
} from '../utils/analytics';

const router = Router();
router.use('/admin', verifyToken, verifyAdmin);

// GET /api/admin/overview — platform-wide aggregation pipelines
router.get('/admin/overview', async (req: AuthRequest, res: Response) => {
  try {
    const [
      totalCustomers,
      totalManagers,
      totalPackages,
      totalBookings,
      completedEvents,
      totals,
      awaiting,
      monthly,
      distribution,
      popular,
      bookingRows,
      revenueRows,
    ] = await Promise.all([
      User.countDocuments({ role: 'customer' }),
      User.countDocuments({ role: 'manager' }),
      CateringPackage.countDocuments(),
      Booking.countDocuments(),
      Booking.countDocuments({ bookingStatus: 'completed' }),
      paymentTotals({}),
      awaitingPaymentTotals({}),
      monthlyRevenue({}),
      statusDistribution({}),
      popularPackages({}),
      Booking.aggregate([
        { $group: { _id: '$managerEmail', bookings: { $sum: 1 } } },
        { $sort: { bookings: -1 } },
      ]),
      Payment.aggregate([
        { $match: { status: 'paid' } },
        { $group: { _id: '$managerEmail', revenue: { $sum: '$amount' } } },
      ]),
    ]);

    const revenueByManager = new Map(revenueRows.map((row: any) => [row._id, row.revenue]));
    const bookingsPerManager = bookingRows.map((row: any) => ({
      managerEmail: row._id,
      bookings: row.bookings,
      revenue: revenueByManager.get(row._id) ?? 0,
    }));

    res.json({
      totalCustomers,
      totalManagers,
      totalPackages,
      totalBookings,
      completedEvents,
      totalRevenue: totals.totalRevenue,
      successfulTransactions: totals.successfulTransactions,
      awaitingPayment: awaiting.awaitingPayment,
      awaitingPaymentAmount: awaiting.awaitingPaymentAmount,
      monthlyRevenue: monthly,
      statusDistribution: distribution,
      popularPackages: popular,
      bookingsPerManager,
    });
  } catch (error) {
    serverError(res, error, 'Admin overview failed:');
  }
});

// ------------------------------------------------------------------ managers

// GET /api/admin/managers — with package/booking/revenue counts
router.get('/admin/managers', async (req: AuthRequest, res: Response) => {
  try {
    const [managers, packageRows, bookingRows, revenueRows] = await Promise.all([
      User.find({ role: 'manager' }).sort({ createdAt: -1 }).lean(),
      CateringPackage.aggregate([
        { $group: { _id: '$managerEmail', count: { $sum: 1 } } },
      ]),
      Booking.aggregate([{ $group: { _id: '$managerEmail', count: { $sum: 1 } } }]),
      Payment.aggregate([
        { $match: { status: 'paid' } },
        { $group: { _id: '$managerEmail', revenue: { $sum: '$amount' } } },
      ]),
    ]);
    const packagesBy = new Map(packageRows.map((row: any) => [row._id, row.count]));
    const bookingsBy = new Map(bookingRows.map((row: any) => [row._id, row.count]));
    const revenueBy = new Map(revenueRows.map((row: any) => [row._id, row.revenue]));

    res.json({
      managers: managers.map((manager: any) => ({
        ...toPublicUser(manager),
        packageCount: packagesBy.get(manager.email) ?? 0,
        totalPackages: packagesBy.get(manager.email) ?? 0,
        bookingCount: bookingsBy.get(manager.email) ?? 0,
        totalBookings: bookingsBy.get(manager.email) ?? 0,
        totalRevenue: revenueBy.get(manager.email) ?? 0,
      })),
    });
  } catch (error) {
    serverError(res, error, 'List managers failed:');
  }
});

// PATCH /api/admin/managers/:id/active { isActive }
router.patch('/admin/managers/:id/active', async (req: AuthRequest, res: Response) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(404).json({ message: 'Manager not found' });
    }
    if (typeof req.body?.isActive !== 'boolean') {
      return res.status(400).json({ message: 'isActive must be true or false.' });
    }
    const manager: any = await User.findOneAndUpdate(
      { _id: req.params.id, role: 'manager' },
      { $set: { isActive: req.body.isActive } },
      { new: true }
    ).lean();
    if (!manager) return res.status(404).json({ message: 'Manager not found' });
    res.json({
      message: req.body.isActive ? 'Manager activated.' : 'Manager deactivated.',
      user: toPublicUser(manager),
    });
  } catch (error) {
    serverError(res, error, 'Update manager active state failed:');
  }
});

// ----------------------------------------------------------------- customers

// GET /api/admin/customers?search=
router.get('/admin/customers', async (req: AuthRequest, res: Response) => {
  try {
    const filter: Record<string, unknown> = { role: 'customer' };
    const search = cleanString(req.query.search);
    if (search) {
      const regex = { $regex: escapeRegex(search), $options: 'i' };
      filter.$or = [{ name: regex }, { email: regex }];
    }
    const [customers, bookingRows] = await Promise.all([
      User.find(filter).sort({ createdAt: -1 }).lean(),
      Booking.aggregate([{ $group: { _id: '$customerEmail', count: { $sum: 1 } } }]),
    ]);
    const bookingsBy = new Map(bookingRows.map((row: any) => [row._id, row.count]));
    res.json({
      customers: customers.map((customer: any) => ({
        ...toPublicUser(customer),
        bookingCount: bookingsBy.get(customer.email) ?? 0,
        totalBookings: bookingsBy.get(customer.email) ?? 0,
      })),
    });
  } catch (error) {
    serverError(res, error, 'List customers failed:');
  }
});

// PATCH /api/admin/users/:id/role { role } — an admin cannot demote themselves
router.patch('/admin/users/:id/role', async (req: AuthRequest, res: Response) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(404).json({ message: 'User not found' });
    }
    const role = cleanString(req.body?.role);
    if (!(ROLES as readonly string[]).includes(role)) {
      return res
        .status(400)
        .json({ message: 'Role must be customer, manager or admin.' });
    }
    const target: any = await User.findById(req.params.id).lean();
    if (!target) return res.status(404).json({ message: 'User not found' });
    if (target.email === req.user!.email && role !== 'admin') {
      return res.status(400).json({ message: 'You cannot demote yourself.' });
    }
    const user: any = await User.findByIdAndUpdate(
      req.params.id,
      { $set: { role, ...(role === 'manager' ? { isActive: true } : {}) } },
      { new: true }
    ).lean();
    res.json({ message: `Role updated to ${role}.`, user: toPublicUser(user) });
  } catch (error) {
    serverError(res, error, 'Update user role failed:');
  }
});

// ------------------------------------------------------------------ packages

// GET /api/admin/packages?search=&category= — all packages, including hidden
router.get('/admin/packages', async (req: AuthRequest, res: Response) => {
  try {
    const filter: Record<string, unknown> = {};
    const search = cleanString(req.query.search);
    if (search) {
      const regex = { $regex: escapeRegex(search), $options: 'i' };
      filter.$or = [
        { name: regex },
        { description: regex },
        { category: regex },
        { businessName: regex },
        { managerEmail: regex },
      ];
    }
    const category = cleanString(req.query.category);
    if (category && category.toLowerCase() !== 'all') {
      filter.category = { $regex: escapeRegex(category), $options: 'i' };
    }
    const { page, limit, skip } = parsePagination(
      req.query as Record<string, unknown>,
      100,
      200
    );
    const [packages, total] = await Promise.all([
      CateringPackage.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      CateringPackage.countDocuments(filter),
    ]);
    res.json({ packages, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) });
  } catch (error) {
    serverError(res, error, 'List admin packages failed:');
  }
});

// PATCH /api/admin/packages/:id — any package field incl. isVisible/featured
router.patch('/admin/packages/:id', async (req: AuthRequest, res: Response) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(404).json({ message: 'Package not found' });
    }
    const { data, error } = parsePackageInput(req.body ?? {}, true);
    if (error || !data) return res.status(400).json({ message: error });
    const categoryError = await resolveCategory(data);
    if (categoryError) return res.status(400).json({ message: categoryError });

    const managerEmail = cleanString(req.body?.managerEmail).toLowerCase();
    if (managerEmail) data.managerEmail = managerEmail;
    const businessName = cleanString(req.body?.businessName);
    if (businessName) data.businessName = businessName;

    const pkg = await CateringPackage.findByIdAndUpdate(
      req.params.id,
      { $set: data },
      { new: true, runValidators: true }
    );
    if (!pkg) return res.status(404).json({ message: 'Package not found' });
    res.json({ message: 'Package updated successfully.', package: pkg });
  } catch (error) {
    serverError(res, error, 'Admin update package failed:');
  }
});

// DELETE /api/admin/packages/:id — 409 when bookings exist
router.delete('/admin/packages/:id', async (req: AuthRequest, res: Response) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(404).json({ message: 'Package not found' });
    }
    const pkg = await CateringPackage.findById(req.params.id).lean();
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
    serverError(res, error, 'Admin delete package failed:');
  }
});

// ---------------------------------------------------------------- categories

const parseCategoryInput = (body: Record<string, unknown>, partial: boolean) => {
  const data: Record<string, string> = {};
  if (body.name !== undefined || !partial) {
    const name = cleanString(body.name);
    if (!name) return { error: 'Category name is required.' };
    data.name = name;
  }
  if (body.description !== undefined) data.description = cleanString(body.description);
  if (body.image !== undefined) data.image = cleanString(body.image);
  return { data };
};

const categoryNameTaken = async (name: string, excludeId?: string) => {
  const existing: any = await Category.findOne({
    name: { $regex: `^${escapeRegex(name)}$`, $options: 'i' },
  }).lean();
  return Boolean(existing && String(existing._id) !== excludeId);
};

// POST /api/admin/categories
router.post('/admin/categories', async (req: AuthRequest, res: Response) => {
  try {
    const { data, error } = parseCategoryInput(req.body ?? {}, false);
    if (error || !data) return res.status(400).json({ message: error });
    if (await categoryNameTaken(data.name)) {
      return res.status(409).json({ message: 'A category with this name already exists.' });
    }
    const category = await Category.create({
      name: data.name,
      description: data.description ?? '',
      image: data.image ?? '',
    });
    res.status(201).json({ message: 'Category created successfully.', category });
  } catch (error) {
    serverError(res, error, 'Create category failed:');
  }
});

// PATCH /api/admin/categories/:id
router.patch('/admin/categories/:id', async (req: AuthRequest, res: Response) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(404).json({ message: 'Category not found' });
    }
    const { data, error } = parseCategoryInput(req.body ?? {}, true);
    if (error || !data) return res.status(400).json({ message: error });
    if (data.name && (await categoryNameTaken(data.name, req.params.id))) {
      return res.status(409).json({ message: 'A category with this name already exists.' });
    }
    const category = await Category.findByIdAndUpdate(
      req.params.id,
      { $set: data },
      { new: true, runValidators: true }
    );
    if (!category) return res.status(404).json({ message: 'Category not found' });
    // Keep the denormalised category name on packages in sync after a rename.
    if (data.name) {
      await CateringPackage.updateMany(
        { categoryId: category._id },
        { $set: { category: data.name } }
      );
    }
    res.json({ message: 'Category updated successfully.', category });
  } catch (error) {
    serverError(res, error, 'Update category failed:');
  }
});

// DELETE /api/admin/categories/:id — 409 when packages use it
router.delete('/admin/categories/:id', async (req: AuthRequest, res: Response) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(404).json({ message: 'Category not found' });
    }
    const category: any = await Category.findById(req.params.id).lean();
    if (!category) return res.status(404).json({ message: 'Category not found' });
    const packages = await CateringPackage.countDocuments({
      $or: [
        { categoryId: category._id },
        { category: { $regex: `^${escapeRegex(category.name)}$`, $options: 'i' } },
      ],
    });
    if (packages > 0) {
      return res.status(409).json({
        message: 'Packages are using this category, so it cannot be deleted.',
      });
    }
    await Category.deleteOne({ _id: category._id });
    res.json({ message: 'Category deleted successfully.' });
  } catch (error) {
    serverError(res, error, 'Delete category failed:');
  }
});

// ------------------------------------------------------------------ bookings

// GET /api/admin/bookings?search=&manager=&date=&paymentStatus=&bookingStatus=
router.get('/admin/bookings', async (req: AuthRequest, res: Response) => {
  try {
    const filter: Record<string, unknown> = {};

    const search = cleanString(req.query.search);
    if (search) {
      const regex = { $regex: escapeRegex(search), $options: 'i' };
      filter.$or = [
        { customerName: regex },
        { customerEmail: regex },
        { packageName: regex },
        { businessName: regex },
      ];
    }

    const manager = cleanString(req.query.manager);
    if (manager) {
      filter.managerEmail = { $regex: escapeRegex(manager), $options: 'i' };
    }

    const date = cleanString(req.query.date);
    const dateMatch = date.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (dateMatch) {
      // Interpret the picked day in Bangladesh time (UTC+6).
      const start = new Date(
        Date.UTC(Number(dateMatch[1]), Number(dateMatch[2]) - 1, Number(dateMatch[3])) -
          6 * 60 * 60 * 1000
      );
      const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
      filter.eventDate = { $gte: start, $lt: end };
    }

    const paymentStatus = cleanString(req.query.paymentStatus);
    if (paymentStatus && (PAYMENT_STATUSES as readonly string[]).includes(paymentStatus)) {
      filter.paymentStatus = paymentStatus;
    }
    const bookingStatus = cleanString(req.query.bookingStatus);
    if (bookingStatus && (BOOKING_STATUSES as readonly string[]).includes(bookingStatus)) {
      filter.bookingStatus = bookingStatus;
    }

    const bookings = await Booking.find(filter).sort({ createdAt: -1 }).lean();
    res.json({ bookings });
  } catch (error) {
    serverError(res, error, 'List admin bookings failed:');
  }
});

// -------------------------------------------------------------- transactions

// GET /api/admin/transactions?status=
router.get('/admin/transactions', async (req: AuthRequest, res: Response) => {
  try {
    const filter: Record<string, unknown> = {};
    const status = cleanString(req.query.status);
    if (status && (PAYMENT_STATUSES as readonly string[]).includes(status)) {
      filter.status = status;
    }
    const [payments, totals] = await Promise.all([
      Payment.find(filter).sort({ paidAt: -1, createdAt: -1 }).lean(),
      paymentTotals({}),
    ]);
    res.json({ payments, totalRevenue: totals.totalRevenue });
  } catch (error) {
    serverError(res, error, 'List transactions failed:');
  }
});

export default router;
