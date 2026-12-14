import { useEffect, useMemo, useState } from "react";
import {
  Check, CircleDot, Loader2, MessageCircle, PackageCheck, Star, Truck, X,
} from "lucide-react";
import { loadOrders as loadChatOrders } from "../chat";
import { SavedPanel } from "./Account";
import { WorkspaceShell } from "./Shell";
import {
  absolute, loadOrders, money, postReview, setOrderStatus, waLink, when,
  type OrderStatus, type WsOrder,
} from "./api";

type Role = "seller" | "buyer";
type Tab = { id: string; label: string };

const SELLER_TABS: Tab[] = [
  { id: "enquiries", label: "Enquiries" },
  { id: "active", label: "Active" },
  { id: "completed", label: "Done" },
  { id: "cancelled", label: "Cancelled" },
];

const BUYER_TABS: Tab[] = [
  { id: "current", label: "Current" },
  { id: "completed", label: "Done" },
  { id: "cancelled", label: "Cancelled" },
  { id: "saved", label: "Saved" },
];

const SELLER_GROUPS: Record<string, OrderStatus[]> = {
  enquiries: ["enquiry_sent", "awaiting_merchant"],
  active: ["confirmed", "preparing", "ready"],
  completed: ["completed"],
  cancelled: ["cancelled"],
};

const BUYER_GROUPS: Record<string, OrderStatus[]> = {
  current: ["enquiry_sent", "awaiting_merchant", "confirmed", "preparing", "ready"],
  completed: ["completed"],
  cancelled: ["cancelled"],
};

const STEPS: { id: OrderStatus; label: string }[] = [
  { id: "enquiry_sent", label: "Sent" },
  { id: "confirmed", label: "Confirmed" },
  { id: "preparing", label: "Making" },
  { id: "ready", label: "Ready" },
  { id: "completed", label: "Done" },
];

const LABELS: Record<OrderStatus, string> = {
  enquiry_sent: "Enquiry sent",
  awaiting_merchant: "Waiting for seller",
  confirmed: "Confirmed",
  preparing: "Preparing",
  ready: "Ready",
  completed: "Completed",
  cancelled: "Cancelled",
};

