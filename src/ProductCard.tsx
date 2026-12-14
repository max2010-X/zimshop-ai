import { useState } from "react";
import { Bookmark, Check, Copy, ExternalLink, Loader2, MessageCircle } from "lucide-react";
import { saveProduct } from "./workspace/api";
import type { Product } from "./chat";

type Props = { product: Product; onOpen?: (product: Product) => void };

export function ProductCard({ product, onOpen }: Props) {
  const [copied, setCopied] = useState(false);
  const [broken, setBroken] = useState(false);
  const [saved, setSaved] = useState<"idle" | "busy" | "done">("idle");
  // Only a shop product has a real id that the server can save.
  const canSave = Boolean(product.id) && /\/product\//.test(product.buy_url || "");

  async function save() {
    if (saved === "busy" || saved === "done") return;
    setSaved("busy");
    try {
      await saveProduct(product.id);
      setSaved("done");
    } catch {
      setSaved("idle");
    }
  }

  async function copyLink() {
    const link = product.buy_url || window.location.origin;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch { /* clipboard can be blocked */ }
  }

  return (
    <article className="product-card">
      <div className="product-media">
        {product.image_url && !broken ? (
          <img src={product.image_url} alt={product.name} loading="lazy" onError={() => setBroken(true)} />
        ) : (
          <span aria-hidden="true">🛍️</span>
        )}
      </div>

      <div className="product-info">
        <h3>{product.name}</h3>
        <p className="product-price">{product.price}</p>
        <p className="product-meta">
          {[product.town, product.seller].filter(Boolean).join(" · ")}
        </p>
        {product.stock && <span className="product-stock">{product.stock}</span>}

        <div className="product-actions">
          {product.chat_url && (
            <a className="product-buy" href={product.chat_url} target="_blank" rel="noopener noreferrer"
              onClick={() => onOpen?.(product)}>
              <MessageCircle size={13} /> Order on WhatsApp
            </a>
          )}
          {product.buy_url && (
            <a className="product-chat" href={product.buy_url} target="_blank" rel="noopener noreferrer"
              onClick={() => onOpen?.(product)}>
              View product <ExternalLink size={13} />
            </a>
          )}
          {canSave && (
            <button type="button" className="product-copy" onClick={() => void save()}
              disabled={saved === "busy"}>
              {saved === "busy" ? <Loader2 size={13} className="spin" /> : saved === "done" ? <Check size={13} /> : <Bookmark size={13} />}
              <span>{saved === "done" ? "Saved" : "Save"}</span>
            </button>
          )}
          <button type="button" className="product-copy" onClick={() => void copyLink()}>
            {copied ? <Check size={13} /> : <Copy size={13} />}
            <span>{copied ? "Copied" : "Copy link"}</span>
          </button>
        </div>
      </div>
    </article>
  );
}
