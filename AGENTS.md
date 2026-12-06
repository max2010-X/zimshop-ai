# Maintenance rules

- Define SQLAlchemy mapped tables only in `backend/app/models.py`; route modules import them to avoid duplicate metadata registration.
- Register feature routers explicitly in `backend/app/main.py`; importing a model must not attach routes or create import cycles.
- Keep the typed shared-link helper as the sole implementation and serve shared listings through Alba Express; legacy product URLs redirect there with their referral parameters.
- Load the shared-product script explicitly on the static Alba Express page, since it does not use the React entry point.
