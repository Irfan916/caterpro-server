import { Router, Response } from 'express';
import { verifyToken, AuthRequest } from '../middleware/auth';
import { User, toPublicUser } from '../models/User';
import { cleanString, serverError } from '../utils/helpers';

const router = Router();
router.use('/profile', verifyToken);

// GET /api/profile
router.get('/profile', async (req: AuthRequest, res: Response) => {
  try {
    const user: any = await User.findOne({ email: req.user!.email }).lean();
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json(toPublicUser(user));
  } catch (error) {
    serverError(res, error, 'Get profile failed:');
  }
});

// PATCH /api/profile — role/email/isActive can never be changed here.
const PROFILE_FIELDS = [
  'name',
  'phone',
  'address',
  'image',
  'businessName',
  'businessDescription',
  'businessImage',
  'contactNumber',
  'businessAddress',
] as const;

router.patch('/profile', async (req: AuthRequest, res: Response) => {
  try {
    const updates: Record<string, string> = {};
    for (const field of PROFILE_FIELDS) {
      if (req.body?.[field] !== undefined) {
        updates[field] = cleanString(req.body[field]);
      }
    }
    if (updates.name !== undefined && !updates.name) {
      return res.status(400).json({ message: 'Name cannot be empty.' });
    }
    const user: any = await User.findOneAndUpdate(
      { email: req.user!.email },
      { $set: updates },
      { new: true }
    ).lean();
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json(toPublicUser(user));
  } catch (error) {
    serverError(res, error, 'Update profile failed:');
  }
});

export default router;
