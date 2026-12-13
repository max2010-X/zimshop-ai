# ZimShop AI

ZimShop AI is a chat assistant for shoppers and small businesses in Zimbabwe. The website opens straight into a ChatGPT-style chat. Alba Express, the marketplace, stays at `/alba-express/`.

The frontend is React and TypeScript (Vite). The API is FastAPI with PostgreSQL.

## What the app does

- **Chat** — `/` is the assistant. Answers stream from a real AI model. Chats are saved in the browser only.
- **Alba Express** — `/alba-express/` is the marketplace. Buyers search products, compare listed prices and contact sellers by phone, SMS or WhatsApp. Links to shared products still work.
- **Legal pages** — `/terms/`, `/privacy/` and `/contact/` stay public.

There is no seller workspace, no SMS bot workspace, no gateway console, no billing workspace and no marketing landing page.
