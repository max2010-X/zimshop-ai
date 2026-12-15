import { useState } from "react";
import {
  Check, Loader2, Star,
} from "lucide-react";
import { loadOrders as loadChatOrders } from "../chat";
import { postReview, type OrderStatus, type WsOrder } from "./api";

export type Role = "seller" | "buyer";
export type Tab = { id: string; label: string };

export const SELLER_TABS: Tab[] = [
  { id: "enquiries", label: "Enquiries" },
  { id: "active", label: "Active" },
  { id: "completed", label: "Done" },
  { id: "cancelled", label: "Cancelled" },
];

export const BUYER_TABS: Tab[] = [
  { id: "current", label: "Current" },
  { id: "completed", label: "Done" },
  { id: "cancelled", label: "Cancelled" },
  { id: "saved", label: "Saved" },
];

export const SELLER_GROUPS: Record<string, OrderStatus[]> = {
  enquiries: ["enquiry_sent", "awaiting_merchant"],
  active: ["confirmed", "preparing", "ready"],
  completed: ["completed"],
  cancelled: ["cancelled"],
};

export const BUYER_GROUPS: Record<string, OrderStatus[]> = {
  current: ["enquiry_sent", "awaiting_merchant", "confirmed", "preparing", "ready"],
  completed: ["completed"],
  cancelled: ["cancelled"],
};

export const STEPS: { id: OrderStatus; label: string }[] = [
  { id: "enquiry_sent", label: "Sent" },
  { id: "confirmed", label: "Confirmed" },
  { id: "preparing", label: "Making" },
  { id: "ready", label: "Ready" },
  { id: "completed", label: "Done" },
];

export const LABELS: Record<OrderStatus, string> = {
  enquiry_sent: "Enquiry sent",
  awaiting_merchant: "Waiting for seller",
  confirmed: "Confirmed",
  preparing: "Preparing",
  ready: "Ready",
  completed: "Completed",
  cancelled: "Cancelled",
};

export function ReviewBox({ order, onSaved, onError }: {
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

export function fromChatOrders(): WsOrder[] {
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
