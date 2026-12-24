import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { Category } from './models/Category';
import { CateringPackage } from './models/Package';
import { Booking } from './models/Booking';
import { Payment } from './models/Payment';
import { Review } from './models/Review';
import { User } from './models/User';

/**
 * One-time seed: 5 categories, 15 packages (14 visible + 1 hidden draft)
 * from 3 catering businesses, bookings in every state, payments spread over
 * recent months (so revenue charts have data) and 8 reviews.
 *
 * Demo accounts register through the client first; seeding then promotes
 * ADMIN_EMAIL (default admin@caterpro.demo) to admin and the three demo
 * manager emails to manager with their business profiles, if those users
 * already exist. Refuses to run once any package/category exists.
 */

const img = (id: string) =>
  `https://images.unsplash.com/photo-${id}?q=80&w=1200&auto=format&fit=crop`;

const daysFromNow = (days: number, hour = 18) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(hour, 0, 0, 0);
  return date;
};

const BUSINESSES = {
  rahman: {
    managerEmail: 'manager@caterpro.demo',
    managerName: 'Arif Rahman',
    businessName: 'Rahman Catering House',
    businessDescription:
      'Family-run Dhaka caterer specialising in grand wedding feasts and traditional Bangladeshi menus since 2012.',
    businessImage: img('1552566626-52f8b828add9'),
    contactNumber: '+880 1711-234567',
    businessAddress: 'House 12, Road 5, Dhanmondi, Dhaka 1205',
  },
  spice: {
    managerEmail: 'spice@caterpro.demo',
    managerName: 'Nusrat Jahan',
    businessName: 'Spice Route Events',
    businessDescription:
      'Bold flavours and polished service for weddings, corporate events and rooftop evenings across Dhaka.',
    businessImage: img('1414235077428-338989a2e8c0'),
    contactNumber: '+880 1819-345678',
    businessAddress: 'Level 4, Gulshan Avenue, Gulshan-1, Dhaka 1212',
  },
  green: {
    managerEmail: 'green@caterpro.demo',
    managerName: 'Tanvir Hasan',
    businessName: 'Green Leaf Caterers',
    businessDescription:
      'Fresh, lighter menus with garden and picnic catering, corporate lunches and family brunches.',
    businessImage: img('1466978913421-501180b1ec31'),
    contactNumber: '+880 1912-456789',
    businessAddress: 'Sector 11, Uttara, Dhaka 1230',
  },
} as const;

type BusinessKey = keyof typeof BUSINESSES;

// [name, foodCategory, description]
type MenuTuple = [string, string, string];
const menu = (items: MenuTuple[]) =>
  items.map(([name, foodCategory, description]) => ({
    name,
    foodCategory,
    description,
    image: '',
  }));

const CATEGORIES = [
  {
    name: 'Wedding Catering',
    description:
      'Grand wedding, walima and reception feasts with traditional kacchi, roast and rezala menus for hundreds of guests.',
    image: img('1511795409834-ef04bbd61622'),
  },
  {
    name: 'Corporate Catering',
    description:
      'Office lunches, conferences and boardroom buffets delivered on time, every time.',
    image: img('1517248135467-4c7edcad34c4'),
  },
  {
    name: 'Birthday Catering',
    description:
      'Colourful birthday spreads for kids and grown-ups, from snack stations to full dinners.',
    image: img('1530103862676-de8c9debad1d'),
  },
  {
    name: 'Outdoor Catering',
    description:
      'Garden picnics, rooftop grills and open-air BBQ with live counters under the sky.',
    image: img('1464366400600-7168b8af9bc3'),
  },
  {
    name: 'Family Gathering',
    description:
      'Warm dawat and brunch menus for family reunions, get-togethers and house parties.',
    image: img('1490645935967-10de6ba17061'),
  },
];

interface PackageSeed {
  key: string;
  business: BusinessKey;
  name: string;
  description: string;
  category: string;
  image: string;
  pricePerPerson: number;
  minGuests: number;
  featured?: boolean;
  isVisible?: boolean;
  additionalInfo: string;
  menuItems: MenuTuple[];
}

