import { useEffect, useState } from "react";
import { makeProductLink } from "./lib/deepLink.js";

/** Adds sharing controls to the existing seller screen without changing its product/order handlers. */
export function SellerShareEnhancer() {
  const [successLink, setSuccessLink] = useState("");
  const [copyMessage, setCopyMessage] = useState("");
  useEffect(() => {
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await originalFetch(input, init);
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes("/api/v1/marketplace/seller/products") && init?.method?.toUpperCase() === "POST" && response.ok) {
        void response.clone().json().then((created: { id?: string; business_id?: string }) => {
          if (created.id && created.business_id) setSuccessLink(makeProductLink({ id: created.id }, { id: created.business_id }));
        }).catch(() => undefined);
      }
      return response;
    };
    const observer = new MutationObserver(() => {
      document.querySelectorAll<HTMLElement>(".seller-listing-row").forEach((row) => {
        if (row.querySelector("[data-share-product]")) return;
        const title = row.querySelector(".seller-listing-copy strong")?.textContent?.trim();
        const edit = row.querySelector<HTMLButtonElement>('button[aria-label^="Edit "]');
        const productId = row.getAttribute("data-product-id") || edit?.getAttribute("data-product-id");
        if (!productId) return;
        const button = document.createElement("button");
        button.type = "button"; button.dataset.shareProduct = "true"; button.className = "button button-secondary";
        button.textContent = "Copy Share Link"; button.title = title ? `Copy share link for ${title}` : "Copy product share link";
        button.addEventListener("click", () => void navigator.clipboard.writeText(makeProductLink({ id: productId }, { id: "" })).then(() => { button.textContent = "Copied"; setTimeout(() => { button.textContent = "Copy Share Link"; }, 1400); }));
        row.append(button);
      });
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => { observer.disconnect(); window.fetch = originalFetch; };
  }, []);
  if (!successLink) return null;
  const share = `Your product is live! Share this link: ${successLink}`;
  return <aside className="share-success" role="status"><h2>Your product is live!</h2><p>Share this link:</p><input readOnly value={successLink} aria-label="Product share link" />
    <button type="button" onClick={() => void navigator.clipboard.writeText(successLink).then(() => setCopyMessage("Copied!"))}>{copyMessage || "Copy Link"}</button>
    <a href={`https://wa.me/?text=${encodeURIComponent(share)}`} target="_blank" rel="noreferrer">Share on WhatsApp</a>
    <a href={`https://www.tiktok.com/`} target="_blank" rel="noreferrer">Share on TikTok</a>
  </aside>;
}
