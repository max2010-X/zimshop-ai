"""
ZimShop AI - AI Sales Agent module
Drop into backend/app/sales_agent.py, then in backend/app/main.py add:

    from .sales_agent import router as sales_router
    app.include_router(sales_router)

Flow: business creates product -> gets link /s/<slug> -> customer chats with AI
-> AI answers from real product data -> order is validated + saved server-side.

Env: DATABASE_URL (reuses yours), SALES_ADMIN_TOKEN (>=32 chars, seller API),
     OPENAI_API_KEY (optional; OPENAI_BASE_URL, OPENAI_MODEL), PUBLIC_BASE_URL.
Without an AI key the chat falls back to rules and the Order form still works.
"""
import json, os, re, secrets, hmac
from datetime import datetime, timezone
from urllib.parse import quote_plus

import httpx
from fastapi import APIRouter, Header, HTTPException
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field
from sqlalchemy import (Column, DateTime, Float, Integer, MetaData, String, Table,
                        Text, Boolean, create_engine, select, insert, update)

DB_URL = os.getenv("DATABASE_URL", "sqlite:///./zimshop_sales.db")
engine = create_engine(DB_URL, pool_pre_ping=True)
meta = MetaData()

products = Table("sa_products", meta,
    Column("id", Integer, primary_key=True), Column("slug", String(80), unique=True, index=True),
    Column("business_name", String(120)), Column("business_phone", String(30)),
    Column("name", String(160)), Column("description", Text), Column("price", Float),
    Column("currency", String(8), default="USD"), Column("stock", Integer, default=0),
    Column("image_url", Text), Column("delivery_json", Text),  # {"Harare":3,"Other":8}
    Column("pickup", Boolean, default=True), Column("max_discount_pct", Float, default=0),
    Column("active", Boolean, default=True))
orders = Table("sa_orders", meta,
    Column("id", Integer, primary_key=True), Column("product_id", Integer), Column("slug", String(80)),
    Column("customer_name", String(120)), Column("phone", String(30)), Column("address", Text),
    Column("zone", String(60)), Column("qty", Integer), Column("unit_price", Float),
    Column("delivery_fee", Float), Column("total", Float), Column("status", String(30)),
    Column("created_at", DateTime))
meta.create_all(engine)

router = APIRouter()


# ---------- helpers ----------
def admin(authorization: str = Header(default="")):
    tok = os.getenv("SALES_ADMIN_TOKEN", "")
    if len(tok) < 32 or not hmac.compare_digest(authorization.removeprefix("Bearer ").strip(), tok):
        raise HTTPException(401, "Unauthorized")

def wa_number(phone):
    d = re.sub(r"\D", "", phone)
    if d.startswith("00"): d = d[2:]
    if d.startswith("0"): d = "263" + d[1:]  # Zimbabwe local -> international
    return d

def slugify(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:40] + "-" + str(secrets.randbelow(900) + 100)

def get_product(slug):
    with engine.connect() as c:
        r = c.execute(select(products).where(products.c.slug == slug, products.c.active == True)).mappings().first()
    if not r: raise HTTPException(404, "Product not found")
    d = dict(r); d["delivery"] = json.loads(d.pop("delivery_json") or "{}"); return d

def public(p):
    return {k: p[k] for k in ("slug", "business_name", "name", "description", "price", "currency",
                              "stock", "image_url", "delivery", "pickup")}

def quote(p, qty, zone):
    """Server-side price calc: never trust the client or the AI for money."""
    if qty < 1: raise HTTPException(400, "Quantity must be at least 1")
    if qty > p["stock"]: raise HTTPException(409, f"Only {p['stock']} in stock")
    if zone == "Pickup":
        if not p["pickup"]: raise HTTPException(400, "Pickup not offered")
        fee = 0.0
    elif zone in p["delivery"]: fee = float(p["delivery"][zone])
    else: raise HTTPException(400, "Delivery not available to that area")
    sub = round(p["price"] * qty, 2)
    return sub, fee, round(sub + fee, 2)