const PACKAGES: PackageSeed[] = [
  {
    key: 'royal-wedding',
    business: 'rahman',
    name: 'Royal Wedding Feast',
    description:
      'Our signature wedding spread: fragrant shahi kacchi biryani, chicken roast and beef rezala served by an experienced wedding team with full table service.',
    category: 'Wedding Catering',
    image: img('1519225421980-715cb0215aed'),
    pricePerPerson: 1250,
    minGuests: 200,
    featured: true,
    additionalInfo: 'Includes serving staff, crockery and chafing dishes. Tasting session for two before booking confirmation.',
    menuItems: [
      ['Jali Kebab', 'Appetizer', 'Crisp minced-beef kebabs with a lacy egg coating.'],
      ['Shahi Kacchi Biryani', 'Main Course', 'Layered basmati with tender mutton, saffron and beresta, sealed and slow-cooked.'],
      ['Chicken Roast', 'Main Course', 'Old-Dhaka style chicken roast in a rich, lightly sweet gravy.'],
      ['Beef Rezala', 'Main Course', 'Beef simmered in a white yoghurt and whole-spice gravy.'],
      ['Borhani', 'Beverage', 'Spiced yoghurt drink to cut through the richness.'],
      ['Firni', 'Dessert', 'Chilled rice pudding with cardamom and pistachio.'],
      ['Shahi Tukra', 'Dessert', 'Fried bread soaked in saffron milk with nuts.'],
      ['Mixed Salad', 'Salad', 'Cucumber, tomato, onion and green chilli with lemon.'],
    ],
  },
  {
    key: 'classic-walima',
    business: 'spice',
    name: 'Classic Walima Package',
    description:
      'A complete walima menu built around morog polao and beef rezala, with borhani and firni — the flavours every guest expects, done properly.',
    category: 'Wedding Catering',
    image: img('1465495976277-4387d4b0b4c6'),
    pricePerPerson: 950,
    minGuests: 150,
    featured: true,
    additionalInfo: 'Buffet or table service. Extra live kebab counter available on request.',
    menuItems: [
      ['Chicken Shami Kebab', 'Appetizer', 'Soft chicken and lentil patties with mint chutney.'],
      ['Morog Polao', 'Main Course', 'Fragrant polao rice with a whole spiced chicken piece per guest.'],
      ['Beef Rezala', 'Main Course', 'Slow-cooked beef in a creamy white gravy.'],
      ['Egg Curry', 'Main Course', 'Boiled eggs in a homestyle onion-tomato curry.'],
      ['Borhani', 'Beverage', 'Classic spiced yoghurt drink.'],
      ['Firni', 'Dessert', 'Set rice pudding served in clay cups.'],
      ['Garden Salad', 'Salad', 'Fresh seasonal vegetables with a light dressing.'],
    ],
  },
  {
    key: 'elegant-reception',
    business: 'green',
    name: 'Elegant Reception Dinner',
    description:
      'A refined continental-leaning reception dinner with grilled mains, fresh salads and plated desserts for an elegant evening.',
    category: 'Wedding Catering',
    image: img('1414235077428-338989a2e8c0'),
    pricePerPerson: 1450,
    minGuests: 100,
    additionalInfo: 'Plated or buffet service with uniformed waiters. Vegetarian mains included for up to 20% of guests.',
    menuItems: [
      ['Chicken Satay Skewers', 'Appetizer', 'Grilled chicken skewers with peanut sauce.'],
      ['Cream of Mushroom Soup', 'Appetizer', 'Silky mushroom soup with garlic croutons.'],
      ['Herb-Grilled Chicken', 'Main Course', 'Chicken breast with rosemary jus and seasonal vegetables.'],
      ['Beef Steak with Pepper Sauce', 'Main Course', 'Sliced beef steak, pepper sauce and mashed potato.'],
      ['Butter Rice', 'Main Course', 'Golden butter rice with herbs.'],
      ['Fresh Mint Lemonade', 'Beverage', 'House lemonade with mint and soda.'],
      ['Chocolate Mousse', 'Dessert', 'Dark chocolate mousse with whipped cream.'],
      ['Caesar Salad', 'Salad', 'Crisp lettuce, parmesan and garlic dressing.'],
    ],
  },
  {
    key: 'corporate-lunch',
    business: 'green',
    name: 'Corporate Lunch Express',
    description:
      'A dependable office lunch: chicken tehari, egg curry and salad, packed hot and delivered to your office right on schedule.',
    category: 'Corporate Catering',
    image: img('1546069901-ba9599a7e63c'),
    pricePerPerson: 450,
    minGuests: 50,
    featured: true,
    additionalInfo: 'Weekday delivery across Dhaka. Individual boxed meals available.',
    menuItems: [
      ['Chicken Tehari', 'Main Course', 'Mustard-oil tehari with chicken and green chilli.'],
      ['Egg Curry', 'Main Course', 'Homestyle egg curry, one egg per guest.'],
      ['Mixed Vegetable', 'Main Course', 'Seasonal vegetables in a light panch phoron tempering.'],
      ['Fresh Salad', 'Salad', 'Cucumber, carrot and lemon wedges.'],
      ['Soft Drink', 'Beverage', 'Chilled soft drink per guest.'],
      ['Mishti Doi', 'Dessert', 'Sweet baked yoghurt in individual cups.'],
    ],
  },
  {
    key: 'boardroom-buffet',
    business: 'rahman',
    name: 'Executive Boardroom Buffet',
    description:
      'A polished buffet for leadership meetings and client lunches — continental mains, fresh juices and quiet, professional service.',
    category: 'Corporate Catering',
    image: img('1552566626-52f8b828add9'),
    pricePerPerson: 850,
    minGuests: 30,
    additionalInfo: 'Setup completed 45 minutes before service. Coffee and tea station included.',
    menuItems: [
      ['Grilled Chicken Sandwich Bites', 'Appetizer', 'Mini sandwiches with grilled chicken and herb mayo.'],
      ['Chicken Alfredo Pasta', 'Main Course', 'Penne in a creamy parmesan sauce with grilled chicken.'],
      ['Beef Stir-Fry', 'Main Course', 'Wok-tossed beef with peppers and soy glaze.'],
      ['Garlic Butter Rice', 'Main Course', 'Steamed rice finished with garlic butter.'],
      ['Fresh Orange Juice', 'Beverage', 'Freshly squeezed orange juice.'],
      ['Coffee & Tea', 'Beverage', 'Espresso, cappuccino and masala tea station.'],
      ['Fruit Custard', 'Dessert', 'Seasonal fruit folded through vanilla custard.'],
    ],
  },
  {
    key: 'conference-catering',
    business: 'spice',
    name: 'Annual Conference Catering',
    description:
      'Full-day conference catering for large teams: morning snacks, a hearty buffet lunch and afternoon tea, run like clockwork.',
    category: 'Corporate Catering',
    image: img('1517248135467-4c7edcad34c4'),
    pricePerPerson: 650,
    minGuests: 100,
    additionalInfo: 'Includes registration-desk coffee, lunch buffet and afternoon snacks for one full day.',
    menuItems: [
      ['Vegetable Singara', 'Appetizer', 'Flaky pastry with spiced potato and peas.'],
      ['Chicken Biryani', 'Main Course', 'Dhaka-style chicken biryani with aloo and egg.'],
      ['Beef Bhuna', 'Main Course', 'Dry-fried beef bhuna with whole spices.'],
      ['Dal Tadka', 'Main Course', 'Yellow dal with a garlic and red-chilli tempering.'],
      ['Masala Tea', 'Beverage', 'Spiced milk tea served through the day.'],
      ['Bottled Water', 'Beverage', 'Mineral water per guest.'],
      ['Jilapi', 'Dessert', 'Crisp, syrup-soaked jilapi made fresh on site.'],
    ],
  },
  {
    key: 'kids-birthday',
    business: 'green',
    name: 'Kids Birthday Party Pack',
    description:
      'A joyful kids birthday spread with mini burgers, chicken fry and a chocolate fountain — sized for little hands and big appetites.',
    category: 'Birthday Catering',
    image: img('1530103862676-de8c9debad1d'),
    pricePerPerson: 550,
    minGuests: 30,
    featured: true,
    additionalInfo: 'Kid-height buffet counters and paper goods included. Birthday cake can be added on request.',
    menuItems: [
      ['Mini Chicken Burgers', 'Appetizer', 'Small soft buns with crispy chicken and cheese.'],
      ['Chicken Fry', 'Main Course', 'Golden fried chicken pieces, mild spice.'],
      ['Chicken Fried Rice', 'Main Course', 'Wok fried rice with chicken, egg and vegetables.'],
      ['French Fries', 'Appetizer', 'Crispy fries with ketchup and mayo.'],
      ['Fruit Punch', 'Beverage', 'Sweet mixed-fruit punch, served chilled.'],
      ['Chocolate Cupcakes', 'Dessert', 'Chocolate cupcakes with sprinkles.'],
      ['Jelly Cups', 'Dessert', 'Wobbly fruit jelly in rainbow colours.'],
    ],
  },
  {
    key: 'grand-birthday',
    business: 'rahman',
    name: 'Grand Birthday Celebration',
    description:
      'A full dinner celebration for milestone birthdays: kebabs to start, kacchi and roast for the main event, and classic sweets to finish.',
    category: 'Birthday Catering',
    image: img('1464349153735-7db50ed83c84'),
    pricePerPerson: 800,
    minGuests: 50,
    additionalInfo: 'Includes buffet setup, serving staff and a decorated dessert table.',
    menuItems: [
      ['Beef Shami Kebab', 'Appetizer', 'Hand-pounded beef and chana dal kebabs.'],
      ['Chicken Kacchi Biryani', 'Main Course', 'Layered chicken kacchi with saffron rice.'],
      ['Chicken Roast', 'Main Course', 'Sweet-savoury roast chicken, wedding style.'],
      ['Beef Rezala', 'Main Course', 'White-gravy beef rezala.'],
      ['Borhani', 'Beverage', 'Spiced yoghurt drink.'],
      ['Firni', 'Dessert', 'Chilled firni with rose water.'],
      ['Roshogolla', 'Dessert', 'Soft cottage-cheese balls in light syrup.'],
    ],
  },
  {
    key: 'sweet-sixteen',
    business: 'spice',
    name: 'Sweet Sixteen Soirée',
    description:
      'A stylish teen birthday menu with pasta, sliders and mocktails — fun food that still feels grown-up.',
    category: 'Birthday Catering',
    image: img('1470337458703-46ad1756a187'),
    pricePerPerson: 700,
    minGuests: 40,
    additionalInfo: 'Mocktail bar with two signature drinks included.',
    menuItems: [
      ['Cheese Sliders', 'Appetizer', 'Mini beef sliders with cheddar and pickles.'],
      ['Chicken Alfredo Pasta', 'Main Course', 'Creamy pasta with grilled chicken strips.'],
      ['BBQ Chicken Wings', 'Appetizer', 'Smoky glazed chicken wings.'],
      ['Garlic Bread', 'Appetizer', 'Toasted garlic butter bread.'],
      ['Virgin Mint Mojito', 'Beverage', 'Mint, lime and soda over crushed ice.'],
      ['Blue Lagoon Mocktail', 'Beverage', 'Electric-blue citrus mocktail.'],
      ['Brownie Bites', 'Dessert', 'Fudgy brownie squares with chocolate sauce.'],
    ],
  },
  {
    key: 'garden-picnic',
    business: 'green',
    name: 'Garden Picnic & BBQ',
    description:
      'Live BBQ counters in your garden or a rented venue: kebabs and tikka off the grill with naan, salads and chilled drinks.',
    category: 'Outdoor Catering',
    image: img('1555939594-58d7cb561ad1'),
    pricePerPerson: 750,
    minGuests: 50,
    featured: true,
    additionalInfo: 'We bring grills, counters and shade umbrellas. Rain backup plan discussed at booking.',
    menuItems: [
      ['Chicken Tikka Kebab', 'Appetizer', 'Char-grilled marinated chicken tikka.'],
      ['Beef Sheek Kebab', 'Appetizer', 'Minced beef sheek kebabs from the live grill.'],
      ['Grilled Corn', 'Appetizer', 'Butter and chilli-salt grilled corn.'],
      ['Butter Naan', 'Main Course', 'Fresh tandoor naan brushed with butter.'],
      ['Chicken Chaap', 'Main Course', 'Old-Dhaka chicken chaap in spiced gravy.'],
      ['Mint Raita', 'Salad', 'Cooling yoghurt with mint and cucumber.'],
      ['Lemon Iced Tea', 'Beverage', 'House-brewed lemon iced tea.'],
      ['Kulfi', 'Dessert', 'Dense malai kulfi on sticks.'],
    ],
  },
  {
    key: 'rooftop-grill',
    business: 'spice',
    name: 'Rooftop Evening Grill',
    description:
      'An evening rooftop grill with premium kebabs, chaap and mocktails as the city lights come on.',
    category: 'Outdoor Catering',
    image: img('1466978913421-501180b1ec31'),
    pricePerPerson: 1100,
    minGuests: 40,
    additionalInfo: 'Evening service from 6pm. Fairy-light and counter setup included.',
    menuItems: [
      ['Reshmi Kebab', 'Appetizer', 'Silky chicken reshmi kebabs with cream and cheese.'],
      ['Beef Boti Kebab', 'Appetizer', 'Cubed beef boti kebabs, charcoal finished.'],
      ['Chicken Chaap', 'Main Course', 'Rich chaap gravy with whole spices.'],
      ['Rumali Roti', 'Main Course', 'Paper-thin handkerchief rotis.'],
      ['Onion & Green Chilli Salad', 'Salad', 'The classic kebab-house accompaniment.'],
      ['Watermelon Cooler', 'Beverage', 'Fresh watermelon, mint and lime cooler.'],
      ['Falooda', 'Dessert', 'Rose falooda with vermicelli and ice cream.'],
    ],
  },
  {
    key: 'family-dawat',
    business: 'rahman',
    name: 'Family Dawat Special',
    description:
      'A generous family dawat menu: polao, roast, rezala and sweets, just like a big family lunch at home — without the cooking.',
    category: 'Family Gathering',
    image: img('1565557623262-b51c2513a641'),
    pricePerPerson: 600,
    minGuests: 30,
    featured: true,
    additionalInfo: 'Home delivery with chafing dishes, or full service at your venue.',
    menuItems: [
      ['Vegetable Pakora', 'Appetizer', 'Crisp mixed-vegetable fritters with tamarind chutney.'],
      ['Shahi Polao', 'Main Course', 'Ghee polao with raisins and beresta.'],
      ['Chicken Roast', 'Main Course', 'Classic wedding-style chicken roast.'],
      ['Beef Rezala', 'Main Course', 'White-gravy beef rezala.'],
      ['Mixed Vegetable Curry', 'Main Course', 'Seasonal vegetables in a homestyle curry.'],
      ['Borhani', 'Beverage', 'Spiced yoghurt drink.'],
      ['Mishti Doi', 'Dessert', 'Bogura-style sweet baked yoghurt.'],
    ],
  },
  {
    key: 'family-brunch',
    business: 'green',
    name: 'Weekend Family Brunch',
    description:
      'A relaxed weekend brunch of luchi, alur dom, tehari and fresh juices for slow family mornings.',
    category: 'Family Gathering',
    image: img('1490645935967-10de6ba17061'),
    pricePerPerson: 500,
    minGuests: 30,
    additionalInfo: 'Morning service from 9am. Fresh luchi fried on site.',
    menuItems: [
      ['Luchi', 'Main Course', 'Puffed deep-fried bread, made fresh in batches.'],
      ['Alur Dom', 'Main Course', 'Spiced baby-potato curry.'],
      ['Chicken Tehari', 'Main Course', 'Mustard-oil chicken tehari.'],
      ['Egg Omelette Station', 'Appetizer', 'Made-to-order omelettes with onion and chilli.'],
      ['Fresh Orange Juice', 'Beverage', 'Freshly squeezed juice.'],
      ['Masala Tea', 'Beverage', 'Spiced milk tea.'],
      ['Seasonal Fruit Platter', 'Dessert', 'Cut seasonal fruits with chaat masala.'],
    ],
  },
  {
    key: 'tehari-house-party',
    business: 'spice',
    name: 'Traditional Tehari House Party',
    description:
      'Beef tehari the old-Dhaka way, with borhani and firni — the house-party menu everyone asks for by name.',
    category: 'Family Gathering',
    image: img('1563379091339-03b21ab4a4f8'),
    pricePerPerson: 350,
    minGuests: 50,
    additionalInfo: 'Delivered hot in sealed deghs. Serving spoons and plates included.',
    menuItems: [
      ['Beef Tehari', 'Main Course', 'Mustard-oil beef tehari with baby potatoes and green chilli.'],
      ['Egg Curry', 'Main Course', 'One spiced egg per guest.'],
      ['Mixed Salad', 'Salad', 'Onion, cucumber and lemon salad.'],
      ['Borhani', 'Beverage', 'Spiced yoghurt drink.'],
      ['Firni', 'Dessert', 'Chilled rice pudding in clay cups.'],
    ],
  },
  {
    key: 'monsoon-draft',
    business: 'rahman',
    name: 'Seasonal Monsoon Menu (Draft)',
    description:
      'A rainy-season khichuri and ilish menu still being finalised — not yet open for booking.',
    category: 'Outdoor Catering',
    image: img('1504674900247-0877df9cc836'),
    pricePerPerson: 900,
    minGuests: 60,
    isVisible: false,
    additionalInfo: 'Draft package — hidden from customers until the menu is final.',
    menuItems: [
      ['Beguni', 'Appetizer', 'Crisp battered aubergine fritters.'],
      ['Bhuna Khichuri', 'Main Course', 'Rich moong-dal khichuri with ghee.'],
      ['Ilish Bhaja', 'Main Course', 'Fried hilsa with green chilli and onion.'],
      ['Beef Kala Bhuna', 'Main Course', 'Dark, slow-fried Chattogram-style beef.'],
      ['Lebur Shorbot', 'Beverage', 'Lemon and mint cooler.'],
      ['Payesh', 'Dessert', 'Slow-cooked rice and milk payesh.'],
    ],
  },
];

