import { Schema, model } from 'mongoose';

export const ROLES = ['customer', 'manager', 'admin'] as const;
export type Role = (typeof ROLES)[number];

// The `user` collection is owned by BetterAuth on the client. This model only
// reads it (and updates profile fields / role / isActive) — never auth fields.
// strict:false so BetterAuth fields (emailVerified, etc.) are preserved.
// Registration always creates role "customer"; only an admin can promote.
const userSchema = new Schema(
  {
    name: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    image: { type: String },
    role: { type: String, enum: [...ROLES], default: 'customer' },
    phone: { type: String, trim: true, default: '' },
    address: { type: String, trim: true, default: '' },
    // Admins can deactivate a manager; deactivated managers are blocked
    // by verifyManager even with a valid token.
    isActive: { type: Boolean, default: true },
    // Catering business profile (managers)
    businessName: { type: String, trim: true, default: '' },
    businessDescription: { type: String, trim: true, default: '' },
    businessImage: { type: String, trim: true, default: '' },
    contactNumber: { type: String, trim: true, default: '' },
    businessAddress: { type: String, trim: true, default: '' },
    createdAt: { type: Date },
  },
  { collection: 'user', strict: false }
);

export const User = model('User', userSchema);

// Shape returned to the client (never leaks BetterAuth internals).
export const toPublicUser = (doc: any) => ({
  _id: doc?._id ? String(doc._id) : undefined,
  id: doc?._id ? String(doc._id) : undefined,
  name: doc?.name ?? '',
  email: doc?.email ?? '',
  image: doc?.image ?? null,
  role: ROLES.includes(doc?.role) ? doc.role : 'customer',
  phone: doc?.phone ?? '',
  address: doc?.address ?? '',
  isActive: doc?.isActive !== false,
  businessName: doc?.businessName ?? '',
  businessDescription: doc?.businessDescription ?? '',
  businessImage: doc?.businessImage ?? '',
  contactNumber: doc?.contactNumber ?? '',
  businessAddress: doc?.businessAddress ?? '',
  createdAt: doc?.createdAt ?? null,
});
