import { Booking } from '../models/Booking';
import { Payment } from '../models/Payment';
import { lastMonths } from './helpers';

/**
 * Aggregation-pipeline analytics shared by the manager and admin overviews.
 * `match` scopes the data (e.g. { managerEmail } for one manager, {} for all).
 */

/** Revenue per month for the last 6 months (zero-filled), from paid payments. */
export const monthlyRevenue = async (match: Record<string, unknown>) => {
  const months = lastMonths(6);
  const rows = await Payment.aggregate([
    {
      $match: {
        ...match,
        status: 'paid',
        paidAt: { $gte: months[0].start, $lt: months[months.length - 1].end },
      },
    },
    {
      $group: {
        _id: { year: { $year: '$paidAt' }, month: { $month: '$paidAt' } },
        revenue: { $sum: '$amount' },
      },
    },
  ]);
  const byKey = new Map<string, number>(
    rows.map((row: any) => [`${row._id.year}-${row._id.month - 1}`, row.revenue])
  );
  return months.map((month) => ({
    month: month.label,
    revenue: byKey.get(month.key) ?? 0,
  }));
};

/** Booking counts grouped by bookingStatus. */
export const statusDistribution = async (match: Record<string, unknown>) => {
  const rows = await Booking.aggregate([
    { $match: match },
    { $group: { _id: '$bookingStatus', count: { $sum: 1 } } },
    { $sort: { count: -1 } },
  ]);
  return rows.map((row: any) => ({ status: row._id, count: row.count }));
};

/** Most-booked packages (by snapshot name), top 5. */
export const popularPackages = async (match: Record<string, unknown>) => {
  const rows = await Booking.aggregate([
    { $match: match },
    { $group: { _id: '$packageName', bookings: { $sum: 1 } } },
    { $sort: { bookings: -1 } },
    { $limit: 5 },
  ]);
  return rows.map((row: any) => ({ packageName: row._id, bookings: row.bookings }));
};

/** Total paid revenue + successful transaction count for a payment match. */
export const paymentTotals = async (match: Record<string, unknown>) => {
  const rows = await Payment.aggregate([
    { $match: { ...match, status: 'paid' } },
    { $group: { _id: null, totalRevenue: { $sum: '$amount' }, count: { $sum: 1 } } },
  ]);
  return {
    totalRevenue: rows[0]?.totalRevenue ?? 0,
    successfulTransactions: rows[0]?.count ?? 0,
  };
};

/** Completed-but-unpaid bookings: count + amount still owed. */
export const awaitingPaymentTotals = async (match: Record<string, unknown>) => {
  const rows = await Booking.aggregate([
    { $match: { ...match, bookingStatus: 'completed', paymentStatus: 'pending' } },
    { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: '$totalAmount' } } },
  ]);
  return {
    awaitingPayment: rows[0]?.count ?? 0,
    awaitingPaymentAmount: rows[0]?.amount ?? 0,
  };
};
