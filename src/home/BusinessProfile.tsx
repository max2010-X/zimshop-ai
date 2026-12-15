import { useEffect, useState } from "react";
import { BadgeCheck, Box, ChevronRight, Loader2, MessageCircle, Package, Plus, Settings, ShoppingBag, Store } from "lucide-react";
import { BottomNav } from "./BottomNav";
import { loadOrders, loadProducts, loadShop, money, type Shop, type WsOrder, type WsProduct } from "../workspace/api";
import "./profile.css";

type BizAccount = { name: string; phone: string; account_type: "business" | "creator" };

/** A Shopify-style business profile: shop card, numbers, and links to My Shop. */
export function BusinessProfile({ account, onOpenSettings }: { account: BizAccount; onOpenSettings: () => void }) {
  const [shop, setShop] = useState<Shop | null>(null);
  const [products, setProducts] = useState<WsProduct[]>([]);
  const [orders, setOrders] = useState<WsOrder[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    void Promise.all([loadShop().catch(() => null), loadProducts().catch(() => []), loadOrders("seller").catch(() => [])])
      .then(([s, p, o]) => {
        if (!live) return;
        setShop(s);
        setProducts(p);
        setOrders(o);
      })
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, []);

  const liveCount = products.filter((p) => p.status === "live").length;
  const pending = orders.filter((o) => o.status === "enquiry_sent" || o.status === "awaiting_merchant").length;
  const sales = orders.filter((o) => o.status === "completed").reduce((sum, o) => sum + o.total, 0);
  const views = products.reduce((sum, p) => sum + p.views, 0);

  return (
    <div className="store">
      <header className="store-top">
        <div className="store-bar">
          <p className="pro-title">Profile</p>
          <span className="grow" />
          <button className="icon-button" type="button" aria-label="Settings" onClick={onOpenSettings}><Settings size={20} /></button>
        </div>
      </header>

      <main className="pro-page">
        <section className="biz-hero">
          <div className="biz-mark" aria-hidden="true">
            <Store size={26} />
          </div>
          <div className="biz-id">
            <p className="biz-name">{shop?.name || account.name}</p>
            <p className="biz-kind">
              <span className="biz-tag">Business account</span>
              {shop?.verification_status === "verified" && <span className="biz-verified"><BadgeCheck size={14} /> Verified</span>}
            </p>
            <p className="ws-meta">{shop?.town || "Zimbabwe"} · {account.phone}</p>
          </div>
        </section>

        {loading ? (
          <p className="ws-loading"><Loader2 className="spin" size={16} /> Loading your shop…</p>
        ) : (
          <>
            <section className="pro-stats">
              <div className="pro-stat"><b>{liveCount}</b><span>Products</span></div>
              <div className="pro-stat"><b>{pending}</b><span>New orders</span></div>
              <div className="pro-stat"><b>{views}</b><span>Views</span></div>
              <div className="pro-stat"><b>{money(sales)}</b><span>Sales</span></div>
            </section>

            <div className="pro-actions">
              <a className="pro-action primary" href="#/my-shop"><Plus size={16} /> Add product</a>
              <a className="pro-action" href="#/orders"><Package size={16} /> Orders</a>
            </div>

            <section className="biz-card">
              <p className="biz-card-title">Your shop</p>
              <a className="biz-row" href="#/shop">
                <span className="biz-row-icon"><Store size={18} /></span>
                <span className="biz-row-text"><b>My shop</b><small>Shop details and profile</small></span>
                <ChevronRight size={17} />
              </a>
              <a className="biz-row" href="#/products">
                <span className="biz-row-icon"><ShoppingBag size={18} /></span>
                <span className="biz-row-text"><b>My products</b><small>{products.length} product{products.length === 1 ? "" : "s"} in your shop</small></span>
                <ChevronRight size={17} />
              </a>
              <a className="biz-row" href="#/orders">
                <span className="biz-row-icon"><Box size={18} /></span>
                <span className="biz-row-text"><b>Orders</b><small>{pending > 0 ? `${pending} waiting for you` : "No new orders"}</small></span>
                <ChevronRight size={17} />
              </a>
              <a className="biz-row" href="#/chat">
                <span className="biz-row-icon"><MessageCircle size={18} /></span>
                <span className="biz-row-text"><b>Ask ZimShop AI</b><small>Help with products and selling</small></span>
                <ChevronRight size={17} />
              </a>
            </section>

            {products.length > 0 && (
              <section className="biz-card">
                <p className="biz-card-title">Your products</p>
                <div className="biz-products">
                  {products.slice(0, 6).map((product) => (
                    <a key={product.id} className="biz-product" href="#/products">
                      <div className="biz-product-pic">
                        {product.photo ? <img src={product.photo.startsWith("http") ? product.photo : product.photo} alt="" /> : <span aria-hidden="true">🛍️</span>}
                      </div>
                      <p className="biz-product-name">{product.name}</p>
                      <p className="biz-product-price">{money(product.price)}</p>
                    </a>
                  ))}
                </div>
              </section>
            )}

            {!shop && (
              <p className="store-note">Open <a className="inline-link" href="#/shop">My shop</a> to set your shop name and start listing products.</p>
            )}
          </>
        )}
      </main>

      <BottomNav active="profile" />
    </div>
  );
}