function ReviewBox({ order, onSaved, onError }: {
  order: WsOrder;
  onSaved: (rating: number) => void;
  onError: (message: string) => void;
}) {
  const [rating, setRating] = useState(order.rating ?? 0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(Boolean(order.rating));

  async function send() {
    if (rating < 1 || busy) return;
    setBusy(true);
    try {
      await postReview(order.id, rating, comment.trim());
      onSaved(rating);
      setDone(true);
      setComment("");
    } catch (problem) {
      onError(problem instanceof Error ? problem.message : "Could not send the review.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rate-box">
      <div className="rate-row">
        <span>{done ? "Your rating:" : "Rate this seller:"}</span>
        {[1, 2, 3, 4, 5].map((value) => (
          <button key={value} type="button" aria-label={`Rate ${value}`} className={rating >= value ? "on" : ""}
            onClick={() => { setRating(value); setDone(false); }}>
            <Star size={15} />
          </button>
        ))}
      </div>
      {!done && (
        <div className="ws-composer">
          <input value={comment} onChange={(event) => setComment(event.target.value)}
            placeholder="One line about the seller (optional)" maxLength={400} />
          <button className="ws-button small" type="button" disabled={rating < 1 || busy} onClick={() => void send()}>
            {busy ? <Loader2 className="spin" size={13} /> : <Check size={13} />} Send review
          </button>
        </div>
      )}
      {done && <p className="ws-ok">Thank you. Your review helps other buyers.</p>}
    </div>
  );
}

function fromChatOrders(): WsOrder[] {
  return loadChatOrders().map((order) => {
    const price = Number(String(order.price).replace(/[^0-9.]/g, "")) || 0;
    return {
      id: `chat-${order.id}`,
      product_id: null,
      product_name: order.name,
      product_image: null,
      price,
      quantity: 1,
      variant: "",
      total: price,
      payment: "WhatsApp",
      status: "enquiry_sent" as OrderStatus,
      product_link: "",
      enquiry_message: "",
      whatsapp_link: "",
      buyer_name: "",
      buyer_phone: "",
      buyer_town: order.town || "",
      shop_name: order.seller || "",
      seller_phone: "",
      rating: null,
      created_at: new Date(order.at).toISOString(),
      history: [],
    };
  });
}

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
            {shown.map((order) => {
              const stepIndex = STEPS.findIndex((step) => step.id === order.status);
              const sellerWhatsApp = order.whatsapp_link
                || (order.seller_phone ? waLink(order.seller_phone, order.enquiry_message || `Hi, about my order ${order.product_name}`) : "")
                || (order.buyer_phone ? waLink(order.buyer_phone, `Hi ${order.buyer_name || ""}, about your order ${order.product_name}`) : "");
              return (
                <article key={order.id} className="order-card">
                  <header className="order-head">
                    <div>
                      <strong>{order.product_name || "Product"}</strong>
                      <p className="ws-meta">
                        #{order.id.slice(0, 8).toUpperCase()} · {when(order.created_at)}
                        {order.variant ? ` · ${order.variant}` : ""}
                      </p>
                    </div>
                    <span className={`status-pill ${order.status}`}>{LABELS[order.status]}</span>
                  </header>

                  <div className="order-body">
                    <div className="mini-photo">
                      {order.product_image ? <img src={absolute(order.product_image)} alt="" /> : <span>🛍️</span>}
                    </div>
                    <div className="order-facts">
                      {role === "seller" ? (
                        <>
                          <p><b>{order.buyer_name || "Buyer"}</b></p>
                          <p>{[order.buyer_phone, order.buyer_town].filter(Boolean).join(" · ") || "Contact in WhatsApp"}</p>
                        </>
                      ) : (
                        <>
                          <p><b>{order.shop_name || "Seller"}</b></p>
                          <p>{order.seller_phone || "Phone in WhatsApp"}</p>
                        </>
                      )}
                      <p>Qty {order.quantity} · <b>{money(order.total)}</b></p>
                    </div>
                  </div>

                  {order.status !== "cancelled" && role === "buyer" && (
                    <div className="progress">
                      {STEPS.map((step) => {
                        const spot = STEPS.findIndex((item) => item.id === step.id);
                        return (
                          <div key={step.id} className={`progress-step ${spot <= stepIndex ? "done" : ""}`}>
                            <span>{spot <= stepIndex ? <Check size={11} /> : <CircleDot size={11} />}</span>
                            <small>{step.label}</small>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {role === "seller" && order.status === "completed" && order.rating ? (
                    <p className="ws-meta">Buyer rated {order.rating} of 5.</p>
                  ) : null}

                  {role === "buyer" && order.status === "completed" && !order.id.startsWith("chat-") && (
                    <ReviewBox
                      order={order}
                      onSaved={(rating) => setOrders((current) =>
                        current.map((item) => (item.id === order.id ? { ...item, rating } : item)))}
                      onError={setError}
                    />
                  )}

                  <div className="ws-actions wrap">
                    {role === "seller" ? (
                      <>
                        {order.status === "enquiry_sent" && (
                          <button type="button" className="ws-button small"
                            onClick={() => void change(order, "awaiting_merchant", "Seller has seen the enquiry.")}>
                            <Check size={13} /> Seen
                          </button>
                        )}
                        {(order.status === "enquiry_sent" || order.status === "awaiting_merchant") && (
                          <button type="button" className="ws-button small"
                            onClick={() => void change(order, "confirmed", "Seller confirmed the order in WhatsApp.")}>
                            <Check size={13} /> Confirm
                          </button>
                        )}
                        {order.status === "confirmed" && (
                          <button type="button" className="ws-button small"
                            onClick={() => void change(order, "preparing", "Seller started preparing the order.")}>
                            <PackageCheck size={13} /> Start
                          </button>
                        )}
                        {order.status === "preparing" && (
                          <button type="button" className="ws-button small"
                            onClick={() => void change(order, "ready", "Ready for collection or dispatch.")}>
                            <Truck size={13} /> Ready
                          </button>
                        )}
                        {order.status === "ready" && (
                          <button type="button" className="ws-button small"
                            onClick={() => void change(order, "completed", "Order completed.")}>
                            <Check size={13} /> Complete
                          </button>
                        )}
                        {["enquiry_sent", "awaiting_merchant", "confirmed", "preparing", "ready"].includes(order.status) && (
                          <button type="button" className="ws-button ghost small danger"
                            onClick={() => void change(order, "cancelled", "Seller cancelled the order.")}>
                            <X size={13} /> Cancel
                          </button>
                        )}
                        {sellerWhatsApp ? (
                          <a className="ws-button ghost small" href={sellerWhatsApp}
                            target="_blank" rel="noopener noreferrer">
                            <MessageCircle size={13} /> Chat Buyer
                          </a>
                        ) : null}
                      </>
                    ) : (
                      <>
                        {order.status === "enquiry_sent" && !order.id.startsWith("chat-") && (
                          <button type="button" className="ws-button small"
                            onClick={() => void change(order, "awaiting_merchant", "Buyer sent the WhatsApp message.")}>
                            <MessageCircle size={13} /> I messaged the seller
                          </button>
                        )}
                        {order.status === "ready" && (
                          <button type="button" className="ws-button small"
                            onClick={() => void change(order, "completed", "Buyer received the order.")}>
                            <Check size={13} /> Item received
                          </button>
                        )}
                        {["enquiry_sent", "awaiting_merchant"].includes(order.status) && !order.id.startsWith("chat-") && (
                          <button type="button" className="ws-button ghost small danger"
                            onClick={() => void change(order, "cancelled", "Buyer cancelled the enquiry.")}>
                            <X size={13} /> Cancel
                          </button>
                        )}
                        {sellerWhatsApp ? (
                          <a className="ws-button ghost small" href={sellerWhatsApp}
                            target="_blank" rel="noopener noreferrer">
                            <MessageCircle size={13} /> WhatsApp seller
                          </a>
                        ) : null}
                        {order.product_link && (
                          <a className="ws-button ghost small" href={order.product_link}
                            target="_blank" rel="noopener noreferrer">
                            <Truck size={13} /> Product page
                          </a>
                        )}
                      </>
                    )}
                  </div>

                  {order.history.length > 0 && (
                    <details className="order-history">
                      <summary>History ({order.history.length})</summary>
                      <ul>
                        {order.history.map((event, index) => (
                          <li key={index}>
                            <b>{LABELS[event.status]}</b> · {event.actor} · {when(event.at)}
                            {event.note ? ` · ${event.note}` : ""}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}
