import { useEffect, useMemo, useState } from "react";
import {
  Check, CircleDot, Loader2, MessageCircle, PackageCheck, Star, Truck, X,
} from "lucide-react";
import { loadOrders as loadChatOrders } from "../chat";
import { SavedPanel } from "./SavedPanel";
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

const STATUS_LABEL: Record<OrderStatus, string> = {
  enquiry_sent: "Enquiry sent",
  awaiting_merchant: "Awaiting merchant",
  confirmed: "Confirmed",
  preparing: "Preparing",
  ready: "Ready",
  completed: "Done",
  cancelled: "Cancelled",
};

const STATUS_STEP: Partial<Record<OrderStatus, number>> = {
  enquiry_sent: 0,
  awaiting_merchant: 0,
  confirmed: 1,
  preparing: 2,
  ready: 3,
  completed: 4,
};

const STEPS = [
  { label: "Enquiry", Icon: MessageCircle },
  { label: "Confirmed", Icon: CircleDot },
  { label: "Preparing", Icon: PackageCheck },
  { label: "Ready", Icon: Truck },
  { label: "Done", Icon: Check },
];

type DisplayOrder = {
  id: string;
  product: string;
  photo: string | null;
  price: number;
  quantity: number;
  variant: string;
  total: number;
  payment: string;
  status: OrderStatus;
  product_link: string;
  enquiry_message: string;
  whatsapp_link: string;
  buyerName: string;
  buyerPhone: string;
  buyerTown: string;
  shopName: string;
  sellerPhone: string;
  rating: number | null;
  time: string;
  history: WsOrder["history"];
  source: "workspace" | "chat";
};

const toDisplay = (order: WsOrder): DisplayOrder => ({
  id: order.id,
  product: order.product_name,
  photo: order.product_image,
  price: order.price,
  quantity: order.quantity,
  variant: order.variant,
  total: order.total,
  payment: order.payment,
  status: order.status,
  product_link: order.product_link,
  enquiry_message: order.enquiry_message,
  whatsapp_link: order.whatsapp_link,
  buyerName: order.buyer_name,
  buyerPhone: order.buyer_phone,
  buyerTown: order.buyer_town,
  shopName: order.shop_name,
  sellerPhone: order.seller_phone,
  rating: order.rating,
  time: when(order.created_at),
  history: order.history ?? [],
  source: "workspace",
});

function normalizeStatus(status: string): OrderStatus {
  if (status === "new") return "enquiry_sent";
  if (status === "delivering") return "ready";
  if (status === "delivered") return "completed";
  if ((STATUS_LABEL as Record<string, string>)[status]) return status as OrderStatus;
  return "enquiry_sent";
}

