import { Response } from 'express';
import mongoose from 'mongoose';

export const isValidId = (id: unknown): id is string =>
  typeof id === 'string' && mongoose.Types.ObjectId.isValid(id);

export const escapeRegex = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const serverError = (res: Response, error: unknown, context: string) => {
  console.error(context, error);
  return res.status(500).json({ message: 'Server error' });
};

export const isHttpUrl = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
};

/** Trimmed string value, or '' for anything that is not a string. */
export const cleanString = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

/** Finite number from a number/numeric-string, otherwise NaN. */
export const toNumber = (value: unknown): number => {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '') return Number(value);
  return NaN;
};

export const parsePagination = (
  query: Record<string, unknown>,
  defaultLimit = 12,
  maxLimit = 100
) => {
  const pageRaw = Math.floor(toNumber(query.page));
  const limitRaw = Math.floor(toNumber(query.limit));
  const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;
  const limit =
    Number.isFinite(limitRaw) && limitRaw > 0
      ? Math.min(limitRaw, maxLimit)
      : defaultLimit;
  return { page, limit, skip: (page - 1) * limit };
};

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The last `count` calendar months (oldest first), including the current month. */
export const lastMonths = (count = 6) => {
  const now = new Date();
  const months: { key: string; label: string; start: Date; end: Date }[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const start = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const end = new Date(start.getFullYear(), start.getMonth() + 1, 1);
    months.push({
      key: `${start.getFullYear()}-${start.getMonth()}`,
      label: MONTH_LABELS[start.getMonth()],
      start,
      end,
    });
  }
  return months;
};