def place_order(p, name, phone, address, zone, qty):
    if not re.fullmatch(r"\+?[0-9 ]{9,15}", phone.strip()): raise HTTPException(400, "Invalid phone number")
    sub, fee, total = quote(p, qty, zone)
    with engine.begin() as c:  # atomic stock decrement
        res = c.execute(update(products).where(products.c.id == p["id"], products.c.stock >= qty)
                        .values(stock=products.c.stock - qty))
        if res.rowcount != 1: raise HTTPException(409, "Sold out")
        oid = c.execute(insert(orders).values(
            product_id=p["id"], slug=p["slug"], customer_name=name.strip()[:120], phone=phone.strip(),
            address=address.strip()[:500], zone=zone, qty=qty, unit_price=p["price"], delivery_fee=fee,
            total=total, status="enquiry", created_at=datetime.now(timezone.utc)
        )).inserted_primary_key[0]
    body = (f"Hi {p['business_name']}, I'd like to order: {qty} x {p['name']} "
            f"@ {p['currency']} {p['price']:.2f} each. {'Pickup' if zone == 'Pickup' else 'Deliver to ' + zone}"
            f"{(', ' + address.strip()) if address.strip() and zone != 'Pickup' else ''}. "
            f"Est. total {p['currency']} {total:.2f} (delivery {fee:.2f}). "
            f"Name: {name.strip()}, Phone: {phone.strip()}. Ref #{oid}. Please confirm availability, final price and delivery.")
    sms = f"sms:{p['business_phone']}?body={quote_plus(body)}"
    wa = f"https://wa.me/{wa_number(p['business_phone'])}?text={quote_plus(body)}"
    return {"order_id": oid, "subtotal": sub, "delivery_fee": fee, "total": total, "currency": p["currency"],
            "status": "enquiry", "sms_link": sms, "wa_link": wa,
            "message": f"Order enquiry #{oid} saved. Choose “Order via WhatsApp” or “Place Order via SMS” and send the message to "
                       f"{p['business_name']}. This is an enquiry, not a completed purchase: they must confirm "
                       f"availability, final price and delivery. Carrier charges may apply."}


# ---------- models ----------
class ProductIn(BaseModel):
    business_name: str; business_phone: str; name: str; description: str = ""
    price: float = Field(gt=0); currency: str = "USD"; stock: int = Field(ge=0)
    image_url: str = ""; delivery: dict[str, float] = {}; pickup: bool = True
    max_discount_pct: float = Field(default=0, ge=0, le=30)

class OrderIn(BaseModel):
    customer_name: str = Field(min_length=2); phone: str; address: str = ""
    zone: str; qty: int = 1

class ChatIn(BaseModel):
    messages: list[dict] = Field(max_length=30)


# ---------- seller API ----------
@router.post("/api/v1/sales/products", dependencies=[__import__("fastapi").Depends(admin)])
def create_product(b: ProductIn):
    slug = slugify(b.name)
    with engine.begin() as c:
        c.execute(insert(products).values(slug=slug, delivery_json=json.dumps(b.delivery),
            **b.model_dump(exclude={"delivery"}), active=True))
    base = os.getenv("PUBLIC_BASE_URL", "https://zimshopai.co.zw")
    return {"slug": slug, "link": f"{base}/s/{slug}"}

@router.get("/api/v1/sales/orders", dependencies=[__import__("fastapi").Depends(admin)])
def list_orders():
    with engine.connect() as c:
        return [dict(r) for r in c.execute(select(orders).order_by(orders.c.id.desc()).limit(200)).mappings()]


# ---------- customer API ----------
@router.get("/api/v1/sales/p/{slug}")
def product_public(slug: str): return public(get_product(slug))

@router.post("/api/v1/sales/orders/{slug}")
def order_direct(slug: str, o: OrderIn):
    return place_order(get_product(slug), o.customer_name, o.phone, o.address, o.zone, o.qty)

SYSTEM = """You are the friendly sales assistant for {biz} in Zimbabwe. Reply in the customer's language
(English, Shona or Ndebele), short and warm. Use ONLY the facts below; never invent price, stock or delivery.
If unsure, say the business will confirm. Max discount you may offer: {disc}% (0 = none; never go lower).
To take an order collect: full name, phone, delivery zone (or Pickup), address (if delivery), quantity,
then read back the estimated total and ask the customer to confirm. Only after they clearly say yes, set order. Tell them the order is sent by WhatsApp or SMS to the business, who must confirm availability, final price and delivery; it is an enquiry, not a completed purchase.
Respond with JSON only: {{"reply": "...", "order": null or {{"customer_name":"","phone":"","address":"","zone":"","qty":1}}}}
PRODUCT FACTS: {facts}"""

