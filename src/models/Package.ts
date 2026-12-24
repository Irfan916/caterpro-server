import { Schema, model } from 'mongoose';

// Menu items live inside the package (embedded array) — there is no separate
// menu collection or page, per the brief.
export const menuItemSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    image: { type: String, trim: true, default: '' },
    description: { type: String, trim: true, default: '' },
    // Appetizer | Main Course | Dessert | Beverage | ...
    foodCategory: { type: String, required: true, trim: true },
  },
  { _id: true }
);

const packageSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    // Category name (denormalised for display/filtering) + optional ref.
    category: { type: String, required: true, trim: true },
    categoryId: { type: Schema.Types.ObjectId, ref: 'Category' },
    image: { type: String, required: true, trim: true },
    // Fixed price per person in BDT — no negotiation, no quotation system.
    pricePerPerson: { type: Number, required: true, min: 1 },
    minGuests: { type: Number, required: true, min: 1 },
    menuItems: { type: [menuItemSchema], required: true },
    additionalInfo: { type: String, trim: true, default: '' },
    isVisible: { type: Boolean, default: true },
    featured: { type: Boolean, default: false },
    managerEmail: { type: String, required: true, trim: true, lowercase: true },
    managerName: { type: String, trim: true, default: '' },
    businessName: { type: String, trim: true, default: '' },
  },
  { timestamps: true }
);

packageSchema.index({ isVisible: 1, createdAt: -1 });
packageSchema.index({ managerEmail: 1, createdAt: -1 });
packageSchema.index({ category: 1, isVisible: 1 });
packageSchema.index({ pricePerPerson: 1 });

export const CateringPackage = model('Package', packageSchema);
