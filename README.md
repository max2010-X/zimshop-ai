# ZimShop AI

ZimShop AI is a chat assistant and a small shop workspace for buyers and sellers in Zimbabwe. The website opens straight into a ChatGPT-style chat: conversations in a sidebar, a message thread, and one message box. A seller opens My Shop, My Products and My Orders from the same sidebar.

The frontend is React and TypeScript (Vite). The API is FastAPI with PostgreSQL.

## What the app does

- **Chat** — `/` is the assistant. Answers stream from a real AI model. Chats are saved in the browser only.
- **Search** — buyer words find live products from real shops, plus chat listings. Cards show the real name, price, town and stock. AI never supplies a product, price or stock level.
- **WhatsApp ordering** — every product card and product page has an **Order on WhatsApp** button. The link opens the correct merchant's WhatsApp with a filled-in message: product name, product ID, price, quantity, variant and product link. ZimShop AI never takes payment; the merchant and the buyer agree payment and delivery in WhatsApp.
- **Product page** — `/product/{id}` shows one live listing with the same WhatsApp order form.
- **My Shop** — shop details, sales, captions, advertising and a short advisor.
- **My Products** — add, edit, duplicate, boost and delete products, with photos and stock.
- **My Orders** — the enquiry trail from both sides. A buyer opening WhatsApp is an **enquiry**, not a sale. Statuses: enquiry sent, waiting for seller, confirmed, preparing, ready, completed, cancelled. Only the merchant confirms, prepares and completes. The buyer can cancel early and mark an order as received when it is ready.
- **Legal pages** — `/terms/`, `/privacy/` and `/contact/` stay public.

There is no online checkout, no payment gateway and no delivery partner in this project.

## Run locally

1. Copy `.env.example` to `.env` at the repository root and set a URL-safe `POSTGRES_PASSWORD` and `APP_ENV=development`.
2. Add one AI key to the API environment. Supported: `OPENAI_API_KEY`, `GROQ_API_KEY`, `GEMINI_API_KEY`, or `CLOUDFLARE_API_TOKEN` with `CLOUDFLARE_ACCOUNT_ID`. Without a key the chat answers with setup instructions instead of pretending to be an AI. Shop search and WhatsApp ordering still work.
3. Start Docker Desktop and run `docker compose up --build`.
4. In another terminal run `npm install` and `npm run dev`.
5. Open `http://localhost:4176`. The dev server proxies API calls to `http://localhost:8000`.

## Chat API

`POST /api/v1/chat` takes `{ "messages": [{ "role": "user"|"assistant", "content": "..." }] }` and answers with Server-Sent Events (`delta`, `products`, `done`, `error`). `GET /api/v1/chat/status` reports whether an AI provider is configured.

## Orders API

- `POST /api/orders` starts an enquiry for a `product_id`. The server reads the real name, price and shop phone, writes the enquiry and returns `whatsapp_link`.
- `GET /api/orders?role=seller|buyer` lists enquiries with their history.
- `PATCH /api/orders/{id}/status` moves one step, with a note. The server rejects a move the sender is not allowed to make.

A browser identifies itself with the `X-ZimShop-Client` header, a random id kept in localStorage. There is no login yet.

## Production

Set `APP_ENV=production`, `DATABASE_URL`, `CORS_ORIGINS` as exact HTTPS origins, and one AI key. Run `npm run build` for the frontend in `dist`. Product links (`/product/{id}`) must reach the API, so add a rewrite from `/product/*` to the API service.
