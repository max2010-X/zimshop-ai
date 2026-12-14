import { useEffect, useState } from "react";
import {
  BadgeCheck, ChevronRight, Clapperboard, Loader2, Package, ReceiptText, Sparkles, Star, Store, Users,
} from "lucide-react";
import { WorkspaceShell } from "../workspace/Shell";
import { AccountButton, useAccount } from "../workspace/Account";
import { absolute, loadOrders, loadProducts, loadShop, type Shop, type WsOrder, type WsProduct } from "../workspace/api";
import "./home.css";

const LINKS = [
  { href: "#/shop", label: "My Shop", note: "Name, town, phone and the verified badge", Icon: Store },
  { href: "#/products", label: "My Products", note: "Add, edit and boost your stock", Icon: Package },
  { href: "#/orders", label: "My Orders", note: "Enquiries and confirmed sales", Icon: ReceiptText },
  { href: "#/feed", label: "Feed", note: "Posts, SnapFind, Trends and moderation", Icon: Users },
  { href: "#/reels", label: "Reels", note: "Short videos with a product on screen", Icon: Clapperboard },
  { href: "#/chat", label: "Ask ZimShop AI", note: "Find products and prices in plain words", Icon: Sparkles },
];

export function Profile() {
  const { account, ready } = useAccount();
  const [shop, setShop] = useState<Shop | null>(null);
  const [products, setProducts] = useState<WsProduct[]>([]);
  const [orders, setOrders] = useState<WsOrder[]>([]);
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
      .catch((problem: Error) => live && setError(problem.message));
    return () => { live = false; };
  }, []);

  const name = account?.name || shop?.shop_name || "Guest";
  const sales = orders.filter((order) =>
    ["confirmed", "preparing", "ready", "completed"].includes(order.status)).length;

  return (
    <WorkspaceShell navKey="profile" title="Profile" subtitle="Your account, your shop and the shortcuts you need.">
      <div className="ws-body">
        {error && <p className="ws-error">{error}</p>}

        <section className="shop-head">
          <div className="shop-logo">
            {shop?.logo_url ? <img src={absolute(shop.logo_url)} alt="" /> : <span className="profile-initial">{name.slice(0, 1).toUpperCase()}</span>}
          </div>
          <div className="shop-id">
            <h2>{name}</h2>
            <p>{!ready ? "Checking your account…" : account ? account.phone : "You are browsing as a guest"}</p>
            <div className="shop-badges">
              {shop?.verified && <span className="badge"><BadgeCheck size={13} /> Verified shop</span>}
              <span className="badge"><Star size={13} /> {shop?.rating?.toFixed(1) ?? "5.0"}</span>
              <span className="badge"><Package size={13} /> {products.length} products</span>
              <span className="badge"><ReceiptText size={13} /> {sales} sales</span>
            </div>
          </div>
          <AccountButton />
        </section>

        <div className="profile-links">
          {LINKS.map(({ href, label, note, Icon }) => (
            <a key={href} className="profile-link" href={href}>
              <span className="profile-link-icon"><Icon size={18} /></span>
              <span>
                <b>{label}</b>
                <small>{note}</small>
              </span>
              <ChevronRight size={17} />
            </a>
          ))}
        </div>

        <section className="ws-card">
          <header><h3>How ZimShop works</h3></header>
          <p className="ws-muted">
            An enquiry is not a sale. You agree the price on WhatsApp, then you confirm the order.
            There is no online payment and no delivery partner inside ZimShop.
          </p>
          <p className="ws-muted">Signed in with a phone number, your shop follows you to another phone.</p>
        </section>
      </div>
      {!ready && <p className="ws-loading"><Loader2 className="spin" size={16} /> Loading your profile…</p>}
    </WorkspaceShell>
  );
}
