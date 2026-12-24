import { Schema, model } from 'mongoose';

// Customer wishlist. Snapshot fields keep the card renderable even if the
// package is later hidden or edited.
const favoriteSchema = new Schema(
  {
    customerEmail: { type: String, required: true, trim: true, lowercase: true },
    packageId: { type: Schema.Types.ObjectId, ref: 'Package', required: true },
    packageName: { type: String, default: '' },
    packageImage: { type: String, default: '' },
    category: { type: String, default: '' },
    pricePerPerson: { type: Number, default: 0 },
    minGuests: { type: Number, default: 0 },
    businessName: { type: String, default: '' },
  },
  { timestamps: true }
);

favoriteSchema.index({ customerEmail: 1, packageId: 1 }, { unique: true });

export const Favorite = model('Favorite', favoriteSchema);
