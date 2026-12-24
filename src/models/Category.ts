import { Schema, model } from 'mongoose';

// Categories are admin-managed CRUD (not a fixed enum). Seeded with the five
// brief categories: Wedding, Corporate, Birthday, Outdoor, Family Gathering.
const categorySchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true, default: '' },
    image: { type: String, trim: true, default: '' },
  },
  { timestamps: true }
);

categorySchema.index({ name: 1 });

export const Category = model('Category', categorySchema);
