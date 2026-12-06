import { useEffect, useState } from "react";
import { apiBase } from "./api";
import { getProductFromLink } from "./lib/deepLink.js";

type ProductInfo = {
  id: string; name: string; description: string; price: string | number; currency: string;
  image_url: string | null; in_stock: boolean; seller_id: string; seller_name: string;
  seller_phone: string; share_link?: string; greeting: string;
};

export default function ProductLinkPage({ productId }: { productId: string }) {
  const [product, setProduct] = useState<ProductInfo | null>(null);
  const [error, setError] = useState("");
  const [orderOpen, setOrderOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const link = getProductFromLink();

  useEffect(() => {
    let alive = true;
    const params = new URLSearchParams();
    if (link.sellerId) params.set("ref", link.sellerId);
    params.set("from", link.fromSource);
    void fetch(`${apiBase}/api/products/${encodeURIComponent(productId)}?${params}`, { credentials: "include" })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.detail || "This product link is unavailable.");
        return body as ProductInfo;
      }).then((data) => { if (alive) { setProduct(data); document.title = data.name; } })
      .catch((reason: unknown) => { if (alive) setError(reason instanceof Error ? reason.message : "Could not load this product."); });
    return () => { alive = false; };
  }, [productId]);

  async function copyLink() {
    if (!product?.share_link) return;
    await navigator.clipboard.writeText(product.share_link);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }
  function askSeller() {
    if (!product) return;
    const message = `Hi ${product.seller_name}, I'm interested in ${product.name} listed at ${product.currency} ${product.price}. Ref: ${link.sellerId || product.seller_id}`;
    window.location.href = `https://wa.me/${product.seller_phone.replace(/\D/g, "")}?text=${encodeURIComponent(message)}`;
  }
  if (error) return <main className="deep-link-page"><p role="alert">{error}</p></main>;
  if (!product) return <main className="deep-link-page"><p>Loading product…</p></main>;
  return <main className="deep-link-page">
    <header><span>ZimShop AI · Alba Express</span><h1>{product.name}</h1><p>{product.seller_name}</p></header>
    <article className="deep-link-card">
      {product.image_url && <img src={product.image_url.startsWith("/") ? `${apiBase}${product.image_url}` : product.image_url} alt={product.name} />}
      <div><h2>{product.name}</h2><strong>{product.currency} {Number(product.price).toFixed(2)}</strong><p>{product.description || "Ask the seller for product details."}</p><small>{product.in_stock ? "Seller reports in stock" : "Please confirm availability"} · Sold by {product.seller_name}</small></div>
    </article>
    <section className="deep-link-chat" aria-live="polite"><div className="deep-link-greeting">{product.greeting}</div>
      <div className="deep-link-actions"><button type="button" className="primary" disabled={!product.in_stock} onClick={() => setOrderOpen(true)}>Order Now</button><button type="button" onClick={() => setOrderOpen(true)}>Yes, order now</button><button type="button" onClick={() => document.querySelector(".deep-link-card")?.scrollIntoView({ behavior: "smooth" })}>See details</button><button type="button" onClick={askSeller}>Ask seller</button></div>
      {orderOpen && <div className="deep-link-order"><p>To continue your order with {product.seller_name}, contact the seller on WhatsApp. The seller will confirm availability, final price and delivery.</p><button type="button" className="primary" onClick={askSeller}>Continue to seller</button><button type="button" onClick={() => setOrderOpen(false)}>Cancel</button></div>}
      <button type="button" className="deep-link-copy" onClick={() => void copyLink()}>{copied ? "Link copied" : "Copy product link"}</button>
    </section>
  </main>;
}
