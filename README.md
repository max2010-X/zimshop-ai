# ZimShop AI

ZimShop AI is a clothing rental marketplace for Zimbabwe, built in the style of By Rotation. Rent dresses, suits, traditional wear, shoes, bags and accessories from boutiques and people near you. Or lend your own wardrobe and earn in USD.

The frontend is React and TypeScript (Vite). The API is FastAPI with PostgreSQL.

## What the app does

- **Home** — `#/` opens on a warm, photo-first page: hero, search, categories, Trending now, Rentals near me, how renting works, and a lender banner.
- **Discover** — `#/discover` is the "Your Rotation" swipe deck. Swipe right (or tap the heart) to save an item to your wishlist, swipe left to pass. Liked swipes teach the feed what to show next. Keyboard arrows work too.
- **Browse** — `#/browse` lists real live items with filters for category, size, colour, town, max price per day and sort order.
- **Listing page** — `#/listing/{id}` shows up to four photos, price per day, refundable deposit, item details, owner card (follow, message, rating), reviews, WhatsApp share, and the booking box. Dates are chosen here. The server calculates days, rent, deposit and total. The minimum rental is 3 days.
- **AI search** — `#/search` turns a sentence like "red dress under $15 a day in Avondale this weekend" into real filters (category, colour, area, price, size, availability) and shows real listings only.
- **AI helper** — `#/ai` is the ZimShop AI assistant. It knows the rental rules (3-day minimum, owner approval first, payments checked by a person, refundable deposit, returns, ID verification). Real matching listings are added to its context. Without an AI key it answers with the rental rules and real search results.
- **Bookings** — `#/bookings` shows the full journey for renters and owners: request → owner approves or declines → renter pays rent and deposit → a person verifies the payment → handed over or dispatched → renter confirms receipt → renter requests return → owner confirms return → deposit refund can be processed. Disputes can be opened on paid or active bookings. Both sides review each other after completion.
- **Studio** — `#/studio` is the lender dashboard: real stats, list an item in under two minutes with up to four photos, "Write with AI" description helper, edit, hide, delete, answer requests, and see verified earnings and held deposits.
- **Inbox** — `#/inbox` is in-app chat between renter and owner, linked to a listing or a booking, with photo sharing.
- **Profile** — `#/profile` holds account details, lender profile (individual, boutique or retailer), identity check (government ID photo + selfie), saved wishlist, followed owners and sign out.
- **Owner page** — `#/owner/{key}` shows an owner's public profile, live listings and reviews.
- **Admin** — `#/admin` needs the `ADMIN_KEY` set on the server. Staff verify or reject payments, refund deposits after a confirmed return, approve or reject ID checks, and close disputes.

## Payments and honesty

There is no fake payment confirmation anywhere. A renter pays the rent and the refundable deposit by EcoCash, OneMoney, InnBucks or bank transfer, then submits the payment reference in Bookings. The booking stays "approved" until a staff member checks the money and verifies the payment in Admin. The booking moves to "paid" only then. Earnings count only verified rental payments.

The payment number shown in the app comes from the server environment: `ECOCASH_NUMBER` and `PAYMENT_ACCOUNT_NAME`. If they are empty, the app says the number is not set yet and still lets the renter submit a reference.

A real EcoCash checkout API is not connected yet. That stays a next step; the app never pretends otherwise.

## Run locally

1. Copy `.env.example` to `.env` at the repository root and set `APP_ENV=development` and, if you want to check payments, `ADMIN_KEY`.
2. Add one AI key to the backend environment. Supported: `OPENAI_API_KEY`, `GROQ_API_KEY`, `GEMINI_API_KEY`, or `CLOUDFLARE_API_TOKEN` with `CLOUDFLARE_ACCOUNT_ID`. Without a key the assistant answers with the rental rules and real search results.
3. Start the API: `uvicorn backend.app.main:app --reload --port 8000` (or run `docker compose up --build`).
4. Run `npm install` and `npm run dev`.
5. Open `http://localhost:4176`. The dev server proxies `/api`, `/uploads` and `/health` to `http://localhost:8000`.

## API summary

- **Accounts** — `POST /api/auth/register`, `POST /api/auth/login`, `GET/PATCH /api/auth/me`, `POST /api/auth/logout`, `POST /api/auth/delete`, `GET/PUT /api/profile`, `GET /api/owners/{key}`.
- **Uploads** — `POST /api/uploads/photo|avatar|id-document|selfie`. JPEG, PNG or WebP up to 5 MB. Files are kept in the database (`media_blobs`) and served at `/uploads/...`.
- **Listings** — `GET /api/meta`, `GET /api/listings` (filters: `q`, `category`, `size`, `colour`, `city`, `suburb`, `min_price`, `max_price`, `available_from`, `available_to`, `sort`, `owner`), `GET /api/listings/feed`, `POST /api/listings`, `PATCH/DELETE /api/listings/{id}`, `POST /api/listings/{id}/wishlist`, `POST /api/listings/{id}/swipe`, `POST /api/owners/{key}/follow`, `GET /api/wishlist`, `GET /api/following`, `GET /api/studio/listings`, `GET /api/studio/summary`.
- **AI helpers** — `POST /api/ai/search`, `POST /api/ai/describe`, `POST /api/ai/outfit`, `GET /api/v1/chat/status`, `POST /api/v1/chat` (Server-Sent Events: `delta`, `listings`, `done`, `error`), `POST /api/v1/chat/photo`.
- **Bookings** — `POST /api/bookings`, `GET /api/bookings?role=renter|owner`, `GET /api/bookings/{id}`, `POST /api/bookings/{id}/approve`, `POST /api/bookings/{id}/decline`, `POST /api/bookings/{id}/payments`, `POST /api/bookings/{id}/action` (`dispatch`, `receive`, `request_return`, `confirm_return`, `cancel`, `dispute`), `POST /api/bookings/{id}/review`.
- **Verification** — `GET/POST /api/verification`.
- **Messages** — `GET /api/conversations`, `POST /api/conversations`, `GET /api/conversations/{id}/messages`, `POST /api/conversations/{id}/messages`.
- **Admin (header `X-Admin-Key`)** — `GET /api/admin/summary`, `GET /api/admin/payments`, `POST /api/admin/payments/{id}/verify|reject|refund`, `GET /api/admin/verifications`, `POST /api/admin/verifications/{key}`, `GET /api/admin/bookings`, `POST /api/admin/bookings/{id}/resolve`.

## Production

Set `APP_ENV=production`, `DATABASE_URL` (PostgreSQL), `CORS_ORIGINS` as exact HTTPS origins, `ADMIN_KEY`, the payment settings, and one AI key. Run `npm run build` for the frontend in `dist`. Uploaded photos live in the database, so they survive redeploys on a host with a temporary disk.
