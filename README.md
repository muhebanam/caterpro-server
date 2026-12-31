# CaterPro — API

> Express + TypeScript + MongoDB API for CaterPro, a catering service management platform. BetterAuth handles identity, JWTs authorise every protected request, MongoDB aggregation pipelines power the dashboards.

- **Live API:** https://caterpro-api-prdb.onrender.com
- **Client repository:** https://github.com/muhebanam/caterpro-client
- **Server repository:** https://github.com/muhebanam/caterpro-server
- **Health check:** `GET /api/health`

---

## What this service does

- Owns all business rules: booking totals, status transitions, payment verification, role permissions.
- Issues and verifies JWTs (BetterAuth JWT plugin + remote JWKS) for the Next.js client.
- Stores users (BetterAuth collections), categories, packages + embedded menus, bookings with package snapshots, transactions, reviews, partner applications and uploaded images.
- Talks to **SSLCommerz** (or a sandbox simulator) for payments and **Gemini** for the AI assistant.
- Uses aggregation pipelines for every dashboard statistic.

---

## Tech stack

| Area | Choice |
| --- | --- |
| Runtime | Node.js 20+, TypeScript (ESM) |
| Framework | Express 4 |
| Database | MongoDB + Mongoose 8 (+ native driver for BetterAuth) |
| Auth | BetterAuth 1.7 (MongoDB adapter, JWT plugin, Google provider) |
| Validation | Zod |
| Security | helmet, CORS allow-list, rate limiting, HTTP-only cookies, JWT verification via `jose` |
| Payments | SSLCommerz hosted checkout + signed-return verification, mock gateway for demos |
| AI | Google Gemini (`generateContent` REST API) with grounded package catalog |
| Testing | Vitest + Supertest + mongodb-memory-server |

Key packages: `express`, `mongoose`, `mongodb`, `better-auth`, `@better-auth/mongo-adapter`, `jose`, `zod`, `helmet`, `cors`, `express-rate-limit`, `cookie-parser`, `dotenv`; dev: `tsx`, `vitest`, `supertest`, `mongodb-memory-server`, `typescript`.

---

## Quick start

```bash
npm install
cp .env.example .env      # fill MONGODB_URI + BETTER_AUTH_SECRET
npm run seed              # creates demo users, categories, packages, bookings, reviews
npm run dev               # http://localhost:5000
```

No MongoDB installed? Run a throwaway local database:

```bash
npm run db:memory         # prints a mongodb://127.0.0.1:27018/caterpro URI
# then set MONGODB_URI to that value and run npm run seed
```

