import { Schema, model } from 'mongoose';

const reviewSchema = new Schema(
  {
    customerName: { type: String, required: true, trim: true },
    customerImage: { type: String, default: '' },
    customerEmail: { type: String, trim: true, lowercase: true, default: '' },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, required: true, trim: true },
    packageId: { type: Schema.Types.ObjectId, ref: 'Package' },
    packageName: { type: String, default: '' },
    // Set when the review comes from a completed+paid booking.
    // Unique + sparse: one review per booking, seeded testimonials exempt.
    bookingId: { type: Schema.Types.ObjectId, ref: 'Booking' },
  },
  { timestamps: true }
);

reviewSchema.index({ bookingId: 1 }, { unique: true, sparse: true });
reviewSchema.index({ createdAt: -1 });

export const Review = model('Review', reviewSchema);
