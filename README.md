# ZimShop AI

ZimShop AI is a clothing rental marketplace for Zimbabwe, built in the style of By Rotation. Rent dresses, suits, traditional wear, shoes, bags and accessories from boutiques and people near you. Or lend your own wardrobe and earn in USD.

The frontend is React and TypeScript (Vite). The API is FastAPI with PostgreSQL.

## What the app does

- **Home** — `#/` opens on a full-width photo hero (a diagonal pair of Nike Shox held in mid air), with search, categories, Trending now, Rentals near me, how renting works, and a lender banner.
- **Discover** — `#/discover` is the "Your Rotation" swipe deck. Swipe right (or tap the heart) to save an item to your wishlist, swipe left to pass. Liked swipes teach the feed what to show next. Keyboard arrows work too.
- **Browse** — `#/browse` lists real live items with filters for category, size, colour, town, max price per day and sort order.
- **Listing page** — `#/listing/{id}` shows up to four photos, price per day, refundable deposit, a rent-vs-buy line, item details, owner card (follow, message, rating, report), "You may also like" items from the same category, reviews, the item's availability calendar, and the rental request form. Pick collection and return dates (minimum 3 days) to see the estimated cost, choose collection or courier, add instructions, and submit the request. The first valid request holds the dates. If the dates are reserved, the user joins the waiting queue automatically. After submission the formatted request opens WhatsApp for the owner. No online payment is taken.
- **AI search** — `#/search` turns a sentence like "red dress under $15 a day in Avondale this weekend" into real filters (category, colour, area, price, size) and shows real listings only.
- **AI helper** — `#/ai` opens recent chats. Continue a chat, delete chats, start a new chat, and pin items you like. It knows the rental rules (3-day minimum, agree with the owner on WhatsApp or by phone, refundable deposit, returns). Real matching listings are added to its context. Without an AI key it answers with the rental rules and real search results.
- **Studio** — `#/studio` manages listings: list an item with up to four photos, "Write with AI" description helper, edit, hide and delete. Every new or edited listing is checked by AI duplicate detection (perceptual image hashes plus text fingerprints) against all active and deleted listings before it can be published. Duplicates are blocked and saved for admin review.
- **Dashboard** — `#/dashboard` is the central place for my rentals, listed items, people borrowing my items, people I borrow from, pending requests (approve or decline), approved rentals, active rentals, completed and cancelled rentals, rental history, upcoming returns, waiting queue, notifications, messages and reports. Renters mark returns; owners confirm returns; renters can extend a rental if the item is free.
- **Sign up & sign in** — create an account with an email address, a phone number and a password, or continue with Google and add a phone number once. Duplicate email addresses and phone numbers are blocked. Sign in with either your email or your phone number and password, or with Google. Banned identities cannot open new accounts; appeals are sent from the sign-in form. No ID documents are collected.
- **Phone fit and fast tabs** — the site fits phone screens with no sideways scrolling. Open tabs (Home, Discover, Browse, Studio, Dashboard, AI, Inbox, Profile) stay loaded, so switching tabs or going back keeps the feed, scroll position and filters without reloading.
- **Inbox** — `#/inbox` is in-app chat between renter and owner, linked to a listing or a rental, with photo sharing, unread badges and report buttons on messages and people.
- **Reporting & safety** — report users, listings, rentals or messages under seven categories (item not returned, damaged item, fraudulent behaviour, harassment, false information, inappropriate behaviour, other). Reports flag the account for investigation and notify staff; admins can dismiss, warn, restrict, suspend or ban, and can accept or reject appeals.
- **Profile** — `#/profile` holds account details (name, photo, email, phone), lender profile (individual, boutique or retailer), WhatsApp / phone number for bookings, saved wishlist, followed owners and sign out.
- **Owner page** — `#/owner/{key}` shows an owner's public profile, live listings and reviews.
- **Admin** — `#/admin` needs the `ADMIN_KEY` set on the server. Staff manage users, identity checks, listings, duplicate review, rental requests and active rentals, waiting lists, reports, appeals, restricted/suspended/banned accounts and platform activity.

## Bookings and honesty

Rental requests, approval, handover, returns and the waiting queue are managed inside ZimShop AI. ZimShop AI does not take online payments and shows no fake payment status. Rent and deposit are agreed directly between renter and owner. The site tells renters never to send money before they are sure the item and the owner are real.

The owner's WhatsApp / phone number is set in Profile. After a rental request is submitted, WhatsApp opens with the formatted request, advert link and item photo. If an owner has no number, WhatsApp opens so the renter can choose a contact.

