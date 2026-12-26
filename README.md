# ZimShop AI

ZimShop AI is a clothing rental marketplace for Zimbabwe, built in the style of By Rotation. Rent dresses, suits, traditional wear, shoes, bags and accessories from boutiques and people near you. Or lend your own wardrobe and earn in USD.

The frontend is React and TypeScript (Vite). The API is FastAPI with PostgreSQL.

## What the app does

- **Home** — `#/` opens on a full-width photo hero (a diagonal pair of Nike Shox held in mid air), with search, categories, Trending now, Rentals near me, how renting works, and a lender banner.
- **Discover** — `#/discover` is the "Your Rotation" swipe deck. Swipe right (or tap the heart) to save an item to your wishlist, swipe left to pass. Liked swipes teach the feed what to show next. Keyboard arrows work too.
- **Browse** — `#/browse` lists real live items with filters for category, size, colour, town, max price per day and sort order.
- **Listing page** — `#/listing/{id}` shows up to four photos, price per day, refundable deposit, a rent-vs-buy line, item details, owner card (follow, message, rating), "You may also like" items from the same category, reviews, and the WhatsApp booking box. Pick dates to see an estimate, then tap **Book on WhatsApp** or **Call**. The WhatsApp message carries the advert link and a picture link of the item. **Share advert with picture** opens the phone share sheet with the photo file when the browser supports it. The minimum rental is 3 days.
- **AI search** — `#/search` turns a sentence like "red dress under $15 a day in Avondale this weekend" into real filters (category, colour, area, price, size) and shows real listings only.
- **AI helper** — `#/ai` opens recent chats. Continue a chat, delete chats, start a new chat, and pin items you like. It knows the rental rules (3-day minimum, agree with the owner on WhatsApp or by phone, refundable deposit, returns). Real matching listings are added to its context. Without an AI key it answers with the rental rules and real search results.
- **Studio** — `#/studio` is the lender dashboard: live listings, list an item in under two minutes with up to four photos, "Write with AI" description helper, edit, hide and delete. Renters book with the owner on WhatsApp or by phone.
- **Inbox** — `#/inbox` is in-app chat between renter and owner, linked to a listing, with photo sharing.
- **Profile** — `#/profile` holds account details, lender profile (individual, boutique or retailer), WhatsApp / phone number for bookings, identity check (government ID photo + selfie), saved wishlist, followed owners and sign out.
- **Owner page** — `#/owner/{key}` shows an owner's public profile, live listings and reviews.
- **Admin** — `#/admin` needs the `ADMIN_KEY` set on the server. Staff approve or reject ID checks.

## Bookings and honesty

Orders and bookings happen on WhatsApp or by phone, directly between the renter and the owner. ZimShop AI does not take payments and shows no fake payment or booking status. The site tells renters never to send money before they are sure the item and the owner are real.

The owner's WhatsApp / phone number is set in Profile. If an owner has no number, the WhatsApp button opens WhatsApp so the renter can choose a contact.

Old in-app booking and payment records and API routes stay in `backend/app/bookings.py` for existing data. They are not linked from the frontend.

## Run locally

1. Copy `.env.example` to `.env` at the repository root and set `APP_ENV=development` and `ADMIN_KEY`.
2. Add one AI key to the backend environment. Supported: `OPENAI_API_KEY`, `GROQ_API_KEY`, `GEMINI_API_KEY`, or `CLOUDFLARE_API_TOKEN` with `CLOUDFLARE_ACCOUNT_ID`. Without a key the assistant answers with the rental rules and real search results.
3. Start the API: `uvicorn backend.app.main:app --reload --port 8000` (or run `docker compose up --build`).
4. Run `npm install` and `npm run dev`.
5. Open `http://localhost:4176`. The dev server proxies `/api`, `/uploads` and `/health` to `http://localhost:8000`.

## API summary

- **Accounts** — `POST /api/auth/register`, `POST /api/auth/login`, `GET/PATCH /api/auth/me`, `POST /api/auth/logout`, `POST /api/auth/delete`, `GET/PUT /api/profile`, `GET /api/owners/{key}`, `GET /api/people` (suggested people by town and interests, login required).
- **Uploads** — `POST /api/uploads/photo|avatar|id-document|selfie`. JPEG, PNG or WebP up to 5 MB. Files are kept in the database (`media_blobs`) and served at `/uploads/...`.
- **Listings** — `GET /api/meta`, `GET /api/listings` (filters: `q`, `category`, `size`, `colour`, `city`, `suburb`, `min_price`, `max_price`, `available_from`, `available_to`, `sort`, `owner`), `GET /api/listings/feed`, `POST /api/listings`, `PATCH/DELETE /api/listings/{id}`, `POST /api/listings/{id}/wishlist`, `POST /api/listings/{id}/swipe`, `POST /api/owners/{key}/follow`, `GET /api/wishlist`, `GET /api/following`, `GET /api/studio/listings`, `GET /api/studio/summary`.
- **AI helpers** — `POST /api/ai/search`, `POST /api/ai/describe`, `POST /api/ai/outfit`, `GET /api/v1/chat/status`, `POST /api/v1/chat` (Server-Sent Events: `delta`, `listings`, `done`, `error`), `POST /api/v1/chat/photo`.
- **Verification** — `GET/POST /api/verification`.
- **Messages** — `GET /api/conversations`, `POST /api/conversations`, `GET /api/conversations/{id}/messages`, `POST /api/conversations/{id}/messages`.
- **Admin (header `X-Admin-Key`)** — `GET /api/admin/summary`, `GET /api/admin/verifications`, `POST /api/admin/verifications/{key}`.
- **Legacy bookings** — `/api/bookings...`, `/api/admin/payments...` and `/api/admin/bookings...` remain for old records only.

## Production

Set `APP_ENV=production`, `DATABASE_URL` (PostgreSQL), `CORS_ORIGINS` as exact HTTPS origins, `ADMIN_KEY`, and one AI key. Run `npm run build` for the frontend in `dist`. Uploaded photos live in the database, so they survive redeploys on a host with a temporary disk.