def ai_call(p, msgs):
    key = os.getenv("OPENAI_API_KEY")
    if not key: return None
    facts = json.dumps(public(p)) + f" Pickup allowed: {p['pickup']}."
    sys = SYSTEM.format(biz=p["business_name"], disc=p["max_discount_pct"], facts=facts)
    try:
        r = httpx.post(os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1") + "/chat/completions",
            headers={"Authorization": f"Bearer {key}"}, timeout=25,
            json={"model": os.getenv("OPENAI_MODEL", "gpt-4o-mini"), "response_format": {"type": "json_object"},
                  "messages": [{"role": "system", "content": sys}] + msgs})
        r.raise_for_status()
        return json.loads(r.json()["choices"][0]["message"]["content"])
    except Exception:
        return None

def rules_reply(p, text):
    t = text.lower(); c = p["currency"]
    if re.search(r"price|cost|how much|marii|malini", t): return f"{p['name']} costs {c} {p['price']:.2f}."
    if re.search(r"stock|available|have", t):
        return f"Yes, {p['stock']} available." if p["stock"] else "Sorry, currently out of stock."
    if re.search(r"deliver|shipping|collect", t):
        z = ", ".join(f"{k}: {c} {v:.2f}" for k, v in p["delivery"].items()) or "no delivery"
        return f"Delivery: {z}." + (" Pickup is free." if p["pickup"] else "")
    if re.search(r"discount|cheaper|negotiat", t):
        d = p["max_discount_pct"]
        return f"The business can offer up to {d:g}% off when you order." if d else "Prices are fixed, sorry."
    return f"{p['description'] or p['name']} Tap “Order now” to buy, or ask me about price, stock or delivery."

@router.post("/api/v1/sales/chat/{slug}")
def chat(slug: str, body: ChatIn):
    p = get_product(slug)
    msgs = [{"role": m["role"], "content": str(m["content"])[:1000]} for m in body.messages
            if m.get("role") in ("user", "assistant")]
    if not msgs: raise HTTPException(400, "No message")
    out = ai_call(p, msgs)
    if not out: return {"reply": rules_reply(p, msgs[-1]["content"]), "order": None}
    result = {"reply": str(out.get("reply", ""))[:1500], "order": None}
    o = out.get("order")
    if isinstance(o, dict) and o.get("customer_name") and o.get("phone") and o.get("zone"):
        try:
            res = place_order(p, str(o["customer_name"]), str(o["phone"]), str(o.get("address", "")),
                              str(o["zone"]), int(o.get("qty", 1)))
            result.update(order=res, reply=res["message"])
        except HTTPException as e:
            result["reply"] = f"I couldn't place that order: {e.detail}"
    return result