export function MyOrders() {
  const [role, setRole] = useState<Role>(() =>
    window.location.hash.includes("buyer") ? "buyer" : "seller",
  );
  const [tab, setTab] = useState<string>("enquiries");
  const [wsOrders, setWsOrders] = useState<WsOrder[]>([]);
  const [chatOrders, setChatOrders] = useState<Awaited<ReturnType<typeof loadChatOrders>>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let live = true;
    setLoading(true);
    void Promise.all([loadOrders(role), role === "buyer" ? loadChatOrders() : Promise.resolve([])])
      .then(([nextWs, nextChat]) => {
        if (!live) return;
        setWsOrders(nextWs);
        setChatOrders(nextChat);
        setError("");
      })
      .catch((problem: Error) => live && setError(problem.message))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [role]);

  useEffect(() => {
    setTab(role === "seller" ? "enquiries" : "current");
  }, [role]);

  const orders = useMemo<DisplayOrder[]>(() => {
    const workspace = wsOrders.map(toDisplay);
    const chat = chatOrders.map<DisplayOrder>((order) => ({
      id: order.id,
      product: order.product,
      photo: null,
      price: order.total,
      quantity: 1,
      variant: "",
      total: order.total,
      payment: "Cash",
      status: normalizeStatus(order.status),
      product_link: "",
      enquiry_message: "",
      whatsapp_link: "",
      buyerName: order.customer || "Customer",
      buyerPhone: order.phone,
      buyerTown: order.delivery,
      shopName: "Shop",
      sellerPhone: "",
      rating: null,
      time: when(order.created_at),
      history: [],
      source: "chat",
    }));
    return [...workspace, ...chat];
  }, [chatOrders, wsOrders]);

  const tabs = role === "seller" ? SELLER_TABS : BUYER_TABS;
  const groups = role === "seller" ? SELLER_GROUPS : BUYER_GROUPS;
  const counts = useMemo(() => {
    const next: Record<string, number> = {};
    for (const item of tabs) next[item.id] = 0;
    for (const order of orders) {
      for (const [key, statuses] of Object.entries(groups)) {
        if (statuses.includes(order.status)) next[key] = (next[key] ?? 0) + 1;
      }
    }
    return next;
  }, [groups, orders, tabs]);

  const visible = useMemo(() => {
    const statuses = groups[tab] ?? [];
    return orders.filter((order) => statuses.includes(order.status));
  }, [groups, orders, tab]);

  async function move(order: DisplayOrder, status: OrderStatus, options?: { rating?: number; note?: string }) {
    if (order.source !== "workspace") return;
    try {
      const next = await setOrderStatus(order.id, status, options);
      setWsOrders((current) => current.map((row) => (row.id === next.id ? next : row)));
      setNotice(status === "cancelled" ? "Order cancelled." : "Order updated.");
      window.setTimeout(() => setNotice(""), 1800);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not update the order.");
    }
  }

  return (
    <WorkspaceShell
      navKey="orders"
      title="My Orders"
      subtitle={role === "seller" ? "Your WhatsApp enquiries, step by step." : "Your enquiries and saved products."}
    >
      <div className="ws-body">
        <div className="role-toggle">
          <button type="button" className={role === "seller" ? "active" : ""} onClick={() => setRole("seller")}>
            Seller
          </button>
          <button type="button" className={role === "buyer" ? "active" : ""} onClick={() => setRole("buyer")}>
            Buyer
          </button>
        </div>

        <div className="tab-row">
          {tabs.map((item) => (
            <button key={item.id} type="button" className={`ws-tab ${tab === item.id ? "active" : ""}`} onClick={() => setTab(item.id)}>
              {item.label} <span className="count">{counts[item.id] ?? 0}</span>
            </button>
          ))}
        </div>

        {error && <p className="ws-error">{error}</p>}
        {notice && <p className="ws-ok">{notice}</p>}
        {loading && <p className="ws-loading"><Loader2 className="spin" size={18} /> Loading orders…</p>}

        {!loading && role === "buyer" && tab === "saved" ? (
          <SavedPanel />
        ) : !loading && visible.length === 0 ? (
          <div className="ws-empty">
            <PackageCheck size={28} />
            <h3>No orders here</h3>
            <p>{role === "seller" ? "When a buyer opens WhatsApp for your product, the enquiry shows here." : "Your WhatsApp enquiries will show here."}</p>
          </div>
        ) : (
          <div className="order-list">
            {visible.map((order) => (
              <OrderCard
                key={`${order.source}-${order.id}`}
                order={order}
                role={role}
                onMove={(status, options) => void move(order, status, options)}
              />
            ))}
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}

function OrderCard({
  order,
  role,
  onMove,
}: {
  order: DisplayOrder;
  role: Role;
  onMove: (status: OrderStatus, options?: { rating?: number; note?: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [showRate, setShowRate] = useState(false);
  const [rating, setRating] = useState(order.rating ?? 5);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [rateError, setRateError] = useState("");

  const step = STATUS_STEP[order.status] ?? 0;
  const cancelled = order.status === "cancelled";
  const chatLink = order.whatsapp_link || waLink(role === "seller" ? order.buyerPhone : order.sellerPhone,
    order.enquiry_message || `Hi, I am asking about ${order.product}.`);
  const canRate = role === "buyer" && order.source === "workspace" && order.status === "completed" && !order.rating;

  async function saveReview() {
    setSaving(true);
    setRateError("");
    try {
      await postReview(order.id, rating, comment);
      onMove("completed", { rating, note: comment });
      setShowRate(false);
    } catch (problem) {
      setRateError(problem instanceof Error ? problem.message : "Could not save the review.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <article className="ws-order">
      <div className="ws-order-main">
        <div className="ws-order-photo">
          {order.photo ? <img src={absolute(order.photo)} alt="" loading="lazy" /> : <span aria-hidden="true">🛍️</span>}
        </div>
        <div className="ws-order-info">
          <div className="ws-order-top">
            <h3>{order.product}</h3>
            <span className={`status-pill ${order.status}`}>{STATUS_LABEL[order.status]}</span>
          </div>
          <p className="ws-price">{money(order.total)}</p>
          <p className="ws-meta">
            {order.quantity} × {money(order.price)}{order.variant ? ` · ${order.variant}` : ""} · {order.payment}
          </p>
          <p className="ws-meta">
            {role === "seller"
              ? `${order.buyerName}${order.buyerTown ? ` · ${order.buyerTown}` : ""}`
              : `${order.shopName}${order.sellerPhone ? ` · ${order.sellerPhone}` : ""}`}
          </p>
          <p className="ws-meta">{order.time}</p>
        </div>
      </div>

      {!cancelled && (
        <div className="order-steps" aria-label="Order progress">
          {STEPS.map((item, index) => {
            const Icon = item.Icon;
            const done = index <= step;
            return (
              <div key={item.label} className={`order-step ${done ? "done" : ""} ${index === step ? "now" : ""}`}>
                <span className="step-dot"><Icon size={12} /></span>
                <span>{item.label}</span>
              </div>
            );
          })}
        </div>
      )}

      <p className="ws-mini">
        <MessageCircle size={13} />
        {order.status === "enquiry_sent" || order.status === "awaiting_merchant"
          ? "WhatsApp opened. The shop still needs to confirm it."
          : STATUS_LABEL[order.status]}
      </p>

      {cancelled && order.history.some((item) => item.note) && (
        <p className="ws-note">{order.history.filter((item) => item.note).slice(-1)[0]?.note}</p>
      )}

      <div className="ws-actions wrap">
        {chatLink && (
          <a className="ws-button small" href={chatLink} target="_blank" rel="noreferrer">
            <MessageCircle size={14} /> WhatsApp
          </a>
        )}
        {role === "seller" && order.source === "workspace" && (order.status === "enquiry_sent" || order.status === "awaiting_merchant") && (
          <button className="ws-button ghost small" type="button" onClick={() => onMove("confirmed")}>
            Confirm
          </button>
        )}
        {role === "seller" && order.source === "workspace" && order.status === "confirmed" && (
          <button className="ws-button ghost small" type="button" onClick={() => onMove("preparing")}>
            Preparing
          </button>
        )}
        {role === "seller" && order.source === "workspace" && order.status === "preparing" && (
          <button className="ws-button ghost small" type="button" onClick={() => onMove("ready")}>
            Ready
          </button>
        )}
        {role === "seller" && order.source === "workspace" && order.status === "ready" && (
          <button className="ws-button ghost small" type="button" onClick={() => onMove("completed")}>
            Mark done
          </button>
        )}
        {role === "buyer" && order.source === "workspace" && !["completed", "cancelled"].includes(order.status) && (
          <button className="ws-button ghost small" type="button" onClick={() => onMove("cancelled", { note: "Cancelled by the buyer." })}>
            <X size={14} /> Cancel
          </button>
        )}
        {canRate && (
          <button className="ws-button ghost small" type="button" onClick={() => setShowRate((value) => !value)}>
            <Star size={14} /> Rate shop
          </button>
        )}
        {order.history.length > 0 && (
          <button className="ws-button ghost small" type="button" onClick={() => setOpen((value) => !value)}>
            {open ? "Hide history" : "History"}
          </button>
        )}
      </div>

      {order.rating && (
        <p className="ws-mini">
          <Star size={13} /> You rated this {order.rating} out of 5
        </p>
      )}

      {showRate && (
        <div className="rate-box">
          <div className="rate-row">
            {[1, 2, 3, 4, 5].map((value) => (
              <button
                key={value}
                type="button"
                className={`rate-star ${value <= rating ? "on" : ""}`}
                aria-label={`${value} star${value === 1 ? "" : "s"}`}
                onClick={() => setRating(value)}
              >
                <Star size={18} fill={value <= rating ? "currentColor" : "none"} />
              </button>
            ))}
          </div>
          <label>Comment (optional)
            <textarea value={comment} onChange={(event) => setComment(event.target.value)} rows={2}
              placeholder="How was the product and the service?" />
          </label>
          <button className="ws-button small" type="button" disabled={saving} onClick={() => void saveReview()}>
            {saving ? <Loader2 className="spin" size={14} /> : <Check size={14} />} Send review
          </button>
          {rateError && <p className="ws-error">{rateError}</p>}
        </div>
      )}

      {open && (
        <ol className="order-history">
          {order.history.map((item, index) => (
            <li key={`${item.status}-${index}`}>
              <b>{STATUS_LABEL[item.status]}</b>
              <span>{item.note || (item.actor === "buyer" ? "Buyer update" : "Shop update")}</span>
              <small>{when(item.at)}</small>
            </li>
          ))}
        </ol>
      )}
    </article>
  );
}
