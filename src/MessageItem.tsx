import { useState } from "react";
import { Check, Copy, Fingerprint } from "lucide-react";
import type { Message, Product } from "./chat";
import { ProductCard } from "./ProductCard";
import { renderMarkdown } from "./markdown";

type Props = { message: Message; onProductOpen?: (product: Product) => void };

export function MessageItem({ message, onProductOpen }: Props) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch { /* clipboard can be blocked */ }
  }

  if (message.role === "user") {
    return (
      <article className="message user">
        <div className="message-body">
          <p className="user-text">{message.content}</p>
        </div>
      </article>
    );
  }

  const products = message.products ?? [];
  const showTyping = !message.content && products.length === 0;

  return (
    <article className={`message assistant ${message.error ? "has-error" : ""}`}>
      <span className={`brand-mark message-avatar ${showTyping ? "thinking" : ""}`} aria-hidden="true">
        <Fingerprint size={18} strokeWidth={2.5} />
      </span>
      <div className="message-body">
        {showTyping ? (
          <div className="typing" role="status" aria-label="ZimShop AI is thinking">
            <span className="typing-label">Thinking</span>
            <span className="typing-dots"><i /><i /><i /></span>
          </div>
        ) : (
          <>
            {message.content && (
              <div className="markdown" dangerouslySetInnerHTML={{ __html: renderMarkdown(message.content) }} />
            )}

            {products.length > 0 && (
              <div className="product-grid">
                {products.map((product, index) => (
                  <ProductCard
                    key={`${product.id || "draft"}-${index}`}
                    product={product}
                    onOpen={onProductOpen}
                  />
                ))}
              </div>
            )}

            {message.content && (
              <div className="message-tools">
                <button type="button" onClick={() => void copy()} aria-label="Copy answer">
                  {copied ? <Check size={15} /> : <Copy size={15} />}
                  <span>{copied ? "Copied" : "Copy"}</span>
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </article>
  );
}
