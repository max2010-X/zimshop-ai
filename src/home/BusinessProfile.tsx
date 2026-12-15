import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  BadgeCheck, ChevronRight, Eye, Loader2, Package, Plus, ReceiptText, Settings, Share2, Star, Store,
} from "lucide-react";
import { WorkspaceShell } from "../workspace/Shell";
import { AccountButton } from "../workspace/Account";
import { ProfileSettings } from "./Profile";
import { absolute, loadOrders, loadProducts, loadShop, money, type Account, type Shop, type WsOrder, type WsProduct } from "../workspace/api";
import "./profile.css";

const LINKS = [
  { href: "#/shop", label: "My Shop", note: "Name, town, phone and hours", Icon: Store },
  { href: "#/products", label: "My Products", note: "Add, edit and boost stock", Icon: Package },
  { href: "#/orders", label: "My Orders", note: "Enquiries and confirmed sales", Icon: ReceiptText },
  { href: "#/reels", label: "Reels", note: "Show a product in a short video", Icon: Share2 },
];

/** A business account, built like a shop dashboard. */
export function BusinessProfile({ account }: { account: Account }) {
  const [shop, setShop] = useState<Shop | null>(null);
  const [products, setProducts] = useState<WsProduct[]>([]);
  const [orders, setOrders] = useState<WsOrder[]>([]);
  const [error, setError] = useState("");
  const [settings, setSettings] = useState(false);

  useEffect(() => {
    let live = true;
    void Promise.all([loadShop(), loadProducts(), loadOrders("seller")])
      .then(([nextShop, nextProducts, nextOrders]) => {
        if (!live) return;
        setShop(nextShop);
        setProducts(nextProducts);
        setOrders(nextOrders);
      })
      .catch((problem: Error) => live && setError(problem.message));
    return () => { live = false; };
  }, []);

  const name = shop?.shop_name || account.name;
  const sales = orders.filter((order) => ["confirmed", "preparing", "ready", "completed"].includes(order.status)).length;
  const enquiries = orders.length;
  const views = products.reduce((total, product) => total + (product.views || 0), 0);

  return (
    <WorkspaceShell navKey="profile" title="Business" subtitle="Your shop at a glance.">
      <div className="ws-body">
        {error && <p className="ws-error">{error}</p>}

        <section className="biz-head">
          <div className="biz-logo">
            {shop?.logo_url
              ? <img src={absolute(shop.logo_url)} alt="" />
              : account.avatar_url
                ? <img src={absolute(account.avatar_url)} alt="" />
                : <span>{name.slice(0, 1).toUpperCase()}</span>}
          </div>
          <div className="biz-id">
            <h2>{name}{shop?.verified && <BadgeCheck className="tick" size={16} />}</h2>
            <p>{shop?.town || "Zimbabwe"} · {account.phone}</p>
            <span className="biz-chip">Business account</span>
          </div>
          <div className="biz-head-actions">
            <button className="icon-button" type="button" aria-label="Settings" onClick={() => setSettings(true)}>
              <Settings size={19} />
            </button>
            <AccountButton />
          </div>
        </section>

        <section className="biz-stats">
          <div><b>{products.length}</b><small>Products</small></div>
          <div><b>{enquiries}</b><small>Enquiries</small></div>
          <div><b>{sales}</b><small>Sales</small></div>
          <div><b>{views}</b><small>Views</small></div>
        </section>

        <div className="biz-actions">
          <a className="ws-button" href="#/products"><Plus size={16} /> Add product</a>
          <a className="ws-button ghost" href="#/shop"><Store size={16} /> Shop settings</a>
        </div>

        <section className="ws-card">
          <header className="biz-card-head">
            <h3>Your products</h3>
            <a href="#/products">See all <ChevronRight size={14} /></a>
          </header>
          {products.length === 0 ? (
            <div className="ws-empty">
              <Package size={24} />
              <h3>No products yet</h3>
              <p>Add your first product. It shows in the store and in the AI answer.</p>
              <a className="ws-button" href="#/products">Add a product</a>
            </div>
          ) : (
            <ul className="biz-products">
              {products.slice(0, 4).map((product) => (
                <li key={product.id}>
                  <div className="biz-photo">
                    {product.photos[0]
                      ? <img src={absolute(product.photos[0])} alt="" loading="lazy" />
                      : <span aria-hidden="true">🛍️</span>}
                  </div>
                  <div className="biz-product-info">
                    <b>{product.name}</b>
                    <small>{money(product.price)} · {product.stock} in stock</small>
                  </div>
                  <span className={`biz-state ${product.status}`}>{product.status === "live" ? "Live" : "Draft"}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="ws-card">
          <header className="biz-card-head"><h3>Shortcuts</h3></header>
          <div className="profile-links">
            {LINKS.map(({ href, label, note, Icon }) => (
              <a key={href} className="profile-link" href={href}>
                <span className="profile-link-icon"><Icon size={18} /></span>
                <span><b>{label}</b><small>{note}</small></span>
                <ChevronRight size={17} />
              </a>
            ))}
          </div>
        </section>

        <section className="ws-card">
          <header className="biz-card-head"><h3>Trust</h3></header>
          <p className="ws-meta">
            <Star size={13} /> {(shop?.rating ?? 5).toFixed(1)} stars · {sales} completed sales
          </p>
          <p className="ws-muted">
            A buyer clicking WhatsApp is an enquiry. Only you confirm the order. ZimShop takes no payment.
          </p>
          <a className="ws-button ghost small" href="#/shop"><Eye size={14} /> Ask for the verified badge</a>
        </section>
      </div>

      {settings && createPortal(
        <ProfileSettingsFor account={account} onClose={() => setSettings(false)} />,
        document.body,
      )}
    </WorkspaceShell>
  );
}

function ProfileSettingsFor({ account, onClose }: { account: Account; onClose: () => void }) {
  return <ProfileSettings account={account} onClose={onClose} />;
}

export function ProfileLoading() {
  return <p className="ws-loading"><Loader2 className="spin" size={16} /> Loading your shop…</p>;
}
