# Maintenance rules

- Define SQLAlchemy mapped tables only in `backend/app/models.py`; route modules import them to avoid duplicate metadata registration.
- Register feature routers explicitly in `backend/app/main.py`; importing a model must not attach routes or create import cycles.
- Keep the typed shared-link helper as the sole implementation and serve shared listings through Alba Express; legacy product URLs redirect there with their referral parameters.
- Load the shared-product script explicitly on the static Alba Express page, since it does not use the React entry point.
- Keep customer phone numbers in international form: the country-code select in the seller workspace and `normalise_marketplace_phone` in `backend/app/schemas.py` are the pair that guarantees it.
- Build order messages and WhatsApp numbers in `public/alba-express/commerce.js`; the marketplace page, shared links and the tests all use that one implementation.
- Hand a shared product to the marketplace page through the `alba:shared-product` event so it opens the full product card; the standalone panel in `share.js` is only the fallback for pages without that listener.
