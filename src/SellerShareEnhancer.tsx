import { useEffect, useState } from "react";
import { makeProductLink } from "./lib/deepLink";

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
    return () => { window.fetch = originalFetch; };
  }, []);
  if (!successLink) return null;
  const share = `Your product is live! Share this link: ${successLink}`;
  return <aside className="share-success" role="status"><h2>Your product is live!</h2><p>Share this link:</p><input readOnly value={successLink} aria-label="Product share link" />
    <button type="button" onClick={() => void navigator.clipboard.writeText(successLink).then(() => setCopyMessage("Copied!"))}>{copyMessage || "Copy Link"}</button>
    <a href={`https://wa.me/?text=${encodeURIComponent(share)}`} target="_blank" rel="noreferrer">Share on WhatsApp</a>
    <a href={`https://www.tiktok.com/`} target="_blank" rel="noreferrer">Share on TikTok</a>
  </aside>;
}
