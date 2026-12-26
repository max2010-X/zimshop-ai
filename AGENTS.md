# Maintenance rules

- ZimShop AI is a clothing rental marketplace for Zimbabwe in the style of By Rotation. The name stays ZimShop AI.
- The website is one page. Hash routes: `#/` Home, `#/discover` swipe deck, `#/browse` filters, `#/listing/{id}`, `#/search` AI search, `#/ai` assistant, `#/inbox` chats, `#/studio` lender dashboard, `#/profile`, `#/owner/{key}`, `#/admin` staff ID checks.
- The bottom navigation on phones is Home, Discover, AI in the middle, Inbox and Profile.
- Orders and bookings happen on WhatsApp or by phone, directly between the renter and the owner. The listing page has no in-app booking form and there is no Bookings page. Never add a fake payment or fake booking status. Never claim ZimShop AI takes payments.
- The landing hero (`Home.tsx`) uses a background photo of a pair of Nike Shox held in mid air (`public/hero-shox.webp`) with no floating photo cards.
- The "Book on WhatsApp" message always includes the advert link (`#/listing/{id}`) and the product photo link. "Share advert with picture" uses the phone share sheet with the photo file when the browser supports it.
- The owner's WhatsApp / phone number comes from Profile (`owner.whatsapp`). When an owner has no number, the WhatsApp button opens WhatsApp so the renter can pick a contact.
- Listing photos are limited to 4 and uploaded through `/api/uploads/photo`. Photos live in `media_blobs` and are served at `/uploads`.
- Accounts live in `shop_accounts`; public lender details live in `rental_owner_profiles`. Account kinds are `individual`, `boutique` and `retailer`. One account can rent and lend.
- The assistant system prompt lives in `backend/app/ai_providers.py`. The assistant must never confirm payments, change bookings, invent stock or claim an action happened. It tells users to book on WhatsApp or by phone. Real listings are added to its context in `backend/app/assistant.py`.
- Chat requests go to `POST /api/v1/chat` and stream Server-Sent Events. Keep the `delta`, `listings`, `done` and `error` event names in step with `src/pages/Assistant.tsx`.
- Define SQLAlchemy tables only in `models_accounts.py` and `models_rental.py`; `models.py` imports them. Register routers explicitly in `backend/app/main.py`.
- Admin routes need the `X-Admin-Key` header that matches `ADMIN_KEY`. Without `ADMIN_KEY`, admin routes answer 503.
- Never expose raw ID numbers. `Verification` stores only the last 4 characters of the ID number, plus the uploaded photos.
- The frontend calls the API through `src/api.ts` (`api()` adds the bearer token). Uploaded URLs render through `photoUrl()`.
- Legacy booking and payment API routes still exist in `backend/app/bookings.py` for old records. Do not link them from the frontend.
- Demo seed content is not committed. Real listings come from the database only.
