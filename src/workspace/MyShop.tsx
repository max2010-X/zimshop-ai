import { useEffect, useMemo, useState } from "react";
import {
  BadgeCheck, Check, Copy, Fingerprint, Loader2, Megaphone, Pencil, Send, ShieldCheck, Sparkles, Star,
  TrendingUp, ExternalLink, Share2,
} from "lucide-react";
import { WorkspaceShell } from "./Shell";
import { copyText, openShare, tiktokShare, whatsappShare } from "./share";
import {
  absolute, loadOrders, loadProducts, loadShop, loadVerification, makeAd, makeCaptions, money,
  requestVerification, saveShop, uploadPhoto,
  type Ad, type Caption, type Shop, type Verification, type WsOrder, type WsProduct,
} from "./api";

type Tab = "overview" | "captions" | "ads" | "advisor" | "settings";

const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "captions", label: "Captions" },
  { id: "ads", label: "Ads" },
  { id: "advisor", label: "Advisor" },
  { id: "settings", label: "Settings" },
];

const ADVISOR = [
  {
    question: "Price My Product",
    answer:
      "Add your cost, transport and packaging. Add 20% to 35% profit. Check 3 sellers with the same item. " +
      "Set one price in USD and one EcoCash price a little higher to cover cash-out fees. " +
      "Example: cost $10, add 30%, sell at $13.",
  },
  {
    question: "Write Caption",
    answer:
      "Open TikTok Captions. Type the product and price. You get 3 captions: Viral, Sales and Shona. " +
      "Copy one and post it on TikTok or WhatsApp Status tonight between 6pm and 9pm.",
  },
  {
    question: "Get Customers",
    answer:
      "Post one photo every day on WhatsApp Status. Ask every buyer to send your link to 2 friends. " +
      "Put your shop name and phone on the photo. Answer messages in under 5 minutes. " +
      "List every product so buyers find you.",
  },
  {
    question: "Daily Tip",
    answer:
      "Show the real item in daylight. No flash. Use a plain cloth behind it. " +
      "Today: photograph your best seller and post it before 7pm.",
  },
];

const EMPTY_SHOP: Shop = {
  shop_name: "My Shop", town: "", phone: "", logo_url: null, rating: 5, sales: 0,
  ecocash: "", delivery: "Pickup", hours: "",
};

