import { Check, CircleDot, MessageCircle, PackageCheck, Truck, X } from "lucide-react";
import { absolute, money, waLink, when, type OrderStatus, type WsOrder } from "./api";
import { LABELS, ReviewBox, STEPS, type Role } from "./MyOrdersParts";

export function OrderCard({ order, role, onChange, onSaved, onError }: {
  order: WsOrder;
  role: Role;
  onChange: (status: OrderStatus, note?: string) => void;
  onSaved: (rating: number) => void;
  onError: (message: string) => void;
}) {
  const stepIndex = STEPS.findIndex((step) => step.id === order.status);
  const sellerWhatsApp = order.whatsapp_link
    || (order.seller_phone ? waLink(order.seller_phone, order.enquiry_message || `Hi, about my order ${order.product_name}`) : "")
    || (order.buyer_phone ? waLink(order.buyer_phone, `Hi ${order.buyer_name || ""}, about your order ${order.product_name}`) : "");
  return (
  <article className="order-card">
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
        onSaved={onSaved}
        onError={onError}
      />
    )}

    <div className="ws-actions wrap">
      {role === "seller" ? (
        <>
          {order.status === "enquiry_sent" && (
            <button type="button" className="ws-button small"
              onClick={() => void onChange("awaiting_merchant", "Seller has seen the enquiry.")}>
              <Check size={13} /> Seen
            </button>
          )}
          {(order.status === "enquiry_sent" || order.status === "awaiting_merchant") && (
            <button type="button" className="ws-button small"
              onClick={() => void onChange("confirmed", "Seller confirmed the order in WhatsApp.")}>
              <Check size={13} /> Confirm
            </button>
          )}
          {order.status === "confirmed" && (
            <button type="button" className="ws-button small"
              onClick={() => void onChange("preparing", "Seller started preparing the order.")}>
              <PackageCheck size={13} /> Start
            </button>
          )}
          {order.status === "preparing" && (
            <button type="button" className="ws-button small"
              onClick={() => void onChange("ready", "Ready for collection or dispatch.")}>
              <Truck size={13} /> Ready
            </button>
          )}
          {order.status === "ready" && (
            <button type="button" className="ws-button small"
              onClick={() => void onChange("completed", "Order completed.")}>
              <Check size={13} /> Complete
            </button>
          )}
          {["enquiry_sent", "awaiting_merchant", "confirmed", "preparing", "ready"].includes(order.status) && (
            <button type="button" className="ws-button ghost small danger"
              onClick={() => void onChange("cancelled", "Seller cancelled the order.")}>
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
              onClick={() => void onChange("awaiting_merchant", "Buyer sent the WhatsApp message.")}>
              <MessageCircle size={13} /> I messaged the seller
            </button>
          )}
          {order.status === "ready" && (
            <button type="button" className="ws-button small"
              onClick={() => void onChange("completed", "Buyer received the order.")}>
              <Check size={13} /> Item received
            </button>
          )}
          {["enquiry_sent", "awaiting_merchant"].includes(order.status) && !order.id.startsWith("chat-") && (
            <button type="button" className="ws-button ghost small danger"
              onClick={() => void onChange("cancelled", "Buyer cancelled the enquiry.")}>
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
}
