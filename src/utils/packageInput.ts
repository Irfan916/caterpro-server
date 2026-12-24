import { Category } from '../models/Category';
import { cleanString, escapeRegex, isValidId, toNumber } from './helpers';

export interface MenuItemInput {
  name: string;
  image: string;
  description: string;
  foodCategory: string;
}

const parseMenuItems = (value: unknown): { items?: MenuItemInput[]; error?: string } => {
  if (!Array.isArray(value) || value.length === 0) {
    return { error: 'At least one menu item is required.' };
  }
  const items: MenuItemInput[] = [];
  for (const raw of value) {
    const item = (raw ?? {}) as Record<string, unknown>;
    const name = cleanString(item.name);
    const foodCategory = cleanString(item.foodCategory);
    if (!name || !foodCategory) {
      return { error: 'Every menu item needs a name and a food category.' };
    }
    items.push({
      name,
      image: cleanString(item.image),
      description: cleanString(item.description),
      foodCategory,
    });
  }
  return { items };
};

/**
 * Whitelist + validate package fields from a request body.
 * Full mode (create) requires the core fields; partial mode (PATCH) only
 * validates the fields that are present. Unknown fields (managerEmail,
 * paymentStatus, totals...) are never copied through.
 */
export const parsePackageInput = (
  body: Record<string, unknown>,
  partial: boolean
): { data?: Record<string, unknown>; error?: string } => {
  const data: Record<string, unknown> = {};
  const has = (key: string) => body[key] !== undefined;

  const requiredStrings: [string, string][] = [
    ['name', 'Package name is required.'],
    ['description', 'Package description is required.'],
    ['image', 'Package image is required.'],
  ];
  for (const [key, message] of requiredStrings) {
    if (has(key) || !partial) {
      const value = cleanString(body[key]);
      if (!value) return { error: message };
      data[key] = value;
    }
  }

  if (has('category') || !partial) {
    const category = cleanString(body.category);
    if (!category && !cleanString(body.categoryId)) {
      return { error: 'Package category is required.' };
    }
    if (category) data.category = category;
  }
  if (has('categoryId')) {
    const categoryId = cleanString(body.categoryId);
    if (categoryId) {
      if (!isValidId(categoryId)) return { error: 'Invalid categoryId.' };
      data.categoryId = categoryId;
    }
  }

  if (has('pricePerPerson') || !partial) {
    const price = toNumber(body.pricePerPerson);
    if (!Number.isFinite(price) || price <= 0) {
      return { error: 'Price per person must be a positive number.' };
    }
    data.pricePerPerson = Math.round(price);
  }
  if (has('minGuests') || !partial) {
    const minGuests = Math.floor(toNumber(body.minGuests));
    if (!Number.isFinite(minGuests) || minGuests <= 0) {
      return { error: 'Minimum guests must be a positive number.' };
    }
    data.minGuests = minGuests;
  }

  if (has('menuItems') || !partial) {
    const { items, error } = parseMenuItems(body.menuItems);
    if (error) return { error };
    data.menuItems = items;
  }

  if (has('additionalInfo')) data.additionalInfo = cleanString(body.additionalInfo);
  if (has('isVisible')) data.isVisible = body.isVisible === true || body.isVisible === 'true';
  if (has('featured')) data.featured = body.featured === true || body.featured === 'true';

  return { data };
};

/**
 * Keep category name and categoryId in sync: a valid categoryId wins (its
 * name is copied in); otherwise look the category up by name so the ref is
 * filled when the category exists. Returns an error string for a bad id.
 */
export const resolveCategory = async (
  data: Record<string, unknown>
): Promise<string | null> => {
  if (data.categoryId) {
    const category: any = await Category.findById(data.categoryId).lean();
    if (!category) return 'Selected category does not exist.';
    data.category = category.name;
    return null;
  }
  if (typeof data.category === 'string' && data.category) {
    const category: any = await Category.findOne({
      name: { $regex: `^${escapeRegex(data.category)}$`, $options: 'i' },
    }).lean();
    if (category) {
      data.category = category.name;
      data.categoryId = category._id;
    }
  }
  return null;
};
