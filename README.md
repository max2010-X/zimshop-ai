# ZimShop AI

ZimShop AI is a chat assistant for shoppers and small businesses in Zimbabwe.
The website opens straight into a ChatGPT-style chat. Alba Express, the
marketplace, stays at `/alba-express/`.

## Run locally

1. Copy `.env.example` to `.env` and set `APP_ENV=development`.
2. Add one AI key: OpenAI, Groq, Gemini or Cloudflare.
3. Run `docker compose up --build`.
4. Run `npm install` and `npm run dev`, then open `http://localhost:4176`.

## Chat API

`POST /api/v1/chat` streams Server-Sent Events. The system prompt and
provider calls live in `backend/app/ai_providers.py`. The endpoint is in
`backend/app/assistant.py`.
