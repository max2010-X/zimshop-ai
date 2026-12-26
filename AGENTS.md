# Maintenance rules

- ZimShop AI is a clothing rental marketplace for Zimbabwe in the style of By Rotation. The name stays ZimShop AI.
- The website is one page. Hash routes: `#/` Home, `#/discover` swipe deck, `#/browse` filters, `#/listing/{id}`, `#/search` AI search, `#/ai` assistant, `#/inbox` chats, `#/bookings` rentals, `#/studio` lender dashboard, `#/profile`, `#/owner/{key}`, `#/admin` staff checks.
- The bottom navigation on phones is Home, Discover, AI in the middle, Inbox and Profile.
- Never fake a payment, a booking status, stock, a price or a review. A payment is submitted by the renter and verified by staff with `ADMIN_KEY`. Only verified payments move a booking to `paid` (`_sync_paid` in `backend/app/bookings.py`).
- Booking totals, days, deposit and availability are calculated on the server in `backend/app/bookings.py`. The minimum rental is 3 days. Double bookings are blocked for statuses in `ACTIVE_BOOKING_STATUSES`.
- Listing photos are limited to 4 and uploaded through `/api/uploads/photo`. Photos live in `media_blobs` and are served at `/uploads`.
- Accounts live in `shop_accounts`; public lender details live in `rental_owner_profiles`. Account kinds are `individual`, `boutique` and `retailer`. One account can rent and lend.
- The assistant system prompt lives in `backend/app/ai_providers.py`. The assistant must never confirm payments, change bookings, invent stock or claim an action happened. Real listings are added to its context in `backend/app/assistant.py`.
- Chat requests go to `POST /api/v1/chat` and stream Server-Sent Events. Keep the `delta`, `listings`, `done` and `error` event names in step with `src/pages/Assistant.tsx`.
- Define SQLAlchemy tables only in `models_accounts.py` and `models_rental.py`; `models.py` imports them. Register routers explicitly in `backend/app/main.py`.
- Admin routes need the `X-Admin-Key` header that matches `ADMIN_KEY`. Without `ADMIN_KEY`, admin routes answer 503.
- Never expose raw ID numbers. `Verification` stores only the last 4 characters of the ID number, plus the uploaded photos.
- The frontend calls the API through `src/api.ts` (`api()` adds the bearer token). Uploaded URLs render through `photoUrl()`.
- Demo seed content is not committed. Real listings come from the database only.
