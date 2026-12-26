import { useEffect, useMemo, useState } from "react";
import {
  BadgeCheck, Bell, Loader2, Package, Search, ShieldCheck, Sparkles, Star, Store as StoreIcon, X,
} from "lucide-react";
import { BottomNav } from "../home/BottomNav";
import { absolute, loadStore, money, type StoreProduct } from "../workspace/api";
import { OrderSheet } from "./OrderSheet";
import { DEMO_CATEGORIES, DEMO_PRODUCTS, type DemoProduct } from "./demoProducts";
import "./store.css";

export type Picked =
  | { kind: "demo"; item: DemoProduct }
  | { kind: "real"; item: StoreProduct };

export function Store() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("For you");
  const [real, setReal] = useState<StoreProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [picked, setPicked] = useState<Picked | null>(null);
  const [toast, setToast] = useState("");

  useEffect(() => {
    let live = true;
    void loadStore()
      .then((body) => live && setReal(body.products))
      .catch((problem: Error) => live && setError(problem.message))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const needle = query.trim().toLowerCase();

  const demo = useMemo(() => DEMO_PRODUCTS.filter((item) => {
    const text = `${item.name} ${item.shop} ${item.town} ${item.category}`.toLowerCase();
    if (needle && !text.includes(needle)) return false;
    return category === "For you" || item.category === category;
  }), [needle, category]);

  const live = useMemo(() => real.filter((item) => {
    const text = `${item.name} ${item.shop_name} ${item.town} ${item.category}`.toLowerCase();
    if (needle && !text.includes(needle)) return false;
    return category === "For you" || item.category === category;
  }), [real, needle, category]);

  return (
    <div className="store">
      <header className="store-top">
        <div className="store-bar">
          <a className="store-logo" href="#/" aria-label="ZimShop home">
            <span className="brand-mark">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
                <path d="M6 8h12l-1 12H7L6 8Z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" />
              </svg>
            </span>
            <span className="brand-word">ZimShop<i>.</i></span>
          </a>
          <a className="icon-button" href="#/orders" aria-label="Your orders"><Bell size={20} /></a>
        </div>
        <form className="store-search" onSubmit={(event) => event.preventDefault()}>
          <Search size={17} />
          <input value={query} onChange={(event) => setQuery(event.target.value)}
            placeholder="Search products from shops" aria-label="Search the store" enterKeyHint="search" />
          {query && <button type="button" className="store-clear" onClick={() => setQuery("")} aria-label="Clear search"><X size={15} /></button>}
        </form>
      </header>

      <div className="store-banner">
        <ShieldCheck size={16} />
        <p><b>Order on WhatsApp.</b> You agree the price with the shop. ZimShop takes no payment.</p>
      </div>

      <nav className="store-chips" aria-label="Categories">
        {DEMO_CATEGORIES.map((name) => (
          <button key={name} type="button" className={`store-chip ${category === name ? "active" : ""}`}
            onClick={() => setCategory(name)}>{name}</button>
        ))}
        {[...new Set(real.map((item) => item.category))].filter((name) => !DEMO_CATEGORIES.includes(name)).map((name) => (
          <button key={name} type="button" className={`store-chip ${category === name ? "active" : ""}`}
            onClick={() => setCategory(name)}>{name}</button>
        ))}
      </nav>

      {error && <p className="home-error">{error}</p>}

      <main className="store-feed">
        {live.length > 0 && (
          <section>
            <h2 className="store-title"><StoreIcon size={16} /> Real shops <span>{live.length}</span></h2>
            <div className="store-grid">
              {live.map((item) => (
                <button key={item.id} type="button" className="store-card" onClick={() => setPicked({ kind: "real", item })}>
                  <div className="store-art real">
                    {item.photo
                      ? <img src={absolute(item.photo)} alt={`${item.name} product photo`} loading="lazy" />
                      : <span aria-hidden="true">🛍️</span>}
                  </div>
                  <div className="store-info">
                    <p className="store-name">{item.name}</p>
                    <p className="store-shop">
                      {item.shop_avatar && <img className="store-shop-img" src={absolute(item.shop_avatar)} alt={`${item.shop_name} logo`} loading="lazy" />}
                      <span>{item.shop_name}{item.verified && <BadgeCheck className="tick" size={13} />}</span>
                    </p>
                    <p className="store-retail">{money(item.price)}</p>
                    <p className="store-town">{item.town || "Zimbabwe"} · {item.stock > 0 ? `${item.stock} left` : "Out of stock"}</p>
                    <span className="store-order">Place order</span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        <section>
          <h2 className="store-title"><Sparkles size={16} /> For you <span>{demo.length}</span></h2>
          <div className="store-grid">
            {demo.map((item) => (
              <button key={item.id} type="button" className="store-card" onClick={() => setPicked({ kind: "demo", item })}>
                <div className="store-art">
                  <img src={item.photo} alt={`${item.name} demo photo`} loading="eager" decoding="async" />
                  <span className="store-demo">Demo</span>
                </div>
                <div className="store-info">
                  <p className="store-name">{item.name}</p>
                  <p className="store-shop">{item.shop}</p>
                  <p className="store-retail">
                    {money(item.price)}
                    {item.was && <s>{money(item.was)}</s>}
                  </p>
                  <p className="store-town">
                    <Star size={11} /> {item.rating} · {item.sold} sold
                  </p>
                  <span className="store-order">Place order</span>
                </div>
              </button>
            ))}
          </div>
        </section>

        {loading && (
          <p className="ws-loading"><Loader2 className="spin" size={16} /> Loading real shops…</p>
        )}
        {!loading && live.length === 0 && (
          <p className="store-note">
            <Package size={15} /> No live products from real shops yet. A business account adds products in My Shop.
          </p>
        )}
      </main>

      <BottomNav active="store" />
      {picked && <OrderSheet picked={picked} onClose={() => setPicked(null)} onNotice={setToast} />}
      {toast && <p className="home-toast">{toast}</p>}
    </div>
  );
}
