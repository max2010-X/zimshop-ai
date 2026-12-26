"""Public product page: one real listing with a WhatsApp order button.

The page replaces the old Alba Express redirect. It shows the product, the shop,
the price and the stock from the database, then sends the buyer to the merchant's
WhatsApp with a filled-in message. Opening WhatsApp is only an enquiry.
"""
from __future__ import annotations

from html import escape
from uuid import UUID

from fastapi import APIRouter, Depends
from fastapi.responses import HTMLResponse
from sqlalchemy.orm import Session

from .database import get_session
from .models import ShopProduct
from .phone import whatsapp_url
from .trust import reviews_for, trust_score
from .workspaces import SITE_URL, _shop_for

router = APIRouter(tags=["product-page"])

PAGE = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>{title} · Kaen Zw</title>
<meta name="description" content="{description}" />
<style>
  :root {{ color-scheme: dark; --lime:#c7f252; --ink:#080808; --panel:#141414; --line:#262626; --grey:#a3a3a3; }}
  * {{ box-sizing: border-box; }}
  body {{ margin:0; background:var(--ink); color:#fff; font:16px/1.6 "Inter Tight", system-ui, -apple-system, "Segoe UI", sans-serif; }}
  a {{ color:var(--lime); }}
  .wrap {{ max-width:620px; margin:0 auto; padding:20px 18px 90px; }}
  header.top {{ display:flex; align-items:center; gap:10px; margin-bottom:18px; }}
  .mark {{ width:34px; height:34px; border-radius:11px; background:var(--lime); color:var(--ink); display:grid; place-items:center; font-weight:800; }}
  .brand {{ font-weight:700; letter-spacing:-.02em; }}
  .brand i {{ color:var(--lime); font-style:normal; }}
  .photo {{ width:100%; aspect-ratio:1/1; border-radius:18px; background:var(--panel); object-fit:cover; border:1px solid var(--line); display:block; }}
  .noimg {{ display:grid; place-items:center; font-size:46px; }}
  h1 {{ font-size:26px; line-height:1.15; letter-spacing:-.03em; margin:16px 0 6px; }}
  .price {{ font-size:28px; font-weight:800; letter-spacing:-.03em; color:var(--lime); margin:0; }}
  .meta {{ color:var(--grey); font-size:14px; margin:6px 0 0; }}
  .panel {{ border:1px solid var(--line); background:var(--panel); border-radius:16px; padding:14px; margin-top:16px; }}
  .panel h2 {{ font-size:13px; letter-spacing:.14em; text-transform:uppercase; color:var(--grey); margin:0 0 8px; }}
  label {{ display:block; font-size:13px; color:var(--grey); margin:10px 0 4px; }}
  input, select {{ width:100%; padding:11px 12px; border-radius:10px; border:1px solid var(--line); background:#0d0d0d; color:#fff; font:inherit; }}
  .row {{ display:flex; gap:10px; }}
  .row > * {{ flex:1; }}
  button.order {{ width:100%; margin-top:16px; padding:15px; border:0; border-radius:12px; background:var(--lime); color:var(--ink); font:700 16px inherit; cursor:pointer; }}
  button.order:disabled {{ opacity:.6; }}
  .note {{ font-size:12.5px; color:var(--grey); margin-top:10px; }}
  .err {{ color:#ff9a9a; font-size:13px; margin-top:10px; }}
  .empty {{ text-align:center; padding:60px 0; }}
  .trust {{ display:inline-flex; align-items:center; gap:8px; margin-top:10px; padding:7px 12px; border-radius:99px; border:1px solid var(--line); background:var(--panel); font-size:13px; }}
  .trust b {{ color:var(--lime); font-size:15px; }}
  .review {{ border-top:1px solid var(--line); padding:10px 0; font-size:14px; }}
  .review:first-of-type {{ border-top:0; }}
  .review .stars {{ color:var(--lime); letter-spacing:2px; }}
  .review p {{ margin:4px 0 0; color:var(--grey); }}
</style>
</head>
<body>
<div class="wrap">
  <header class="top"><span class="mark">K</span><span class="brand">Kaen Zw<i>.</i></span></header>
  {body}
</div>
<script>
const form = document.querySelector("form.order-form");
if (form) {{
  form.addEventListener("submit", async (event) => {{
    event.preventDefault();
    const button = form.querySelector("button.order");
    const error = document.querySelector(".err");
    error.textContent = "";
    button.disabled = true;
    const data = new FormData(form);
    const payload = {{
      product_id: form.dataset.productId,
      quantity: Number(data.get("quantity") || 1),
      variant: String(data.get("variant") || ""),
      buyer_name: String(data.get("buyer_name") || ""),
      buyer_phone: String(data.get("buyer_phone") || ""),
      buyer_town: String(data.get("buyer_town") || ""),
    }};
    const fallback = form.dataset.fallbackLink;
    try {{
      const response = await fetch("/api/orders", {{
        method: "POST",
        headers: {{ "Content-Type": "application/json", "X-KaenZw-Client": clientId() }},
        body: JSON.stringify(payload),
      }});
      if (!response.ok) {{
        const body = await response.json().catch(() => ({{}}));
        throw new Error(body.detail || "The enquiry did not start.");
      }}
      const order = await response.json();
      window.location.href = order.whatsapp_link || fallback;
    }} catch (problem) {{
      error.textContent = problem.message || "Could not start the enquiry.";
      if (fallback) window.open(fallback, "_blank", "noopener");
      button.disabled = false;
    }}
  }});
}}
function clientId() {{
  try {{
    const saved = localStorage.getItem("kaenzw.client.v1") || localStorage.getItem("zimshop.client.v1");
    if (saved) {{ localStorage.setItem("kaenzw.client.v1", saved); return saved; }}
    const fresh = "c" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-6);
    localStorage.setItem("kaenzw.client.v1", fresh);
    return fresh;
  }} catch {{ return "guest"; }}
}}
</script>
</body>
</html>
"""

NOT_FOUND = PAGE.format(
    title="Product not found",
    description="This product is no longer on Kaen Zw.",
    body='<div class="empty"><h1>This product is not available</h1>'
         '<p class="meta">The seller may have removed it.</p>'
         '<p><a href="' + SITE_URL + '/">Ask Kaen Zw for something else</a></p></div>',
)


@router.get("/product/{product_id}", response_class=HTMLResponse)
def product_page(product_id: str, session: Session = Depends(get_session)) -> HTMLResponse:
    try:
        parsed = UUID(product_id)
    except (ValueError, TypeError):
        return HTMLResponse(NOT_FOUND, status_code=404)

    product = session.get(ShopProduct, parsed)
    if product is None or product.status != "live":
        return HTMLResponse(NOT_FOUND, status_code=404)

    profile = _shop_for(session, product.client_id)
    product.views = (product.views or 0) + 1
    session.commit()

    photos = [str(item) for item in (product.photos or [])]
    image = photos[0] if photos else ""
    image_html = (
        f'<img class="photo" src="{escape(image)}" alt="{escape(product.name)}" />'
        if image
        else '<div class="photo noimg">🛍️</div>'
    )
    variants: list[str] = []
    total = round(float(product.price or 0), 2)
    link = f"{SITE_URL}/product/{product.id}?ref={product.client_id}"
    fallback_message = (
        f"Hello {profile.shop_name}, I want to order {product.name} "
        f"(ID {product.id}) at ${total:.2f} from Kaen Zw. {link}"
    )
    fallback_link = whatsapp_url(profile.phone, fallback_message)

    trust = trust_score(session, product.client_id)
    reviews = reviews_for(session, product.client_id, 4)
    review_html = ""
    if reviews:
        rows = []
        for review in reviews:
            stars = "★" * int(review["rating"]) + "☆" * (5 - int(review["rating"]))
            comment = f'<p>{escape(review["comment"])}</p>' if review["comment"] else ""
            product_name = f' · {escape(review["product"])}' if review.get("product") else ""
            rows.append(f'<div class="review"><span class="stars">{stars}</span>{product_name}{comment}</div>')
        review_html = '<div class="panel"><h2>Reviews</h2>' + "".join(rows) + "</div>"

    stock = int(product.stock or 0)
    stock_text = f"{stock} in stock" if stock > 0 else "Confirm stock with the seller"
    variant_html = ""
    if variants:
        options = "".join(f'<option value="{escape(item)}">{escape(item)}</option>' for item in variants)
        variant_html = f'<label>Variant</label><select name="variant">{options}</select>'

    body = f"""
  {image_html}
  <h1>{escape(product.name)}</h1>
  <p class="price">${total:.2f}</p>
  <p class="meta">{escape(profile.shop_name)} · {escape(product.town or profile.town or "Zimbabwe")} · {escape(stock_text)}</p>
  <p class="meta">{escape(product.description or "Ask the seller for more details.")}</p>

  <form class="order-form" data-product-id="{product.id}" data-fallback-link="{escape(fallback_link)}">
    <div class="panel">
      <h2>Order on WhatsApp</h2>
      {variant_html}
      <div class="row">
        <div><label>Quantity</label><input name="quantity" type="number" min="1" max="99" value="1" /></div>
      </div>
      <div class="row">
        <div><label>Your name</label><input name="buyer_name" maxlength="120" placeholder="Tarisai M." /></div>
        <div><label>Your phone</label><input name="buyer_phone" maxlength="40" placeholder="0771 234 567" /></div>
      </div>
      <label>Your town</label>
      <input name="buyer_town" maxlength="120" placeholder="{escape(product.town or 'Masvingo')}" />
      <button class="order" type="submit">Send enquiry on WhatsApp</button>
      <p class="note">This is an enquiry. The seller confirms the price, delivery and payment in WhatsApp.
      Kaen Zw does not take payment.</p>
      <p class="err"></p>
    </div>
  </form>

  <div class="panel">
    <h2>Seller</h2>
    <p class="meta">{escape(profile.shop_name)} · {escape(profile.delivery or "Pickup")} · {escape(profile.hours or "Message for hours")}</p>
    <span class="trust"><b>{trust['score']}</b> TrustScore · {escape(trust['label'])} · {trust['stars']:.1f} from {trust['reviews']} review(s)</span>
  </div>
  {review_html}
  <p class="meta"><a href="{SITE_URL}/">Ask Kaen Zw for more products</a></p>
"""

    html = PAGE.format(
        title=escape(product.name),
        description=escape(f"{product.name} from {profile.shop_name} in {product.town or profile.town or 'Zimbabwe'}."),
        body=body,
    )
    return HTMLResponse(html)
