# CaterPro Server

Backend API for **CaterPro**, a catering service management platform where
customers discover catering packages from local businesses, book them for
events (weddings, corporate events, birthdays, outdoor parties and family
gatherings), track the event through preparation to completion, and **pay
only after the service is completed** via Stripe. An AI assistant (Google
Gemini) recommends real packages from the database.

- **Live API:** _placeholder — add the Render URL after deployment_
  (e.g. `https://caterpro-server.onrender.com`)
- **Client:** Next.js app (separate `caterpro-client` repository) with
  BetterAuth. This server verifies the client's BetterAuth JWTs against its
  JWKS endpoint; the user's role and active state always come from MongoDB,
  never from token claims.

## Key features

- Three roles with real backend middleware: `verifyToken`,
  `verifyCustomer`, `verifyManager` (also blocks deactivated managers),
  `verifyAdmin`. Registration always creates a Customer; only an Admin can
  promote a user to Manager/Admin.
- Public package catalogue with server-side search, category filter, price
  range, sorting (price ↑/↓, newest) and pagination — all in MongoDB.
- Admin-managed categories (CRUD), seeded with Wedding, Corporate,
  Birthday, Outdoor and Family Gathering.
- Booking flow with a forward-only state machine:
  `pending → confirmed → preparation → in-progress → completed`
  (plus manager `rejected` and customer `cancelled` from pending).
  Fixed price per person; the total is always computed on the server
  (`pricePerPerson × guestCount`) — no negotiation or quotation system.
- **Pay after service:** Stripe Checkout is available only for completed,
  unpaid bookings. Payment verification is idempotent and the transaction
  id is unique, so a duplicate successful payment is impossible. Nobody can
  mark a booking paid manually.
- Menu items are embedded inside each package (name, image, description,
  food category) — no separate menu collection.
- Booking snapshots (package name/image/price/menu) so history survives
  package edits; deleting a package with bookings is blocked (hide it
  instead).
- **CaterPro AI Assistant** (`POST /api/ai/assistant`): Google Gemini with
  the API key kept on the server, grounded in real visible packages (the
  prompt lists actual names, categories, prices and minimum guests and
  forbids inventing packages or prices). If no key is configured or Gemini
  errors, a built-in fallback recommender still answers from real packages
  by matching category, guest count and budget from the message.
- Analytics via MongoDB aggregation pipelines: monthly revenue, booking
  status distribution, popular packages, bookings/revenue per manager,
  completed-awaiting-payment.
- Customer favorites (wishlist) and reviews (one per completed + paid
  booking).

## Tech stack / npm packages

- `express` — HTTP API
- `mongoose` — MongoDB ODM
- `jose` — JWT verification against the client's JWKS
- `stripe` — Stripe Checkout (test mode)
- `cors`, `dotenv`
- Dev: `typescript`, `tsx`, `@types/*`, `mongodb-memory-server` (tests)

## Environment variables

Copy `.env.example` to `.env` and fill in:

| Variable | Purpose |
| --- | --- |
| `PORT` | Port to listen on (Render sets this; default 5000) |
| `MONGODB_URI` | MongoDB connection string — same database the client uses for BetterAuth |
| `CLIENT_URL` | Client origin allowed by CORS (comma-separate multiple) |
| `AUTH_ISSUER` | BetterAuth base URL of the client (JWT issuer/audience) |
| `JWKS_URL` | Client JWKS endpoint, `<client>/api/auth/jwks` |
| `STRIPE_SECRET_KEY` | Stripe secret key (test mode `sk_test_...`); without it checkout returns 503 |
| `GEMINI_API_KEY` | Google Gemini API key for the AI assistant (server-side only); without it the fallback recommender answers |
| `GEMINI_MODEL` | Optional model override (default `gemini-2.0-flash`) |
| `ADMIN_EMAIL` | Optional; email promoted to admin when seeding (default `admin@caterpro.demo`) |

## Running locally

```bash
npm install
npm run dev     # tsx watch (development)
npm run build   # tsc -> dist/
npm start       # node dist/index.js (production)
```

Health check: `GET /api/health` → `{ status, db, stripeConfigured, aiConfigured }`.

## Seeding procedure

Demo data: 5 categories, 15 packages (14 visible + 1 hidden draft) from
three businesses, bookings in every state (including a completed booking
awaiting payment so the pay-after-completion flow can be tested instantly),
payments spread over recent months, and 8 reviews.

1. Register the demo accounts **on the client first** (registration always
   creates a Customer):
   - `admin@caterpro.demo`
   - `manager@caterpro.demo` (Rahman Catering House)
   - `spice@caterpro.demo` (Spice Route Events)
   - `green@caterpro.demo` (Green Leaf Caterers)
   - `customer@caterpro.demo`
2. Call the one-time bootstrap endpoint once:

   ```bash
   curl -X POST https://<server>/api/seed/bootstrap
   ```

   This seeds the catalogue and promotes the admin/manager demo accounts
   (with business profiles) if they exist. Once any package or category
   exists, the endpoint refuses to run again (`409`).

   Alternatively, from this directory with `.env` filled in: `npm run seed`.

## Payments (Stripe test mode)

Use Stripe's test card to pay for a completed booking:

- Card number: `4242 4242 4242 4242`
- Any future expiry date, any CVC, any name/postcode.

Checkout currency is BDT; the amount is the booking's server-computed
`totalAmount`.

## API overview

All routes are under `/api`; errors are `{ "message": string }`.

- Public: `GET /health`, `GET /packages` (search/category/price/sort/page),
  `GET /packages/:id`, `GET /categories`, `GET /reviews`, `GET /stats`,
  `POST /ai/assistant`
- Shared: `GET/PATCH /profile`
- Customer: `POST /bookings`, `GET /my-bookings(/:id)`,
  `PATCH /my-bookings/:id/cancel`, `GET /customer/overview`,
  `POST /payments/create-checkout-session`, `POST /payments/verify`,
  `GET /my-payments`, `POST /reviews`, `GET/POST /favorites`,
  `DELETE /favorites/:packageId`
- Manager: `GET /manager/overview`, package CRUD under `/manager/packages`,
  `GET /manager/bookings`, `PATCH /manager/bookings/:id/accept|reject`,
  `GET /manager/events`, `PATCH /manager/events/:id/status`,
  `GET /manager/payments`
- Admin: `GET /admin/overview`, `GET /admin/managers`,
  `PATCH /admin/managers/:id/active`, `GET /admin/customers`,
  `PATCH /admin/users/:id/role`, `GET/PATCH/DELETE /admin/packages(/:id)`,
  category CRUD under `/admin/categories`, `GET /admin/bookings`,
  `GET /admin/transactions`
- Seed: `POST /seed/bootstrap` (one-time)
