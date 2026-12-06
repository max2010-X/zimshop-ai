import { useEffect, useState } from "react";
import { makeProductLink } from "./lib/deepLink";

type SellerProductRow = { id: string; business_id?: string; name: string; share_link?: string };
type SellerAccount = { id: string };

/** Adds product-scoped sharing actions using the seller dashboard's existing styles. */
export function SellerShareEnhancer() {
  const [createdLink, setCreatedLink] = useState("");
  const [createdName, setCreatedName] = useState("");
  const [sellerId, setSellerId] = useState("");
  const [products, setProducts] = useState<SellerProductRow[]>([]);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const originalFetch = window.fetch;
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await originalFetch(input, init);
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method?.toUpperCase() || "GET";
      if (url.includes("/api/v1/marketplace/seller/account") && method === "GET" && response.ok) {
        void response.clone().json().then((account: SellerAccount) => account?.id && setSellerId(account.id)).catch(() => undefined);
      }
      if (url.includes("/api/v1/marketplace/seller/products") && !/\/products\/[^/?]+/.test(url) && method === "GET" && response.ok) {
        void response.clone().json().then((rows: SellerProductRow[]) => Array.isArray(rows) && setProducts(rows)).catch(() => undefined);
      }
      if (url.includes("/api/v1/marketplace/seller/products") && method === "POST" && response.ok) {
        void response.clone().json().then((created: SellerProductRow) => {
          if (!created?.id) return;
          setCreatedName(created.name || "Product");
          setCreatedLink(created.share_link || makeProductLink(created, { id: created.business_id || sellerId }));
        }).catch(() => undefined);
      }
      return response;
    };
    return () => { window.fetch = originalFetch; };
  }, [sellerId]);

  useEffect(() => {
    if (!sellerId || !products.length) return;
    const observer = new MutationObserver(() => {
      const rows = [...document.querySelectorAll<HTMLElement>(".seller-listing-row")];
      rows.forEach((row) => {
        if (row.querySelector("[data-share-product]")) return;
        const name = row.querySelector(".seller-listing-copy strong")?.textContent?.trim();
        const product = products.find((item) => item.name === name);
        if (!product) return;
        const link = product.share_link || makeProductLink(product, { id: sellerId });
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.shareProduct = "true";
        button.className = "button button-secondary";
        button.textContent = "Copy Share Link";
        button.setAttribute("aria-label", `Copy share link for ${product.name}`);
        button.addEventListener("click", () => {
          void navigator.clipboard.writeText(link).then(() => {
            button.textContent = "Copied";
            window.setTimeout(() => { button.textContent = "Copy Share Link"; }, 1400);
          }).catch(() => setNotice("Clipboard access is unavailable on this device."));
        });
        row.append(button);
      });
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [products, sellerId]);

  async function copyCreatedLink() {
    try { await navigator.clipboard.writeText(createdLink); setNotice("Product link copied."); }
    catch { setNotice("Clipboard access is unavailable on this device."); }
  }

  const shareText = `Check out ${createdName} on Alba Express: ${createdLink}`;
  return <>
    {createdLink && <aside className="marketplace-notice" role="status" style={{ display: "grid", gap: 10, margin: "0 0 16px", padding: 16 }}>
      <div><strong style={{ display: "block", fontSize: 15 }}>Your product is live!</strong><span>Share this link:</span></div>
      <div style={{ display: "flex", gap: 8, minWidth: 0 }}>
        <input className="text-input" readOnly value={createdLink} aria-label={`Share link for ${createdName}`} style={{ flex: 1, minWidth: 0 }} />
        <button type="button" className="button button-secondary" onClick={() => void copyCreatedLink()}>Copy Link</button>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <a className="button button-secondary" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer">Share on WhatsApp</a>
        <button type="button" className="button button-secondary" onClick={() => {
          if (navigator.share) void navigator.share({ title: createdName, text: shareText, url: createdLink }).catch(() => undefined);
          else { void navigator.clipboard.writeText(shareText); window.open("https://www.tiktok.com/", "_blank", "noopener,noreferrer"); }
        }}>Share on TikTok</button>
        <button type="button" className="button button-quiet" onClick={() => setCreatedLink("")}>Dismiss</button>
      </div>
    </aside>}
    {notice && <div role="status" className="marketplace-notice">{notice}</div>}
  </>;
}
