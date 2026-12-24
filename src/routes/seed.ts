import { Router, Request, Response } from 'express';
import { CateringPackage } from '../models/Package';
import { Category } from '../models/Category';
import { seedDatabase } from '../seed';
import { serverError } from '../utils/helpers';

const router = Router();

// POST /api/seed/bootstrap
// One-time production bootstrap: seeds categories/packages/bookings/reviews
// and promotes the demo admin/manager accounts, but only while the catalogue
// is still empty. Once any package or category exists it refuses to run again.
// Register the demo accounts on the client first, then call this once.
router.post('/seed/bootstrap', async (req: Request, res: Response) => {
  try {
    const [packages, categories] = await Promise.all([
      CateringPackage.countDocuments(),
      Category.countDocuments(),
    ]);
    if (packages > 0 || categories > 0) {
      return res.status(409).json({
        message: 'Database already seeded — bootstrap is disabled.',
        packages,
        categories,
      });
    }
    const summary = await seedDatabase();
    return res.status(201).json({ message: 'Seed complete.', ...summary });
  } catch (error: any) {
    if (error?.status === 409) {
      return res.status(409).json({ message: error.message });
    }
    return serverError(res, error, 'seed bootstrap');
  }
});

export default router;
