import { useEffect, useMemo, useState } from "react";
import {
  Check, Loader2, MessageCircle, PackageCheck, RotateCcw, Star, Truck, X, CircleDot,
} from "lucide-react";
import { loadOrders as loadChatOrders } from "../chat";
import { WorkspaceShell } from "./Shell";
import {
  absolute, createOrder, loadOrders, money, setOrderStatus, waLink, when,
  type OrderStatus, type WsOrder,
} from "./api";

type Role = "seller" | "buyer";

const SELLER_TABS: { id: OrderStatus; label: string }[] = [
  { id: "new", label: "New" },
  { id: "preparing", label: "Preparing" },
  { id: "delivering", label: "Delivering" },
  { id: "delivered", label: "Delivered" },
  { id: "cancelled", label: "Cancelled" },
];

const BUYER_TABS: { id: "current" | "delivered" | "cancelled"; label: string }[] = [
  { id: "current", label: "Current" },
  { id: "delivered", label: "Delivered" },
  { id: "cancelled", label: "Cancelled" },
];

const STEPS: { id: OrderStatus; label: string }[] = [
  { id: "new", label: "Ordered" },
  { id: "preparing", label: "Preparing" },
  { id: "delivering", label: "On Way" },
  { id: "delivered", label: "Delivered" },
];

function fromChatOrders(): WsOrder[] {
  return loadChatOrders().map((order) => ({
    id: `chat-${order.id}`,
    product_name: order.name,
    product_image: null,
    price: Number(String(order.price).replace(/[^0-9.]/g, "")) || 0,
    quantity: 1,
    total: Number(String(order.price).replace(/[^0-9.]/g, "")) || 0,
    payment: "EcoCash",
    status: "new",
    buyer_name: "",
    buyer_phone: "",
    buyer_town: order.town || "",
    shop_name: order.seller || "",
    seller_phone: "",
    rating: null,
    created_at: new Date(order.at).toISOString(),
  }));
}