### Demo accounts created by the seed

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@caterpro.app` | `CaterPro@123` |
| Manager | `manager@caterpro.app` | `CaterPro@123` |
| Manager 2 | `manager2@caterpro.app` | `CaterPro@123` |
| Customer | `customer@caterpro.app` | `CaterPro@123` |

`ADMIN_EMAIL` / `ADMIN_PASSWORD` in `.env` override the admin credentials.

---

## Environment variables

| Variable | Required | Notes |
| --- | --- | --- |
| `NODE_ENV` | yes | `development` \| `test` \| `production` |
| `PORT` | no | default `5000` |
| `MONGODB_URI` | yes | Atlas connection string, database name included |
| `SERVER_URL` | yes in prod | public API URL (used for JWKS issuer + gateway callbacks) |
| `CLIENT_URL` | yes | deployed client origin(s), comma-separated allowed |
| `BETTER_AUTH_SECRET` | yes | ≥32 random chars; dev default is rejected in production |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | no | enables Google sign-in |
| `GEMINI_API_KEY` | no | enables Gemini; without it the assistant uses a rules-based recommender |
| `GEMINI_MODEL` | no | default `gemini-2.0-flash` |
| `SSLCOMMERZ_STORE_ID` / `SSLCOMMERZ_STORE_PASSWORD` | for real payments | sandbox or live credentials |
| `SSLCOMMERZ_SANDBOX` | no | default `true` |
| `PAYMENT_MODE` | no | `sslcommerz` or `mock` |
| `ALLOW_MOCK_PAYMENT` | no | allow simulator in production (not recommended) |
| `ADMIN_NAME` / `ADMIN_EMAIL` / `ADMIN_PASSWORD` | no | seed admin |

---

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Watch mode API |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run compiled API |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Integration tests (memory MongoDB) |
| `npm run seed` | Idempotent demo data + admin bootstrap |
| `npm run db:memory` | Local in-memory MongoDB for development |

---

## API reference

All responses use `{ success, message?, data, meta? }`. Protected routes need `Authorization: Bearer <jwt>`.

### Auth (BetterAuth, mounted at `/api/auth/*`)
| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/auth/sign-up/email` | name, email, password (+ optional phone/address) |
| POST | `/api/auth/sign-in/email` | email, password |
| GET | `/api/auth/get-session` | current session |
| POST | `/api/auth/sign-out` | clears cookies |
| GET | `/api/auth/token` | issues a 1h JWT for the API |
| GET | `/api/auth/jwks` | public keys used by `jose` verification |

### Catalogue (public)
| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/categories` | active categories + package counts |
| GET | `/api/packages` | `q`, `category`, `minPrice`, `maxPrice`, `sort` (`price_asc`, `price_desc`, `rating`, `newest`), `featured`, `page`, `limit` |
| GET | `/api/packages/:idOrSlug` | detail + related packages |
| GET | `/api/reviews/featured` | homepage testimonials |
| GET | `/api/reviews/package/:packageId` | paginated reviews |

### Customer
| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/bookings` | server computes `totalAmount`; rejects guests below package minimum |
| GET | `/api/bookings` | own bookings, filters |
| GET | `/api/bookings/:id` | participant/admin only |
| PATCH | `/api/bookings/:id/cancel` | pending only |
| POST | `/api/payments/initiate` | allowed only when booking is `completed` |
| GET | `/api/payments/mine` | payment history |
| POST | `/api/reviews` | after completed + paid, one per booking |
| GET/PATCH | `/api/profile/me` | profile |
| POST | `/api/profile/manager-application` | partner application |

### Manager
| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/packages/mine` | own packages |
| POST / PATCH / DELETE | `/api/packages` … | own packages, menu items embedded |
| GET | `/api/bookings` | own requests |
| PATCH | `/api/bookings/:id/status` | `confirmed` → `preparation` → `in_progress` → `completed` (or `rejected`) |
| GET | `/api/payments/manager` | own transactions |
| GET | `/api/stats/manager` | aggregation dashboard |

### Admin (`/api/admin/*`, role `admin` only)
| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/stats/admin` | platform aggregations |
| GET | `/api/admin/users` | `role`, `q`, pagination |
| PATCH | `/api/admin/users/:id` | role / active |
| GET | `/api/admin/managers` | managers + counts + revenue |
| GET | `/api/admin/managers/:id` | packages + recent bookings |
| POST | `/api/admin/managers` | authorise existing account by email |
| GET | `/api/admin/applications` | partner applications |
| PATCH | `/api/admin/applications/:id` | approve / reject |
| GET | `/api/admin/packages` | all packages, search/filter |
| PATCH | `/api/admin/packages/:id/visibility` | publish / hide |

### AI
| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/ai/assistant` | `{ message, history }`; grounded in published packages, rate-limited |
| GET | `/api/ai/health` | whether Gemini is configured |

### Media
| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/media` | base64 image ≤2 MB, stored in MongoDB |
| GET | `/api/media/:id` | serves the image with long cache headers |

---

## Security model

- **JWT, not trust:** the API fetches BetterAuth's JWKS and verifies signature, issuer and expiry with `jose`; the role is then re-read from MongoDB so a stale token cannot escalate privileges.
- **Role middleware** (`customer`, `manager`, `admin`) plus ownership checks on every booking, package, payment and review.
- **Money is server-side:** the client cannot submit a price or total. `totalAmount = package.pricePerPerson × guestCount`.
- **Payment gating:** initiation requires `status === "completed"` and a non-paid booking; manager endpoints cannot set `paid`; duplicate successful payments are blocked by a conditional update and pending transactions are superseded.
- **Gateway verification:** SSLCommerz returns are validated via `validationserverAPI.php` (status + amount + `tran_id`) before anything is marked paid; IPN uses the same path.
- **Platform hardening:** helmet, CORS allow-list with credentials, rate limits (global + AI), Zod validation, 4 MB JSON cap, 2 MB image cap, HTTP-only cookies (`SameSite=None; Secure` in production), production secret check.

---

## Aggregation-based statistics

`GET /api/stats/{customer|manager|admin}` and admin manager lists use `$match`/`$group`/`$lookup` pipelines for:

- booking counts by status,
- revenue by month (last 6 months) across paid transactions,
- most booked packages,
- awaiting-payment totals,
- packages per category,
- manager-level revenue, bookings and completion counts.

---

## Tests

```bash
npm test
```

The integration suite boots the real Express app on a memory MongoDB and covers:

1. health + DB connectivity,
2. registration defaulting to `customer` (role input ignored),
3. BetterAuth JWT issuance, verification and rejection,
4. RBAC on admin analytics,
5. server-side search/filter/sort/pagination,
6. server-computed booking totals and guest validation,
7. the full pending → confirmed → preparation → in progress → completed → paid flow with duplicate-payment protection,
8. `markPaid` guard preventing non-completed bookings from marking a transaction paid,
9. `markPaid` guard preventing a second transaction from becoming paid on an already-paid booking,
10. AI fallback recommending live packages.

> **Troubleshooting `mongodb-memory-server` timeout:** On slow networks the initial `mongod` binary download can stall and hit Vitest's `beforeAll` timeout. Point `MONGOMS_SYSTEM_BINARY` to a local `mongod` executable (e.g. `MONGOMS_SYSTEM_BINARY=/path/to/mongod npm test`) to skip the download.

---

## Deployment (Vercel container + Atlas — live setup)

The production API runs as a Vercel **container service** (`vercel.json` + `Dockerfile`), which keeps the Express process, Mongo connection pool, JWKS signing and SSLCommerz callbacks in one long-lived server.

1. `Dockerfile` builds `dist/`, prunes dev dependencies and runs `node dist/index.js` on port 80.
2. `vercel.json` declares the `api` service (`runtime: container`) and rewrites every path to it, so Express keeps its `/api/*` routes.
3. Required env vars (Vercel project settings): `MONGODB_URI`, `SERVER_URL` (the Vercel API URL), `CLIENT_URL` (the Vercel site URL), `BETTER_AUTH_SECRET`, plus optional Google/Gemini/SSLCommerz keys.
4. Deploy: `vercel deploy --prod` from this directory.
5. Seed the Atlas database once: `MONGODB_URI=... npm run seed` (or from a machine with the production URI).

Production values:

- API: https://caterpro-api-prdb.onrender.com
- Client: https://caterpro-client-topaz.vercel.app

## Deployment (Render + Atlas — alternative)

1. **MongoDB Atlas** — create a free M0 cluster, database user, allow Render egress (or `0.0.0.0/0`), copy the SRV URI with the database name.
2. **Render** — new Web Service from this repo:
   - Build: `npm install && npm run build`
   - Start: `npm start`
   - Health check: `/api/health`
   - Or use **New → Blueprint** and point it at this repo; `render.yaml` pre-fills the build/start/health settings and env keys.
3. Set env vars: `NODE_ENV=production`, `MONGODB_URI`, `SERVER_URL` (Render URL), `CLIENT_URL` (Vercel URL), `BETTER_AUTH_SECRET`, Google/Gemini/SSLCommerz keys, `PAYMENT_MODE=sslcommerz`.
4. Run the seed once (Render shell): `npm run seed` — this creates the admin and demo catalogue.
5. Verify: `/api/health` shows `db: connected`, CORS allows the client, login works, a completed booking can pay.

See `../docs/DEPLOYMENT.md` for the full checklist including Google OAuth and SSLCommerz sandbox setup.

---

## Notes

- The live demo currently runs with `PAYMENT_MODE=mock` and `ALLOW_MOCK_PAYMENT=true` so reviewers can test the full checkout flow without SSLCommerz sandbox credentials. Switch to `PAYMENT_MODE=sslcommerz` with `SSLCOMMERZ_STORE_ID` and `SSLCOMMERZ_STORE_PASSWORD` for live SSLCommerz checkout.
- Uploaded images are stored in MongoDB (≤2 MB) so the API works on hosts without persistent disks.
- `npm run seed` is idempotent and safe to re-run.