Old in-app booking and payment records and API routes stay in `backend/app/bookings.py` for existing data. They are not linked from the frontend.

## Run locally

1. Copy `.env.example` to `.env` at the repository root and set `APP_ENV=development` and `ADMIN_KEY`.
2. Add one AI key to the backend environment. Supported: `OPENAI_API_KEY`, `GROQ_API_KEY`, `GEMINI_API_KEY`, or `CLOUDFLARE_API_TOKEN` with `CLOUDFLARE_ACCOUNT_ID`. Without a key the assistant answers with the rental rules and real search results.
3. Start the API: `uvicorn backend.app.main:app --reload --port 8000` (or run `docker compose up --build`).
4. Run `npm install` and `npm run dev`.
5. Open `http://localhost:4176`. The dev server proxies `/api`, `/uploads` and `/health` to `http://localhost:8000`.

## API summary

- **Accounts** — `POST /api/auth/register` (email, phone, password), `POST /api/auth/login` (email or phone + password), `GET /api/auth/config`, `POST /api/auth/google` (Google ID token + phone for new users), `GET/PATCH /api/auth/me`, `POST /api/auth/logout`, `POST /api/auth/delete`, `GET/PUT /api/profile`, `GET /api/owners/{key}`, `GET /api/people`.
- **Uploads** — `POST /api/uploads/photo|avatar|id-document|selfie`. JPEG, PNG or WebP up to 5 MB. Files are kept in the database (`media_blobs`) and served at `/uploads/...`.
- **Listings** — `GET /api/meta`, `GET /api/listings` (filters: `q`, `category`, `size`, `colour`, `city`, `suburb`, `min_price`, `max_price`, `available_from`, `available_to`, `sort`, `owner`), `GET /api/listings/feed`, `POST /api/listings`, `PATCH/DELETE /api/listings/{id}`, `POST /api/listings/{id}/wishlist`, `POST /api/listings/{id}/swipe`, `POST /api/owners/{key}/follow`, `GET /api/wishlist`, `GET /api/following`, `GET /api/studio/listings`, `GET /api/studio/summary`.
- **AI helpers** — `POST /api/ai/search`, `POST /api/ai/describe`, `POST /api/ai/outfit`, `GET /api/v1/chat/status`, `POST /api/v1/chat` (Server-Sent Events: `delta`, `listings`, `done`, `error`), `POST /api/v1/chat/photo`.
- **Verification** — `GET/POST /api/verification`.
- **Scheduling & queue** — `GET /api/listings/{id}/availability`, `GET /api/listings/{id}/queue`, `POST /api/rental-requests`, `GET /api/rental-requests/mine`, `POST /api/rentals/{id}/approve|decline|cancel|handover|return|confirm-return|extend|dispute`, `GET /api/queue/mine`, `DELETE /api/queue/{id}`, `GET /api/dashboard`.
- **Notifications** — `GET /api/notifications`, `POST /api/notifications/{id}/read`, `POST /api/notifications/read-all`, `GET /api/messages/unread-count`.
- **Messages** — `GET /api/conversations`, `POST /api/conversations`, `GET /api/conversations/{id}/messages`, `POST /api/conversations/{id}/messages`.
- **Safety** — `GET /api/reports/categories`, `POST /api/reports`, `POST /api/messages/{id}/report`, `GET /api/reports/mine`, `POST /api/appeals`.
- **Admin (header `X-Admin-Key`)** — `GET /api/admin/overview`, `users`, `POST /api/admin/users/{key}/standing`, `GET /api/admin/verifications`, `POST /api/admin/verifications/{key}`, `GET /api/admin/listings`, `POST /api/admin/listings/{id}/visibility`, `GET/POST /api/admin/flagged[/{id}]`, `GET /api/admin/rentals`, `GET /api/admin/queue`, `GET/POST /api/admin/reports[/{id}/resolve]`, `GET/POST /api/admin/appeals[/{id}]`, `GET /api/admin/activity`, plus the legacy payment summary routes.
- **Legacy bookings** — `/api/bookings...`, `/api/admin/payments...` and `/api/admin/bookings...` remain for old records only.

## Production

Set `APP_ENV=production`, `DATABASE_URL` (PostgreSQL), `CORS_ORIGINS` as exact HTTPS origins, `ADMIN_KEY`, one AI key, and `GOOGLE_CLIENT_ID` to switch on Google sign-in (add the site URL and `http://localhost:4176` to Authorised JavaScript origins in Google Cloud Console). Run `npm run build` for the frontend in `dist`. Uploaded photos live in the database, so they survive redeploys on a host with a temporary disk.
