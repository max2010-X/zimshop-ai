import { useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, Sparkles, Store as StoreIcon, X } from "lucide-react";
import { absolute, createOrder, money } from "../workspace/api";
import { askQuestion } from "../home/ask";
import type { Picked } from "./Store";
import "./store.css";

/** One product: a real shop opens WhatsApp; a demo item points to the AI. */
export function OrderSheet({ picked, onClose, onNotice }: { picked: Picked; onClose: () => void; onNotice: (text: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [buyerName, setBuyerName] = useState("");
  const [buyerPhone, setBuyerPhone] = useState("");

  const shop = picked.kind === "real" ? picked.item.shop_name : picked.item.shop;
  const name = picked.item.name;
  const price = money(picked.item.price);
  const ask = picked.kind === "real"
    ? `${name} from ${shop} at ${price}`
    : picked.item.ask;

  async function placeOrder() {
    if (picked.kind !== "real" || busy) return;
    setBusy(true);
    setError("");
    try {
      if (picked.kind !== "real") return;
      const order = await createOrder({ product_id: picked.item.id, quantity: 1, buyer_name: buyerName.trim(), buyer_phone: buyerPhone.trim() });
      if (order.whatsapp_link) window.open(order.whatsapp_link, "_blank", "noopener");
      onNotice("Order sent to " + shop + " on WhatsApp");
      onClose();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not place the order.");
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <div className="sheet-scrim" role="dialog" aria-modal="true" aria-label={name}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="sheet auth-sheet store-sheet">
        <header className="sheet-head">
          <h2>{name}</h2>
          <button className="icon-button" type="button" aria-label="Close" onClick={onClose}><X size={18} /></button>
        </header>
        <div className="sheet-body ws">
          <div className="store-art big"
            style={picked.kind === "demo" ? { backgroundImage: `linear-gradient(150deg, ${picked.item.from}, ${picked.item.to})` } : undefined}>
            {picked.kind === "real" && picked.item.photo
              ? <img src={absolute(picked.item.photo)} alt="" />
              : <span className="store-emoji" aria-hidden="true">{picked.kind === "demo" ? picked.item.emoji : "🛍️"}</span>}
          </div>
          <p className="store-sheet-price">{price} <small>from {shop}</small></p>
          <p className="ws-meta">
            {picked.kind === "real"
              ? `${picked.item.town || "Zimbabwe"} · ${picked.item.stock} left${picked.item.verified ? " · Verified shop" : ""}`
              : `${picked.item.town} · Demo product · ${picked.item.rating} stars`}
          </p>
          {picked.kind === "real" && picked.item.shop_id && (
            <a className="ws-button ghost small" href={`#/business/${picked.item.shop_id}?product=${picked.item.id}`}
              onClick={onClose}>
              <StoreIcon size={14} /> View business
            </a>
          )}

          {picked.kind === "real" ? (
            <>
              <label>Your name
                <input value={buyerName} onChange={(event) => setBuyerName(event.target.value)} placeholder="Tarisai Moyo" />
              </label>
              <label>Your phone (optional)
                <input value={buyerPhone} onChange={(event) => setBuyerPhone(event.target.value)} placeholder="0771 234 567" inputMode="tel" />
              </label>
              <button className="store-wa" type="button" disabled={busy} onClick={() => void placeOrder()}>
                {busy ? <Loader2 className="spin" size={16} /> : (
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M12 2a10 10 0 0 0-8.6 15L2 22l5.2-1.4A10 10 0 1 0 12 2Zm0 18a8 8 0 0 1-4.1-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8 8 0 1 1 12 20Z" />
                  </svg>
                )}
                Place order on WhatsApp
              </button>
              <p className="ws-muted">The shop answers in WhatsApp. You agree the price there. No payment goes through ZimShop.</p>
            </>
          ) : (
            <>
              <p className="ws-ok">This is a demo product. No real shop takes this order.</p>
              <a className="store-wa lime" href="#/chat"
                onClick={(event) => { event.preventDefault(); onClose(); askQuestion(ask); }}>
                <Sparkles size={16} /> Ask ZimShop AI for a real one
              </a>
              <a className="ws-button ghost" href="#/store" onClick={(event) => { event.preventDefault(); onClose(); }}>
                Browse the shops
              </a>
              <p className="ws-muted">A business account lists real products in My Shop. Those orders open WhatsApp.</p>
            </>
          )}
          {error && <p className="ws-error">{error}</p>}
        </div>
      </div>
    </div>,
    document.body,
  );
}