const CUSTOMERS = {
  demo: { email: 'customer@caterpro.demo', name: 'Rahim Uddin', phone: '+880 1712-345678' },
  fatema: { email: 'fatema@caterpro.demo', name: 'Fatema Akter', phone: '+880 1813-456789' },
  karim: { email: 'karim@caterpro.demo', name: 'Abdul Karim', phone: '+880 1914-567890' },
  sharmin: { email: 'sharmin@caterpro.demo', name: 'Sharmin Sultana', phone: '+880 1615-678901' },
} as const;

interface BookingSeed {
  key: string;
  packageKey: string;
  customer: keyof typeof CUSTOMERS;
  status: string;
  paymentStatus: 'pending' | 'paid';
  eventInDays: number;
  guestCount: number;
  eventType: string;
  eventLocation: string;
  specialInstructions?: string;
}

const BOOKINGS: BookingSeed[] = [
  { key: 'demo-pending-wedding', packageKey: 'royal-wedding', customer: 'demo', status: 'pending', paymentStatus: 'pending', eventInDays: 45, guestCount: 300, eventType: 'Wedding', eventLocation: 'International Convention City Bashundhara, Dhaka', specialInstructions: 'Separate seating arrangement for elderly guests, please.' },
  { key: 'demo-confirmed-birthday', packageKey: 'grand-birthday', customer: 'demo', status: 'confirmed', paymentStatus: 'pending', eventInDays: 12, guestCount: 80, eventType: 'Birthday', eventLocation: 'Dhanmondi Community Hall, Dhaka' },
  { key: 'demo-preparation-corporate', packageKey: 'corporate-lunch', customer: 'demo', status: 'preparation', paymentStatus: 'pending', eventInDays: 3, guestCount: 60, eventType: 'Corporate Lunch', eventLocation: 'Gulshan-1 office, Dhaka', specialInstructions: '10 vegetarian boxed meals within the total.' },
  { key: 'demo-inprogress-bbq', packageKey: 'garden-picnic', customer: 'demo', status: 'in-progress', paymentStatus: 'pending', eventInDays: 0, guestCount: 70, eventType: 'Outdoor Picnic', eventLocation: 'Banani DOHS field, Dhaka' },
  { key: 'demo-awaiting-dawat', packageKey: 'family-dawat', customer: 'demo', status: 'completed', paymentStatus: 'pending', eventInDays: -4, guestCount: 60, eventType: 'Family Gathering', eventLocation: 'Sector 7, Uttara, Dhaka' },
  { key: 'demo-paid-walima', packageKey: 'classic-walima', customer: 'demo', status: 'completed', paymentStatus: 'paid', eventInDays: -40, guestCount: 250, eventType: 'Walima', eventLocation: 'Officers Club, Bailey Road, Dhaka' },
  { key: 'demo-rejected-kids', packageKey: 'kids-birthday', customer: 'demo', status: 'rejected', paymentStatus: 'pending', eventInDays: 20, guestCount: 40, eventType: 'Birthday', eventLocation: 'Mirpur DOHS, Dhaka' },
  { key: 'demo-cancelled-brunch', packageKey: 'family-brunch', customer: 'demo', status: 'cancelled', paymentStatus: 'pending', eventInDays: 9, guestCount: 35, eventType: 'Family Brunch', eventLocation: 'Mohammadpur, Dhaka' },
  { key: 'fatema-paid-wedding', packageKey: 'royal-wedding', customer: 'fatema', status: 'completed', paymentStatus: 'paid', eventInDays: -75, guestCount: 350, eventType: 'Wedding', eventLocation: 'Sena Malancha, Dhaka Cantonment' },
  { key: 'fatema-pending-sixteen', packageKey: 'sweet-sixteen', customer: 'fatema', status: 'pending', paymentStatus: 'pending', eventInDays: 18, guestCount: 60, eventType: 'Birthday', eventLocation: 'Bashundhara R/A, Dhaka' },
  { key: 'karim-paid-boardroom', packageKey: 'boardroom-buffet', customer: 'karim', status: 'completed', paymentStatus: 'paid', eventInDays: -110, guestCount: 40, eventType: 'Corporate Meeting', eventLocation: 'Motijheel commercial area, Dhaka' },
  { key: 'karim-confirmed-conference', packageKey: 'conference-catering', customer: 'karim', status: 'confirmed', paymentStatus: 'pending', eventInDays: 25, guestCount: 150, eventType: 'Corporate Conference', eventLocation: 'Pan Pacific Sonargaon, Dhaka' },
  { key: 'sharmin-paid-reception', packageKey: 'elegant-reception', customer: 'sharmin', status: 'completed', paymentStatus: 'paid', eventInDays: -140, guestCount: 180, eventType: 'Wedding Reception', eventLocation: 'Radisson Blu Water Garden, Dhaka' },
  { key: 'sharmin-awaiting-rooftop', packageKey: 'rooftop-grill', customer: 'sharmin', status: 'completed', paymentStatus: 'pending', eventInDays: -2, guestCount: 55, eventType: 'Outdoor Gathering', eventLocation: 'Rooftop, Banani, Dhaka' },
  { key: 'fatema-paid-tehari', packageKey: 'tehari-house-party', customer: 'fatema', status: 'completed', paymentStatus: 'paid', eventInDays: -15, guestCount: 80, eventType: 'House Party', eventLocation: 'Wari, Old Dhaka' },
  { key: 'karim-preparation-bbq', packageKey: 'garden-picnic', customer: 'karim', status: 'preparation', paymentStatus: 'pending', eventInDays: 5, guestCount: 90, eventType: 'Outdoor Picnic', eventLocation: 'Gazipur resort garden' },
  { key: 'sharmin-paid-lunch', packageKey: 'corporate-lunch', customer: 'sharmin', status: 'completed', paymentStatus: 'paid', eventInDays: -165, guestCount: 70, eventType: 'Corporate Lunch', eventLocation: 'Tejgaon industrial area, Dhaka' },
  { key: 'karim-pending-walima', packageKey: 'classic-walima', customer: 'karim', status: 'pending', paymentStatus: 'pending', eventInDays: 30, guestCount: 200, eventType: 'Walima', eventLocation: 'Khamarbari Krishibid Institution, Dhaka' },
];

