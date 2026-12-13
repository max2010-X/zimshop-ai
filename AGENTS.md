# Maintenance rules

- The website is one page: the chat. Keep workspace dashboards, the landing page and multi-page routing out of the frontend.
- Keep Alba Express at `public/alba-express/` as a static page. It does not use the React entry point, so load its scripts explicitly.
- The assistant system prompt lives in `backend/app/assistant.py`. Change the tone and honesty rules there, not in the frontend.
- Chat requests go to `POST /api/v1/chat` and stream Server-Sent Events. Keep the `delta`, `done` and `error` event names in step with `src/App.tsx`.
- Define SQLAlchemy mapped tables only in `backend/app/models.py`; route modules import them to avoid duplicate metadata registration.
- Register feature routers explicitly in `backend/app/main.py`; importing a model must not attach routes or create import cycles.
- Keep the typed shared-link helper as the sole implementation and serve shared listings through Alba Express; legacy product URLs redirect there with their referral parameters.
- Keep customer phone numbers in international form: `normalise_marketplace_phone` in `backend/app/schemas.py` covers seller input.
- Build order messages and WhatsApp numbers in `public/alba-express/commerce.js`; the marketplace page, shared links and the tests all use that one implementation.
- Hand a shared product to the marketplace page through the `alba:shared-product` event so it opens the full product card; the standalone panel in `share.js` is only the fallback for pages without that listener.
- Chat history is stored in the browser only. Do not send it to a server other than the chat endpoint.
