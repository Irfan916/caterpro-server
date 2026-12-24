import { Schema, model } from 'mongoose';
import { menuItemSchema } from './Package';

export const BOOKING_STATUSES = [
  'pending',
  'confirmed',
  'preparation',
  'in-progress',
  'completed',
  'rejected',
  'cancelled',
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const PAYMENT_STATUSES = ['pending', 'paid', 'failed', 'refunded'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

// Forward-only event workflow, one step at a time:
// pending -> confirmed -> preparation -> in-progress -> completed
// (pending can also be rejected by the manager or cancelled by the customer).
export const NEXT_STATUS: Record<string, BookingStatus> = {
  confirmed: 'preparation',
  preparation: 'in-progress',
  'in-progress': 'completed',
};

const bookingSchema = new Schema(
  {
    packageId: { type: Schema.Types.ObjectId, ref: 'Package', required: true },
    // Snapshot at booking time — history survives package edits/deletes.
    packageName: { type: String, required: true },
    packageImage: { type: String, default: '' },
    pricePerPerson: { type: Number, required: true, min: 0 },
    menuItems: { type: [menuItemSchema], default: [] },
    category: { type: String, default: '' },

    customerEmail: { type: String, required: true, trim: true, lowercase: true },
    customerName: { type: String, default: '' },
    customerPhone: { type: String, trim: true, default: '' },
    managerEmail: { type: String, required: true, trim: true, lowercase: true },
    businessName: { type: String, default: '' },

    eventType: { type: String, required: true, trim: true },
    eventDate: { type: Date, required: true },
    eventLocation: { type: String, required: true, trim: true },
    guestCount: { type: Number, required: true, min: 1 },
    specialInstructions: { type: String, trim: true, default: '' },

    // Always computed on the server: pricePerPerson x guestCount.
    totalAmount: { type: Number, required: true, min: 0 },
    bookingStatus: {
      type: String,
      enum: [...BOOKING_STATUSES],
      default: 'pending',
    },
    // "Awaiting payment" = bookingStatus completed + paymentStatus pending.
    // Only Stripe verification can set this to "paid".
    paymentStatus: {
      type: String,
      enum: [...PAYMENT_STATUSES],
      default: 'pending',
    },
    stripeSessionId: { type: String, default: '' },
    statusHistory: {
      type: [
        new Schema(
          {
            status: { type: String, required: true },
            at: { type: Date, default: Date.now },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
  },
  { timestamps: true }
);

bookingSchema.index({ customerEmail: 1, createdAt: -1 });
bookingSchema.index({ managerEmail: 1, createdAt: -1 });
bookingSchema.index({ packageId: 1 });
bookingSchema.index({ bookingStatus: 1, paymentStatus: 1 });
bookingSchema.index({ stripeSessionId: 1 });

export const Booking = model('Booking', bookingSchema);