# ---------- the customer's AI sales page ----------
PAGE = """<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Shop</title><style>
:root{--bg:#fff;--fg:#14201a;--mut:#64706a;--card:#f3f6f4;--pri:#0a7a3d;--me:#dff3e6}
@media(prefers-color-scheme:dark){:root{--bg:#101612;--fg:#e8f0eb;--mut:#93a39a;--card:#1a231e;--pri:#2fb36a;--me:#1f3a2a}}
*{box-sizing:border-box}body{margin:0;font:16px system-ui,sans-serif;background:var(--bg);color:var(--fg);display:flex;flex-direction:column;height:100dvh}
header{display:flex;gap:12px;padding:12px;background:var(--card);align-items:center}
header img{width:64px;height:64px;object-fit:cover;border-radius:10px;background:#0002}
h1{font-size:17px;margin:0}.pr{color:var(--pri);font-weight:700}small{color:var(--mut)}
#log{flex:1;overflow:auto;padding:12px;display:flex;flex-direction:column;gap:8px}
.m{max-width:85%;padding:9px 12px;border-radius:14px;background:var(--card);white-space:pre-wrap}.m.me{align-self:flex-end;background:var(--me)}
.chips{display:flex;gap:6px;flex-wrap:wrap;padding:0 12px}.chips button,#f button,#go{border:0;border-radius:18px;padding:8px 13px;background:var(--card);color:var(--fg);font:inherit;cursor:pointer}
#go,#f .p{background:var(--pri);color:#fff}
form.in{display:flex;gap:8px;padding:12px}form.in input{flex:1;padding:11px;border-radius:20px;border:1px solid #8884;background:var(--bg);color:var(--fg);font:inherit}
#f{display:none;padding:12px;gap:8px;flex-direction:column;background:var(--card)}#f input,#f select{padding:10px;border-radius:8px;border:1px solid #8884;font:inherit;background:var(--bg);color:var(--fg)}
</style></head><body>
<header><img id="im" alt=""><div><h1 id="nm">Loading…</h1><div class="pr" id="pr"></div><small id="bz"></small></div></header>
<div id="log"></div>
<div class="chips" id="ch"></div>
<form id="f"><b>Order</b><input id="n" placeholder="Full name" required><input id="ph" placeholder="Phone e.g. 0771234567" required>
<select id="z"></select><input id="ad" placeholder="Delivery address"><input id="q" type="number" min="1" value="1">
<div id="tt"></div><div style="display:flex;gap:8px"><button class="p" type="submit">Place order</button><button type="button" id="x">Cancel</button></div></form>
<form class="in" id="c"><input id="t" placeholder="Ask about price, stock, delivery…" autocomplete="off"><button id="go">Send</button></form>
<script>
const S=location.pathname.split('/').pop(),A='/api/v1/sales',L=document.getElementById('log'),$=i=>document.getElementById(i);
let P,H=[];
function add(t,me){const d=document.createElement('div');d.className='m'+(me?' me':'');d.textContent=t;L.append(d);L.scrollTop=1e9;return d}
function done(o){const d=add(o.message);[['Order via WhatsApp',o.wa_link,'#25D366'],['Place Order via SMS',o.sms_link,'var(--pri)']].forEach(([t,h,c])=>{const a=document.createElement('a');a.href=h;a.textContent=t;if(h.startsWith('http')){a.target='_blank';a.rel='noopener'}a.style.cssText='display:block;margin-top:8px;padding:10px;border-radius:18px;background:'+c+';color:#fff;text-align:center;text-decoration:none';d.append(a)})}
async function j(u,o){const r=await fetch(u,o);const d=await r.json();if(!r.ok)throw new Error(d.detail||'Error');return d}
function tot(){if(!P)return;const z=$('z').value,f=z==='Pickup'?0:(P.delivery[z]||0),q=+$('q').value||1;$('tt').textContent=`Total: ${P.currency} ${(P.price*q+f).toFixed(2)} (delivery ${f.toFixed(2)})`}
(async()=>{try{P=await j(`${A}/p/${S}`);document.title=P.name;$('nm').textContent=P.name;$('pr').textContent=`${P.currency} ${P.price.toFixed(2)}`;
$('bz').textContent=`${P.business_name} · ${P.stock>0?P.stock+' in stock':'Out of stock'}`;if(P.image_url)$('im').src=P.image_url;
const zs=Object.keys(P.delivery);if(P.pickup)zs.push('Pickup');$('z').innerHTML=zs.map(z=>`<option>${z}</option>`).join('');tot();
add(`Hi! I'm the assistant for ${P.business_name}. Ask me anything about the ${P.name}, or tap Order now.`);
[['Price?','How much does it cost?'],['In stock?','Is it available?'],['Delivery?','Do you offer delivery?'],['Discount?','Can I get a discount?'],['Why this one?','What makes this product better?']]
.forEach(([a,b])=>{const e=document.createElement('button');e.textContent=a;e.onclick=()=>send(b);$('ch').append(e)});
const o=document.createElement('button');o.textContent='Order now';o.style.cssText='background:var(--pri);color:#fff';o.onclick=()=>{$('f').style.display='flex'};$('ch').append(o)}
catch(e){$('nm').textContent='Product not found'}})();
async function send(t){add(t,1);H.push({role:'user',content:t});try{const d=await j(`${A}/chat/${S}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({messages:H})});
if(d.order)done(d.order);else add(d.reply);H.push({role:'assistant',content:d.reply})}catch(e){add('Sorry, something went wrong. '+e.message)}}
$('c').onsubmit=e=>{e.preventDefault();const t=$('t').value.trim();if(t){$('t').value='';send(t)}};
$('z').onchange=$('q').oninput=tot;$('x').onclick=()=>{$('f').style.display='none'};
$('f').onsubmit=async e=>{e.preventDefault();try{const d=await j(`${A}/orders/${S}`,{method:'POST',headers:{'Content-Type':'application/json'},
body:JSON.stringify({customer_name:$('n').value,phone:$('ph').value,address:$('ad').value,zone:$('z').value,qty:+$('q').value})});
$('f').style.display='none';done(d)}catch(er){alert(er.message)}};
</script></body></html>"""

@router.get("/s/{slug}", response_class=HTMLResponse)
def sales_page(slug: str):
    get_product(slug)
    return PAGE
