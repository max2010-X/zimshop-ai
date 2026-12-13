import { useState } from "react";
import { Check, Copy, ExternalLink, MessageCircle } from "lucide-react";
import type { Product } from "./chat";

type Props = { product: Product; onOpen?: (product: Product) => void };

export function ProductCard({ product, onOpen }: Props) {
  const [copied, setCopied] = useState(false);
  const [broken, setBroken] = useState(false);

  async function copyLink() {
    const link = product.buy_url || `${window.location.origin}/alba-express/`;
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
          {product.buy_url && (
            <a className="product-buy" href={product.buy_url} target="_blank" rel="noopener noreferrer"
              onClick={() => onOpen?.(product)}>
              Buy on Alba Express <ExternalLink size={13} />
            </a>
          )}
          {product.chat_url && (
            <a className="product-chat" href={product.chat_url} target="_blank" rel="noopener noreferrer"
              onClick={() => onOpen?.(product)}>
              <MessageCircle size={13} /> Chat with Seller
            </a>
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