const statusHistoryFor = (status: string, eventDate: Date) => {
  const flow = ['pending', 'confirmed', 'preparation', 'in-progress', 'completed'];
  const at = (daysBeforeEvent: number) =>
    new Date(eventDate.getTime() - daysBeforeEvent * 24 * 60 * 60 * 1000);
  if (status === 'rejected' || status === 'cancelled') {
    return [
      { status: 'pending', at: at(21) },
      { status, at: at(19) },
    ];
  }
  const upto = flow.indexOf(status);
  const offsets = [21, 18, 2, 0, 0];
  return flow.slice(0, upto + 1).map((step, index) => ({
    status: step,
    at: step === 'completed' ? new Date(eventDate.getTime() + 3 * 60 * 60 * 1000) : at(offsets[index]),
  }));
};

export const seedDatabase = async () => {
  const [existingPackages, existingCategories] = await Promise.all([
    CateringPackage.countDocuments(),
    Category.countDocuments(),
  ]);
  if (existingPackages > 0 || existingCategories > 0) {
    throw Object.assign(new Error('Database already seeded — bootstrap is disabled.'), {
      status: 409,
    });
  }

  const categories = await Category.insertMany(CATEGORIES);
  const categoryIdByName = new Map(categories.map((c: any) => [c.name, c._id]));

  const packageByKey = new Map<string, any>();
  for (const seed of PACKAGES) {
    const business = BUSINESSES[seed.business];
    const pkg = await CateringPackage.create({
      name: seed.name,
      description: seed.description,
      category: seed.category,
      categoryId: categoryIdByName.get(seed.category),
      image: seed.image,
      pricePerPerson: seed.pricePerPerson,
      minGuests: seed.minGuests,
      menuItems: menu(seed.menuItems),
      additionalInfo: seed.additionalInfo,
      isVisible: seed.isVisible !== false,
      featured: seed.featured === true,
      managerEmail: business.managerEmail,
      managerName: business.managerName,
      businessName: business.businessName,
    });
    packageByKey.set(seed.key, pkg);
  }

  const bookingByKey = new Map<string, any>();
  let paymentCount = 0;
  for (const seed of BOOKINGS) {
    const pkg = packageByKey.get(seed.packageKey);
    const customer = CUSTOMERS[seed.customer];
    const eventDate = daysFromNow(seed.eventInDays);
    const createdAt =
      seed.status === 'pending'
        ? daysFromNow(-1, 11)
        : new Date(eventDate.getTime() - 21 * 24 * 60 * 60 * 1000);
    const booking = await Booking.create({
      packageId: pkg._id,
      packageName: pkg.name,
      packageImage: pkg.image,
      pricePerPerson: pkg.pricePerPerson,
      menuItems: pkg.menuItems,
      category: pkg.category,
      customerEmail: customer.email,
      customerName: customer.name,
      customerPhone: customer.phone,
      managerEmail: pkg.managerEmail,
      businessName: pkg.businessName,
      eventType: seed.eventType,
      eventDate,
      eventLocation: seed.eventLocation,
      guestCount: seed.guestCount,
      specialInstructions: seed.specialInstructions ?? '',
      totalAmount: pkg.pricePerPerson * seed.guestCount,
      bookingStatus: seed.status,
      paymentStatus: seed.paymentStatus,
      stripeSessionId: seed.paymentStatus === 'paid' ? `cs_seed_${seed.key}` : '',
      statusHistory: statusHistoryFor(seed.status, eventDate),
      createdAt,
      updatedAt: createdAt,
    });
    bookingByKey.set(seed.key, booking);

    if (seed.paymentStatus === 'paid') {
      paymentCount += 1;
      const paidAt = new Date(eventDate.getTime() + 24 * 60 * 60 * 1000);
      await Payment.create({
        bookingId: booking._id,
        customerEmail: customer.email,
        customerName: customer.name,
        managerEmail: pkg.managerEmail,
        amount: booking.totalAmount,
        currency: 'bdt',
        transactionId: `pi_seed_${seed.key.replace(/-/g, '_')}`,
        method: 'card',
        status: 'paid',
        paidAt,
        createdAt: paidAt,
        updatedAt: paidAt,
      });
    }
  }

  const reviewSeeds: {
    bookingKey?: string;
    customerName: string;
    customerEmail: string;
    rating: number;
    comment: string;
    daysAgo: number;
  }[] = [
    { bookingKey: 'demo-paid-walima', customerName: 'Rahim Uddin', customerEmail: CUSTOMERS.demo.email, rating: 5, comment: 'The walima at Bailey Road was flawless — morog polao and rezala tasted like a proper old-Dhaka wedding, and the team handled 250 guests without any chaos. Paying after the event made everything stress-free.', daysAgo: 37 },
    { bookingKey: 'fatema-paid-wedding', customerName: 'Fatema Akter', customerEmail: CUSTOMERS.fatema.email, rating: 5, comment: 'Rahman Catering House served our wedding at Sena Malancha. The kacchi was the talk of the evening and borhani kept coming. Worth every taka.', daysAgo: 72 },
    { bookingKey: 'karim-paid-boardroom', customerName: 'Abdul Karim', customerEmail: CUSTOMERS.karim.email, rating: 4, comment: 'Booked the boardroom buffet for a client lunch in Motijheel. Setup was quiet and on time, pasta was excellent. Will book again for our quarterly meeting.', daysAgo: 107 },
    { bookingKey: 'sharmin-paid-reception', customerName: 'Sharmin Sultana', customerEmail: CUSTOMERS.sharmin.email, rating: 5, comment: 'Elegant reception dinner indeed — grilled mains, fresh salads and a chocolate mousse our guests are still asking about. Green Leaf made our Radisson evening feel premium.', daysAgo: 137 },
    { bookingKey: 'fatema-paid-tehari', customerName: 'Fatema Akter', customerEmail: CUSTOMERS.fatema.email, rating: 5, comment: 'Beef tehari for our Wari house party arrived hot in sealed deghs and tasted exactly like a proper tehari house. At ৳350 per person it is a steal.', daysAgo: 12 },
    { bookingKey: 'sharmin-paid-lunch', customerName: 'Sharmin Sultana', customerEmail: CUSTOMERS.sharmin.email, rating: 4, comment: 'Corporate lunch for 70 people in Tejgaon, delivered right on schedule. Chicken tehari and mishti doi were fresh and portions were generous.', daysAgo: 162 },
    { customerName: 'Mehedi Hasan', customerEmail: 'mehedi.hasan@example.com', rating: 5, comment: 'We booked a garden BBQ in Mirpur DOHS through CaterPro. Live kebab counters, friendly staff, and we only paid after the event. Highly recommended.', daysAgo: 20 },
    { customerName: 'Nusrat Rahman', customerEmail: 'nusrat.rahman@example.com', rating: 4, comment: 'Kids birthday pack in Uttara was a hit — mini burgers and the chocolate cupcakes disappeared in minutes. Booking and payment were both simple.', daysAgo: 9 },
  ];

  for (const seed of reviewSeeds) {
    const booking = seed.bookingKey ? bookingByKey.get(seed.bookingKey) : undefined;
    const createdAt = daysFromNow(-seed.daysAgo, 12);
    await Review.create({
      customerName: seed.customerName,
      customerImage: '',
      customerEmail: seed.customerEmail,
      rating: seed.rating,
      comment: seed.comment,
      packageId: booking?.packageId,
      packageName: booking?.packageName ?? '',
      bookingId: booking?._id,
      createdAt,
      updatedAt: createdAt,
    });
  }

  // Promote demo accounts if they have already registered on the client.
  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@caterpro.demo').trim().toLowerCase();
  const admin = await User.findOneAndUpdate(
    { email: adminEmail },
    { $set: { role: 'admin', isActive: true } },
    { new: true }
  ).lean();

  const promotedManagers: string[] = [];
  for (const business of Object.values(BUSINESSES)) {
    const manager = await User.findOneAndUpdate(
      { email: business.managerEmail },
      {
        $set: {
          role: 'manager',
          isActive: true,
          businessName: business.businessName,
          businessDescription: business.businessDescription,
          businessImage: business.businessImage,
          contactNumber: business.contactNumber,
          businessAddress: business.businessAddress,
          phone: business.contactNumber,
        },
      },
      { new: true }
    ).lean();
    if (manager) promotedManagers.push(business.managerEmail);
  }

  await User.findOneAndUpdate(
    { email: CUSTOMERS.demo.email },
    { $set: { phone: CUSTOMERS.demo.phone, address: 'House 8, Road 3, Uttara, Dhaka 1230' } }
  );

  return {
    categories: categories.length,
    packages: PACKAGES.length,
    visiblePackages: PACKAGES.filter((pkg) => pkg.isVisible !== false).length,
    bookings: BOOKINGS.length,
    payments: paymentCount,
    reviews: reviewSeeds.length,
    promotedAdmin: Boolean(admin),
    promotedManagers,
  };
};

// CLI: `npm run seed`
const main = async () => {
  dotenv.config();
  if (!process.env.MONGODB_URI) {
    console.error('MONGODB_URI is required to seed.');
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGODB_URI);
  try {
    const summary = await seedDatabase();
    console.log('Seed complete:', summary);
  } catch (error: any) {
    if (error?.status === 409) {
      console.log(error.message);
    } else {
      throw error;
    }
  } finally {
    await mongoose.disconnect();
  }
};

if (require.main === module) {
  main().catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  });
}