export function MyShop() {
  const [tab, setTab] = useState<Tab>("overview");
  const [shop, setShop] = useState<Shop>(EMPTY_SHOP);
  const [products, setProducts] = useState<WsProduct[]>([]);
  const [orders, setOrders] = useState<WsOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    void Promise.all([loadShop(), loadProducts(), loadOrders("seller")])
      .then(([nextShop, nextProducts, nextOrders]) => {
        if (!live) return;
        setShop(nextShop);
        setProducts(nextProducts);
        setOrders(nextOrders);
      })
      .catch((problem: Error) => live && setError(problem.message))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, []);

  const stats = useMemo(() => {
    const now = Date.now();
    // Only orders the merchant confirmed count as sales. An enquiry is not a sale.
    const paid = orders.filter((order) =>
      ["confirmed", "preparing", "ready", "completed"].includes(order.status));
    const sum = (from: number) =>
      paid.filter((order) => new Date(order.created_at ?? 0).getTime() >= from)
        .reduce((total, order) => total + order.total, 0);
    const day = 86_400_000;
    const top = [...products].sort((a, b) => b.orders - a.orders)[0];
    const days = Array.from({ length: 7 }, (_, index) => {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      const from = start.getTime() - (6 - index) * day;
      const to = from + day;
      const total = paid
        .filter((order) => {
          const at = new Date(order.created_at ?? 0).getTime();
          return at >= from && at < to;
        })
        .reduce((value, order) => value + order.total, 0);
      return {
        label: new Date(from).toLocaleDateString(undefined, { weekday: "short" }).slice(0, 1),
        total,
      };
    });
    return {
      today: sum(new Date().setHours(0, 0, 0, 0)),
      week: sum(now - 7 * day),
      month: sum(now - 30 * day),
      sales: paid.length,
      top,
      days,
    };
  }, [orders, products]);

  const busiest = Math.max(1, ...stats.days.map((day) => day.total));

  return (
    <WorkspaceShell title="My Shop" subtitle="Your shop, sales and marketing in one place.">
      <div className="ws-body">
        {error && <p className="ws-error">{error}</p>}

        <section className="shop-head">
          <div className="shop-logo">
            {shop.logo_url ? <img src={absolute(shop.logo_url)} alt="" /> : <Fingerprint size={30} strokeWidth={2.4} />}
          </div>
          <div className="shop-id">
            <h2>{shop.shop_name || "My Shop"}</h2>
            <p>{[shop.town, shop.phone].filter(Boolean).join(" · ") || "Add your town and phone in Settings"}</p>
            <div className="shop-badges">
              {shop.verified && <span className="badge"><BadgeCheck size={13} /> Verified shop</span>}
              <span className="badge"><Star size={13} /> {shop.rating.toFixed(1)}</span>
              <span className="badge"><TrendingUp size={13} /> {shop.sales} sales</span>
              {shop.trust && shop.trust.score ? (
                <span className="badge" title={`${shop.trust.reviews} review(s), ${shop.trust.completed} completed order(s)`}>
                  <ShieldCheck size={13} /> TrustScore {shop.trust.score} · {shop.trust.label}
                </span>
              ) : null}
            </div>
          </div>
          <button className="ws-button ghost" type="button" onClick={() => setTab("settings")}>
            <Pencil size={15} /> Edit
          </button>
        </section>

        <nav className="ws-tabs" aria-label="My Shop tabs">
          {TABS.map((item) => (
            <button key={item.id} type="button" className={tab === item.id ? "active" : ""}
              onClick={() => setTab(item.id)}>
              {item.label}
            </button>
          ))}
        </nav>

        {loading ? (
          <p className="ws-loading"><Loader2 className="spin" size={18} /> Loading your shop…</p>
        ) : tab === "overview" ? (
          <Overview stats={stats} busiest={busiest} products={products} orders={orders}
            onVerified={() => { void loadShop().then(setShop).catch(() => undefined); }} />
        ) : tab === "captions" ? (
          <Captions products={products} />
        ) : tab === "ads" ? (
          <Advertising products={products} shop={shop} />
        ) : tab === "advisor" ? (
          <Advisor />
        ) : (
          <Settings shop={shop} onSaved={setShop} />
        )}
      </div>
    </WorkspaceShell>
  );
}

function Overview({ stats, busiest, products, orders, onVerified }: {
  stats: { today: number; week: number; month: number; sales: number; top?: WsProduct; days: { label: string; total: number }[] };
  busiest: number;
  products: WsProduct[];
  orders: WsOrder[];
  onVerified: () => void;
}) {
  const views = products.reduce((total, product) => total + product.views, 0);
  return (
    <div className="ws-stack">
      <div className="stat-grid">
        <div className="stat"><span>Sales today</span><strong>{money(stats.today)}</strong></div>
        <div className="stat"><span>This week</span><strong>{money(stats.week)}</strong></div>
        <div className="stat"><span>This month</span><strong>{money(stats.month)}</strong></div>
        <div className="stat"><span>Orders</span><strong>{orders.length}</strong></div>
        <div className="stat"><span>Products</span><strong>{products.length}</strong></div>
        <div className="stat"><span>Views</span><strong>{views}</strong></div>
      </div>

      <section className="ws-card">
        <header><h3>Sales, last 7 days</h3></header>
        <div className="chart">
          {stats.days.map((day, index) => (
            <div key={index} className="chart-day">
              <div className="chart-bar" style={{ height: `${Math.max(4, (day.total / busiest) * 100)}%` }}>
                <span>{day.total > 0 ? money(day.total) : ""}</span>
              </div>
              <small>{day.label}</small>
            </div>
          ))}
        </div>
      </section>

      <section className="ws-card">
        <header><h3>Top product</h3></header>
        {stats.top ? (
          <div className="top-product">
            <div className="mini-photo">
              {stats.top.photos[0] ? <img src={absolute(stats.top.photos[0])} alt="" /> : <span>🛍️</span>}
            </div>
            <div>
              <strong>{stats.top.name}</strong>
              <p>{money(stats.top.price)} · {stats.top.orders} orders · {stats.top.views} views</p>
            </div>
          </div>
        ) : (
          <p className="ws-muted">No products yet. Add one in My Products.</p>
        )}
      </section>

      <VerificationCard onVerified={onVerified} />
    </div>
  );
}

