# ZimShop AI

ZimShop AI is a chat assistant and a small shop workspace for buyers and sellers in Zimbabwe. The website opens straight into a ChatGPT-style chat. A seller opens My Shop, My Products and My Orders from the same sidebar.

The frontend is React and TypeScript (Vite). The API is FastAPI with PostgreSQL.

## What the app does

- **Chat** — `/` is the assistant. Answers stream from a real AI model. Chats are saved in the browser only.
- **Search** — buyer words find live products from real shops. Cards show the real name, price, town and stock.
- **WhatsApp ordering** — every product card and product page has an **Order on WhatsApp** button. The link opens the correct merchant's WhatsApp with a filled-in message: product name, product ID, price, quantity, variant and product link. ZimShop AI never takes payment.
- **Product page** — `/product/{id}` shows one live listing with the same WhatsApp order form.
- **My Shop, My Products, My Orders** — shop details, listings and the enquiry trail.
- **My Orders** — a buyer opening WhatsApp is an **enquiry**, not a sale. Statuses: enquiry sent, waiting for seller, confirmed, preparing, ready, completed, cancelled. Only the merchant confirms, prepares and completes.

There is no online checkout, no payment gateway and no delivery partner in this project.

## Run locally

Copy `.env.example` to `.env`, add one AI key, then run `docker compose up --build` and `npm run dev`. Open `http://localhost:4176`.

## Orders API

- `POST /api/orders` starts an enquiry for a `product_id` and returns `whatsapp_link`.
- `GET /api/orders?role=seller|buyer` lists enquiries with their history.
- `PATCH /api/orders/{id}/status` moves one step. The server rejects a move the sender is not allowed to make.

## Production

Set `APP_ENV=production`, `DATABASE_URL`, `CORS_ORIGINS` as exact HTTPS origins, and the AI key. Product links (`/product/{id}`) must reach the API, so add a rewrite from `/product/*` to the API service.
