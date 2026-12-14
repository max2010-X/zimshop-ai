# Maintenance rules

- The website is one page: the chat. The shop workspace opens from the sidebar hash routes (`#/shop`, `#/products`, `#/orders`, `#/feed`). Do not add more pages to the frontend.
- There is no online checkout, no payment gateway and no delivery partner. Do not add one back.
- All ordering goes through WhatsApp. A buyer opens WhatsApp from a product card or from `/product/{id}`, and that click is an enquiry, never a sale.
- Product cards are built in `backend/app/shop_common.py` (`make_card`). Prices, stock and merchant phones come from the database only.
- The order message and the `wa.me` link are built on the server: `enquiry_message` and `whatsapp_link` in `backend/app/workspaces.py`. Do not rebuild them in the browser.
- Data belongs to the account when someone is signed in and to the browser otherwise. Call `owner_key(request, session)` from `backend/app/accounts.py`; never trust the raw `X-ZimShop-Client` header to name the owner.
- A review comes from one completed order, once. `backend/app/trust.py` builds the TrustScore. Never invent stars.
- Order status moves are whitelisted in `MERCHANT_MOVES` and `BUYER_MOVES`. Only the merchant can confirm, prepare, mark ready or complete. Never confirm an order because WhatsApp was opened.
- The assistant system prompt lives in `backend/app/ai_providers.py`. Change the tone and honesty rules there, not in the frontend.
- Chat requests go to `POST /api/v1/chat` and stream Server-Sent Events. Keep the `delta`, `done` and `error` event names in step with `src/App.tsx`.
- Define SQLAlchemy mapped tables only in `backend/app/models.py`; route modules import them to avoid duplicate metadata registration.
- Register feature routers explicitly in `backend/app/main.py`; importing a model must not attach routes or create import cycles.
- The feed, SnapFind, TrendGraph and verification live in `backend/app/social.py`. Feed and moderation data belong to `owner_key`.
- SnapFind matches by a colour and shape signature only. Never say two products are the same item; say that they look alike.
- A verified badge needs six written checks and a moderator with `ADMIN_KEY`, or the checks alone when `ADMIN_KEY` is not set. Never show the badge without a `ShopVerification` row.
- Uploaded photos are written under `UPLOAD_DIR` from `backend/app/media.py` and served at `/uploads`.
- Chat history is stored in the browser only. Do not send it to a server other than the chat endpoint.