function VerificationCard({ onVerified }: { onVerified: () => void }) {
  const [check, setCheck] = useState<Verification | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    void loadVerification()
      .then((body) => live && setCheck(body))
      .catch(() => undefined);
    return () => { live = false; };
  }, []);

  async function ask() {
    setBusy(true);
    setError("");
    try {
      setCheck(await requestVerification());
      onVerified();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not send the request.");
    } finally {
      setBusy(false);
    }
  }

  if (!check) return null;
  const status = check.status;

  return (
    <section className="ws-card">
      <header>
        <h3>Verified shop badge</h3>
        <span className="badge">
          <ShieldCheck size={12} />
          {status === "verified" ? "Verified" : status === "pending" ? "Waiting for review" : status === "rejected" ? "Not approved" : "Not verified"}
        </span>
      </header>
      <ul className="check-list">
        {check.checks.map((item) => (
          <li key={item.name} className={item.ok ? "ok" : "bad"}>{item.ok ? "✓" : "•"} {item.name}</li>
        ))}
      </ul>
      {check.note && <p className="ws-muted">{check.note}</p>}
      {status !== "verified" && (
        <button className="ws-button" type="button" disabled={busy || !check.ready} onClick={() => void ask()}>
          {busy ? <Loader2 className="spin" size={16} /> : <BadgeCheck size={16} />}
          {status === "pending" ? "Ask again" : "Ask for the badge"}
        </button>
      )}
      {status !== "verified" && !check.ready && <p className="ws-muted">Finish every check first.</p>}
      {check.moderator && status === "pending" && <p className="ws-muted">A moderator checks the shop by hand.</p>}
      {error && <p className="ws-error">{error}</p>}
    </section>
  );
}