export function MyOrders() {
  const [role, setRole] = useState<Role>("seller");
  const [tab, setTab] = useState<string>("new");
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
    setTab(next === "seller" ? "new" : "current");
    setError("");
  }

  const counts = useMemo(() => {
    const result: Record<string, number> = {};
    for (const order of orders) result[order.status] = (result[order.status] ?? 0) + 1;
    return result;
  }, [orders]);

  const shown = useMemo(() => {
    if (role === "seller") return orders.filter((order) => order.status === tab);
    if (tab === "current") return orders.filter((order) => ["new", "preparing", "delivering"].includes(order.status));
    return orders.filter((order) => order.status === (tab as OrderStatus));
  }, [orders, role, tab]);

  async function change(order: WsOrder, status: OrderStatus) {
    if (order.id.startsWith("chat-")) {
      setError("This is a chat enquiry. Open the chat with the seller to confirm it.");
      return;
    }
    try {
      const next = await setOrderStatus(order.id, status);
      setOrders((current) => current.map((item) => (item.id === next.id ? next : item)));
      setNotice(`Order ${status}.`);
      window.setTimeout(() => setNotice(""), 1600);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not change the order.");
    }
  }

  async function rate(order: WsOrder, value: number) {
    if (order.id.startsWith("chat-")) return;
    try {
      const next = await setOrderStatus(order.id, "delivered", value);
      setOrders((current) => current.map((item) => (item.id === next.id ? next : item)));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not save the rating.");
    }
  }

  async function reorder(order: WsOrder) {
    try {
      const next = await createOrder({
        product_name: order.product_name,
        product_image: order.product_image,
        price: order.price,
        quantity: order.quantity,
        payment: order.payment,
        buyer_name: order.buyer_name,
        buyer_phone: order.buyer_phone,
        buyer_town: order.buyer_town,
        shop_name: order.shop_name,
        seller_phone: order.seller_phone,
        seller_client_id: "",
      });
      setOrders((current) => [next, ...current]);
      setTab("current");
      setNotice("Order sent again.");
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not send the order again.");
    }
  }

  const tabs = role === "seller" ? SELLER_TABS : BUYER_TABS;

  return (
    <WorkspaceShell title="My Orders" subtitle="Follow every order from start to finish.">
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
          {tabs.map((item) => (
            <button key={item.id} type="button" className={tab === item.id ? "active" : ""} onClick={() => setTab(item.id)}>
              {item.label}
              {role === "seller" && counts[item.id] ? <span className="tab-count">{counts[item.id]}</span> : null}
            </button>
          ))}
        </nav>

        {error && <p className="ws-error">{error}</p>}
        {notice && <p className="ws-ok">{notice}</p>}

        {loading ? (
          <p className="ws-loading"><Loader2 className="spin" size={18} /> Loading orders…</p>
        ) : shown.length === 0 ? (
          <div className="ws-empty">
            <PackageCheck size={26} />
            <h3>No orders here</h3>
            <p>{role === "seller"
              ? "When a buyer sends an order it lands in New."
              : "Search for a product in chat, then tap Buy on Alba Express."}</p>
            <a className="ws-button" href="#/">Open chat</a>
          </div>
        ) : (
          <div className="order-list">
            {shown.map((order) => (
              <article key={order.id} className="order-card">
                <header className="order-head">
                  <div>
                    <strong>{order.product_name || "Product"}</strong>
                    <p className="ws-meta">#{order.id.slice(0, 8).toUpperCase()} · {when(order.created_at)}</p>
                  </div>
                  <span className={`status-pill ${order.status}`}>{order.status}</span>
                </header>

                <div className="order-body">
                  <div className="mini-photo">
                    {order.product_image ? <img src={absolute(order.product_image)} alt="" /> : <span>🛍️</span>}
                  </div>
                  <div className="order-facts">
                    {role === "seller" ? (
                      <>
                        <p><b>{order.buyer_name || "Buyer"}</b></p>
                        <p>{[order.buyer_phone, order.buyer_town].filter(Boolean).join(" · ") || "Contact in chat"}</p>
                      </>
                    ) : (
                      <>
                        <p><b>{order.shop_name || "Seller"}</b></p>
                        <p>{order.payment} · {order.seller_phone || "Phone in chat"}</p>
                      </>
                    )}
                    <p>Qty {order.quantity} · <b>{money(order.total)}</b></p>
                  </div>
                </div>

                {role === "buyer" && order.status !== "cancelled" && (
                  <div className="progress">
                    {STEPS.map((step) => {
                      const index = STEPS.findIndex((item) => item.id === order.status);
                      const spot = STEPS.findIndex((item) => item.id === step.id);
                      return (
                        <div key={step.id} className={`progress-step ${spot <= index ? "done" : ""}`}>
                          <span>{spot <= index ? <Check size={11} /> : <CircleDot size={11} />}</span>
                          <small>{step.label}</small>
                        </div>
                      );
                    })}
                  </div>
                )}

                {role === "buyer" && order.status === "delivered" && (
                  <div className="rate-row">
                    <span>Rate:</span>
                    {[1, 2, 3, 4, 5].map((value) => (
                      <button key={value} type="button" aria-label={`Rate ${value}`}
                        className={(order.rating ?? 0) >= value ? "on" : ""}
                        onClick={() => void rate(order, value)}>
                        <Star size={15} />
                      </button>
                    ))}
                  </div>
                )}

                <div className="ws-actions wrap">
                  {role === "seller" ? (
                    <>
                      {order.status === "new" && (
                        <button type="button" className="ws-button small" onClick={() => void change(order, "preparing")}>
                          <Check size={13} /> Accept
                        </button>
                      )}
                      {order.status === "new" && (
                        <button type="button" className="ws-button ghost small danger" onClick={() => void change(order, "cancelled")}>
                          <X size={13} /> Reject
                        </button>
                      )}
                      {order.status === "preparing" && (
                        <button type="button" className="ws-button small" onClick={() => void change(order, "delivering")}>
                          <Truck size={13} /> Delivering
                        </button>
                      )}
                      {order.status === "delivering" && (
                        <button type="button" className="ws-button small" onClick={() => void change(order, "delivered")}>
                          <PackageCheck size={13} /> Delivered
                        </button>
                      )}
                      {order.buyer_phone ? (
                        <a className="ws-button ghost small" href={waLink(order.buyer_phone, `Hi ${order.buyer_name || ""}, about your order ${order.product_name}`) || "#"}
                          target="_blank" rel="noopener noreferrer">
                          <MessageCircle size={13} /> Chat Buyer
                        </a>
                      ) : (
                        <a className="ws-button ghost small" href="#/"><MessageCircle size={13} /> Chat</a>
                      )}
                    </>
                  ) : (
                    <>
                      <button type="button" className="ws-button ghost small"
                        onClick={() => setNotice(`This order is ${order.status}. ${STEPS.map((step) => step.label).join(" > ")}`)}>
                        <Truck size={13} /> Track
                      </button>
                      {order.seller_phone && (
                        <a className="ws-button ghost small" href={waLink(order.seller_phone, `Hi, about my order ${order.product_name}`) || "#"}
                          target="_blank" rel="noopener noreferrer">
                          <MessageCircle size={13} /> Chat Seller
                        </a>
                      )}
                      {order.status === "new" && !order.id.startsWith("chat-") && (
                        <button type="button" className="ws-button ghost small danger" onClick={() => void change(order, "cancelled")}>
                          <X size={13} /> Cancel
                        </button>
                      )}
                      {order.status !== "cancelled" && (
                        <button type="button" className="ws-button ghost small" onClick={() => void reorder(order)}>
                          <RotateCcw size={13} /> Reorder
                        </button>
                      )}
                    </>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}
