import { Schema, model } from 'mongoose';
import { PAYMENT_STATUSES } from './Booking';

const paymentSchema = new Schema(
  {
    bookingId: { type: Schema.Types.ObjectId, ref: 'Booking', required: true },
    customerEmail: { type: String, required: true, trim: true, lowercase: true },
    customerName: { type: String, default: '' },
    managerEmail: { type: String, required: true, trim: true, lowercase: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'bdt' },
    // Stripe payment intent id — unique, so a duplicate successful payment
    // is impossible even if verify is called twice concurrently.
    transactionId: { type: String, required: true, trim: true },
    method: { type: String, default: 'card' },
    status: { type: String, enum: [...PAYMENT_STATUSES], default: 'paid' },
    paidAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

paymentSchema.index({ transactionId: 1 }, { unique: true });
// One payment record per booking — second guard for idempotent verify.
paymentSchema.index({ bookingId: 1 }, { unique: true });
paymentSchema.index({ managerEmail: 1, paidAt: -1 });
paymentSchema.index({ customerEmail: 1, paidAt: -1 });

export const Payment = model('Payment', paymentSchema);