function Captions({ products }: { products: WsProduct[] }) {
  const [product, setProduct] = useState(products[0]?.name ?? "");
  const [price, setPrice] = useState(products[0] ? money(products[0].price) : "");
  const [captions, setCaptions] = useState<Caption[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");

  async function generate() {
    if (!product.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await makeCaptions(product.trim(), price.trim());
      setCaptions(result.captions);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not make captions.");
    } finally {
      setBusy(false);
    }
  }

  async function copy(text: string) {
    if (await copyText(text)) {
      setCopied(text);
      window.setTimeout(() => setCopied(""), 1400);
    }
  }

  return (
    <div className="ws-stack">
      <section className="ws-card">
        <header><h3>Make 3 captions</h3></header>
        <div className="field-row">
          <label>Product
            <input value={product} onChange={(event) => setProduct(event.target.value)} placeholder="Fresh tomatoes" />
          </label>
          <label>Price
            <input value={price} onChange={(event) => setPrice(event.target.value)} placeholder="$1 per bucket" />
          </label>
        </div>
        <button className="ws-button" type="button" onClick={() => void generate()} disabled={busy || !product.trim()}>
          {busy ? <Loader2 className="spin" size={16} /> : <Sparkles size={16} />} Generate captions
        </button>
        {error && <p className="ws-error">{error}</p>}
      </section>

      {captions.map((caption, index) => (
        <section key={index} className="ws-card caption-card">
          <header>
            <h3>{caption.kind}</h3>
            <div className="ws-actions">
              <button type="button" className="ws-button ghost small" onClick={() => void copy(caption.text)}>
                {copied === caption.text ? <Check size={14} /> : <Copy size={14} />} Copy
              </button>
              <button type="button" className="ws-button ghost small" onClick={() => openShare(tiktokShare(caption.text))}>
                <Share2 size={14} /> TikTok
              </button>
              <button type="button" className="ws-button ghost small" onClick={() => openShare(whatsappShare(caption.text))}>
                <Share2 size={14} /> WhatsApp
              </button>
            </div>
          </header>
          <p>{caption.text}</p>
        </section>
      ))}
    </div>
  );
}

function Advertising({ products, shop }: { products: WsProduct[]; shop: Shop }) {
  const [product, setProduct] = useState(products[0]?.name ?? "");
  const [platform, setPlatform] = useState("TikTok");
  const [budget, setBudget] = useState("1");
  const [ad, setAd] = useState<Ad | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function generate() {
    if (!product.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      setAd(await makeAd(product.trim(), platform, budget));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not make the advert.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ws-stack">
      <section className="ws-card">
        <header><h3>Make an advert</h3></header>
        <label>Product
          <select value={product} onChange={(event) => setProduct(event.target.value)}>
            {products.length === 0 && <option value="">No products yet</option>}
            {products.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}
          </select>
        </label>
        <div className="field-row">
          <label>Platform
            <select value={platform} onChange={(event) => setPlatform(event.target.value)}>
              <option>TikTok</option>
              <option>WhatsApp</option>
              <option>Facebook</option>
            </select>
          </label>
          <label>Budget
            <div className="chip-row">
              {["1", "5", "10"].map((value) => (
                <button key={value} type="button" className={`chip ${budget === value ? "active" : ""}`}
                  onClick={() => setBudget(value)}>${value}</button>
              ))}
            </div>
          </label>
        </div>
        <button className="ws-button" type="button" onClick={() => void generate()} disabled={busy || !product.trim()}>
          {busy ? <Loader2 className="spin" size={16} /> : <Megaphone size={16} />} Generate ad text
        </button>
        {error && <p className="ws-error">{error}</p>}
      </section>

      {ad && (
        <section className="ws-card">
          <header><h3>{ad.headline}</h3></header>
          <p>{ad.text}</p>
          <p className="ad-tags">{ad.hashtags}</p>
          <p className="ws-muted">{ad.budget_note}</p>
          <p className="ws-muted">{shop.delivery} · {shop.town || "Zimbabwe"}</p>
          <div className="ws-actions">
            <button type="button" className="ws-button ghost small"
              onClick={() => void copyText(`${ad.headline}\n${ad.text}\n${ad.hashtags}\n${ad.share_url}`)}>
              <Copy size={14} /> Copy
            </button>
            <button type="button" className="ws-button ghost small"
              onClick={() => openShare(whatsappShare(`${ad.text}\n${ad.share_url}`))}>
              <Share2 size={14} /> Share
            </button>
            <a className="ws-button ghost small" href={ad.share_url} target="_blank" rel="noopener noreferrer">
              <ExternalLink size={14} /> Share link
            </a>
          </div>
        </section>
      )}
    </div>
  );
}

function Advisor() {
  const [log, setLog] = useState<{ role: "user" | "bot"; text: string }[]>([]);
  const [input, setInput] = useState("");

  function ask(question: string) {
    const found = ADVISOR.find((item) => item.question === question);
    setLog((current) => [
      ...current,
      { role: "user", text: question },
      { role: "bot", text: found?.answer ?? "Ask about price, captions, customers or a daily tip." },
    ]);
  }

  function send() {
    const text = input.trim();
    if (!text) return;
    const lowered = text.toLowerCase();
    const found = ADVISOR.find((item) => {
      const words = item.question.toLowerCase().split(" ");
      return words.some((word) => word.length > 3 && lowered.includes(word));
    })
      ?? (lowered.includes("price") ? ADVISOR[0]
        : lowered.includes("caption") ? ADVISOR[1]
          : lowered.includes("customer") ? ADVISOR[2]
            : ADVISOR[3]);
    setLog((current) => [...current, { role: "user", text }, { role: "bot", text: found.answer }]);
    setInput("");
  }

  return (
    <div className="ws-stack">
      <section className="ws-card">
        <header><h3>Quick help</h3></header>
        <div className="chip-row wrap">
          {ADVISOR.map((item) => (
            <button key={item.question} type="button" className="chip" onClick={() => ask(item.question)}>
              {item.question}
            </button>
          ))}
        </div>
      </section>

      <section className="ws-card advisor-log">
        {log.length === 0 && <p className="ws-muted">Ask a question about your shop. Answers are short and simple.</p>}
        {log.map((item, index) => (
          <p key={index} className={item.role === "user" ? "advisor-user" : "advisor-bot"}>{item.text}</p>
        ))}
      </section>

      <form className="ws-composer" onSubmit={(event) => { event.preventDefault(); send(); }}>
        <input value={input} onChange={(event) => setInput(event.target.value)} placeholder="Ask about your shop…" />
        <button className="ws-button" type="submit" disabled={!input.trim()} aria-label="Send">
          <Send size={16} />
        </button>
      </form>
    </div>
  );
}

function Settings({ shop, onSaved }: { shop: Shop; onSaved: (shop: Shop) => void }) {
  const [draft, setDraft] = useState<Shop>(shop);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  function set<K extends keyof Shop>(key: K, value: Shop[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  async function upload(file: File) {
    try {
      const url = await uploadPhoto(file);
      set("logo_url", url);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "The photo did not upload.");
    }
  }

  async function save() {
    setBusy(true);
    setError("");
    try {
      const next = await saveShop(draft);
      onSaved(next);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 1600);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="ws-card">
      <header><h3>Shop settings</h3></header>
      <label>Shop name
        <input value={draft.shop_name} onChange={(event) => set("shop_name", event.target.value)} />
      </label>
      <div className="field-row">
        <label>Town
          <input value={draft.town} onChange={(event) => set("town", event.target.value)} placeholder="Masvingo" />
        </label>
        <label>Phone
          <input value={draft.phone} onChange={(event) => set("phone", event.target.value)} placeholder="0771 234 567" />
        </label>
      </div>
      <label>Logo
        <input value={draft.logo_url ?? ""} onChange={(event) => set("logo_url", event.target.value || null)}
          placeholder="Photo link or upload" />
      </label>
      <input type="file" accept="image/png,image/jpeg,image/webp"
        onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); }} />
      <div className="field-row">
        <label>EcoCash number
          <input value={draft.ecocash} onChange={(event) => set("ecocash", event.target.value)} placeholder="0771 234 567" />
        </label>
        <label>Delivery
          <select value={draft.delivery} onChange={(event) => set("delivery", event.target.value)}>
            <option>Pickup</option>
            <option>Delivery</option>
            <option>Courier</option>
          </select>
        </label>
      </div>
      <label>Business hours
        <input value={draft.hours} onChange={(event) => set("hours", event.target.value)} placeholder="Mon to Sat, 8am to 6pm" />
      </label>
      <button className="ws-button" type="button" onClick={() => void save()} disabled={busy}>
        {busy ? <Loader2 className="spin" size={16} /> : <Check size={16} />} Save settings
      </button>
      {saved && <p className="ws-ok">Saved.</p>}
      {error && <p className="ws-error">{error}</p>}
    </section>
  );
}
