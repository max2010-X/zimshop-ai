# ZimShop AI

ZimShop AI is a social shop for buyers and sellers in Zimbabwe. The website opens on a home feed: a search box, story circles, and posts from shops. The bottom navigation is Home, Reels, AI, Store and Profile; the AI button opens the ChatGPT-style assistant with its conversation sidebar.

The frontend is React and TypeScript (Vite). The API is FastAPI with PostgreSQL.

## What the app does

- **Home** — `#/` is the first screen. A search box, story circles for Trending, Fashion, Tech and Deals, and a feed of posts with photos, prices, likes, comments and a product row. Demo posts are marked Demo; real posts come from `/api/feed`.
- **Reels** — `#/reels` is the vertical video screen. A reel has a cover photo, a caption, a product and an optional MP4 link. Swipe up for the next reel. Demo reels are marked Demo.
- **Chat** — `#/chat` is the assistant. Answers stream from a real AI model. Chats are saved in the browser only.
- **Profile** — `#/profile` shows the account, the shop badges and shortcuts to My Shop, My Products, My Orders, Feed, Reels and the chat.
- **Search** — buyer words find live products from real shops, plus chat listings. Cards show the real name, price, town and stock. AI never supplies a product, price or stock level.
- **WhatsApp ordering** — every product card and product page has an **Order on WhatsApp** button. The link opens the correct merchant's WhatsApp with a filled-in message: product name, product ID, price, quantity, variant and product link. ZimShop AI never takes payment; the merchant and the buyer agree payment and delivery in WhatsApp.
- **Product page** — `/product/{id}` shows one live listing with the same WhatsApp order form.
- **My Shop** — shop details, sales, captions, advertising and a short advisor.
- **My Products** — add, edit, duplicate, boost and delete products, with photos and stock.
- **My Orders** — the enquiry trail from both sides. A buyer opening WhatsApp is an **enquiry**, not a sale. Statuses: enquiry sent, waiting for seller, confirmed, preparing, ready, completed, cancelled. Only the merchant confirms, prepares and completes. The buyer can cancel early and mark an order as received when it is ready.
- **Feed** — `#/feed` is the social feed. A seller posts a photo, a video link or words, with an optional product attached. Anyone can like and comment. A verified shop shows a badge.
- **SnapFind** — a tab on the feed. Upload a photo and ZimShop lists live products with a similar colour and shape. It says "looks like", never "same item".
- **TrendGraph** — a tab on the feed. Enquiries per day for 7 days, the categories buyers look at, the towns with the most listings, and the top products. All numbers come from the database.
- **Verification** — a seller asks for a badge in My Shop. Six written checks run on the real shop row. With `ADMIN_KEY` set, a moderator approves or rejects in the Moderation tab. Without it, passing the checks verifies the shop.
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

## Social API

- `GET /api/feed` lists the feed. `POST /api/feed` adds a post with words, a photo or a video link. `POST /api/feed/{id}/like` and `POST /api/feed/{id}/comments` react to a post.
- `GET /api/reels` lists reels. `POST /api/reels` adds a reel with a caption, a cover photo, an optional MP4 link and an optional product. `POST /api/reels/{id}/like` likes it and `DELETE /api/reels/{id}` removes your own reel.
- `POST /api/snapfind` takes an uploaded photo and returns live products that look alike.
- `GET /api/trends` returns the TrendGraph numbers.
- `GET /api/verification` and `POST /api/verification` show and request the badge. `GET /api/admin/verifications` and `POST /api/admin/verifications/{owner_key}` need the `X-Admin-Key` header that matches `ADMIN_KEY`.

A browser identifies itself with the `X-ZimShop-Client` header, a random id kept in localStorage. A signed-in account uses a bearer token instead.

## Production

Set `APP_ENV=production`, `DATABASE_URL`, `CORS_ORIGINS` as exact HTTPS origins, one AI key and, if a person should approve badges, `ADMIN_KEY`. Run `npm run build` for the frontend in `dist`. Product links (`/product/{id}`) must reach the API, so add a rewrite from `/product/*` to the API service.
