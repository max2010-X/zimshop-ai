import { useEffect, useMemo, useState } from "react";
import { Loader2, PackageCheck } from "lucide-react";
import { SavedPanel } from "./SavedPanel";
import { WorkspaceShell } from "./Shell";
import { loadOrders, setOrderStatus, type OrderStatus, type WsOrder } from "./api";
import {
  BUYER_GROUPS, BUYER_TABS, LABELS, SELLER_GROUPS, SELLER_TABS,
  fromChatOrders, type Role,
} from "./MyOrdersParts";
import { OrderCard } from "./OrderCard";

export function MyOrders() {
  const [role, setRole] = useState<Role>("seller");
  const [tab, setTab] = useState<string>("enquiries");
  const [orders, setOrders] = useState<WsOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let live = true;
    setLoading(true);
    void loadOrders(role)
      .then((next) => {
        if (!live) return;
        setOrders(role === "buyer" ? [...next, ...fromChatOrders()] : next);
      })
      .catch((problem: Error) => live && setError(problem.message))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [role]);

  function switchRole(next: Role) {
    setRole(next);
    setTab(next === "seller" ? "enquiries" : "current");
    setError("");
  }

  const counts = useMemo(() => {
    const result: Record<string, number> = {};
    for (const order of orders) result[order.status] = (result[order.status] ?? 0) + 1;
    return result;
  }, [orders]);

  const shown = useMemo(() => {
    const groups = role === "seller" ? SELLER_GROUPS : BUYER_GROUPS;
    const wanted = groups[tab] ?? [];
    return orders.filter((order) => wanted.includes(order.status));
  }, [orders, role, tab]);

  async function change(order: WsOrder, status: OrderStatus, note = "") {
    if (order.id.startsWith("chat-")) {
      setError("This enquiry came from the chat. Open the chat to confirm it with the seller.");
      return;
    }
    try {
      const next = await setOrderStatus(order.id, status, { note });
      setOrders((current) => current.map((item) => (item.id === next.id ? next : item)));
      setNotice(`${order.product_name || "Order"}: ${LABELS[status]}.`);
      window.setTimeout(() => setNotice(""), 1800);
      setError("");
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not change the order.");
    }
  }

  const tabs = role === "seller" ? SELLER_TABS : BUYER_TABS;

  return (
    <WorkspaceShell title="My Orders" subtitle="WhatsApp enquiries from first message to done.">
      <div className="ws-body">
        <div className="role-toggle">
          <button type="button" className={role === "seller" ? "active" : ""} onClick={() => switchRole("seller")}>
            As Seller
          </button>
          <button type="button" className={role === "buyer" ? "active" : ""} onClick={() => switchRole("buyer")}>
            As Buyer
          </button>
        </div>

        <nav className="ws-tabs" aria-label="Order tabs">
          {tabs.map((item) => {
            const group = (role === "seller" ? SELLER_GROUPS : BUYER_GROUPS)[item.id] ?? [];
            const count = group.reduce((total, status) => total + (counts[status] ?? 0), 0);
            return (
              <button key={item.id} type="button" className={tab === item.id ? "active" : ""} onClick={() => setTab(item.id)}>
                {item.label}
                {count ? <span className="tab-count">{count}</span> : null}
              </button>
            );
          })}
        </nav>

        {error && <p className="ws-error">{error}</p>}
        {notice && <p className="ws-ok">{notice}</p>}

        {role === "buyer" && tab === "saved" ? (
          <SavedPanel />
        ) : loading ? (
          <p className="ws-loading"><Loader2 className="spin" size={18} /> Loading orders…</p>
        ) : shown.length === 0 ? (
          <div className="ws-empty">
            <PackageCheck size={26} />
            <h3>No orders here</h3>
            <p>{role === "seller"
              ? "When a buyer sends a WhatsApp enquiry it lands in Enquiries."
              : "Search for a product in chat, then tap Order on WhatsApp."}</p>
            <a className="ws-button" href="#/">Open chat</a>
          </div>
        ) : (
          <div className="order-list">
            {shown.map((order) => (
              <OrderCard key={order.id} order={order} role={role}
                onChange={(status, note) => void change(order, status, note)}
                onSaved={(rating) => setOrders((c) => c.map((i) => (i.id === order.id ? { ...i, rating } : i)))}
                onError={setError} />
            ))}
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}
