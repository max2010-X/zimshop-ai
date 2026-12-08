/* Shared product links: /alba-express/?p=<id>&from=<source>&ref=<seller>
   The product is handed to the Alba Express page so it can open the full product card
   (with Add to cart). Pages without that listener keep the standalone panel below. */
(() => {
  "use strict";
  const params = new URLSearchParams(window.location.search);
  const productId = params.get("p") || params.get("product");
  if (!productId) return;

  const apiBase = location.hostname === "localhost" || location.hostname === "127.0.0.1"
    ? ""
    : "https://zimshop-ai.onrender.com";
  const source = params.get("from") || "direct";
  const ref = params.get("ref");
  const query = new URLSearchParams({ from: source });
  if (ref) query.set("ref", ref);

  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
  }[character]));

  const style = document.createElement("style");
  style.textContent = `
    .share-product-overlay{position:fixed;inset:0;z-index:10000;display:grid;place-items:center;padding:18px;background:#102016b8;overflow:auto}
    .share-product-panel{width:min(720px,100%);max-height:calc(100vh - 36px);overflow:auto;background:#fff;border:1px solid #e2e8df;border-radius:16px;box-shadow:0 18px 50px #17231b33;color:#17231b;font:14px 'DM Sans',sans-serif}
    .share-product-head{display:flex;justify-content:space-between;align-items:center;padding:18px 20px;border-bottom:1px solid #e2e8df}
    .share-product-head strong{font:800 17px 'Manrope',sans-serif}.share-product-close{border:0;background:transparent;font-size:26px;cursor:pointer;color:#758078}
    .share-product-body{display:grid;grid-template-columns:minmax(150px,.8fr) minmax(0,1.2fr);gap:20px;padding:20px}
    .share-product-image{width:100%;aspect-ratio:1/1;object-fit:cover;border-radius:12px;background:#f2f4f0}
    .share-product-body h1{margin:0 0 8px;font:800 24px/1.15 'Manrope',sans-serif;letter-spacing:-.04em}
    .share-product-price{font-size:20px;font-weight:800;color:#23613d}.share-product-seller,.share-product-note{color:#758078;font-size:12px;line-height:1.55}
    .share-product-chat{margin:0 20px 16px;padding:14px;border:1px solid #e2e8df;border-radius:10px;background:#f7f8f3;line-height:1.6}
    .share-product-actions{display:flex;flex-wrap:wrap;gap:8px;padding:0 20px 20px}
    .share-product-actions a,.share-product-actions button{display:inline-flex;align-items:center;justify-content:center;min-height:40px;padding:0 14px;border:1px solid #dce4d9;border-radius:8px;background:#fff;color:#17231b;text-decoration:none;font:700 12px 'DM Sans',sans-serif;cursor:pointer}
    .share-product-actions .primary{border-color:#286642;background:#286642;color:#fff}
    @media(max-width:560px){.share-product-body{grid-template-columns:1fr;padding:14px}.share-product-image{max-height:230px}.share-product-head{padding:14px}.share-product-chat{margin-inline:14px}.share-product-actions{padding-inline:14px}.share-product-actions>*{flex:1 1 42%}}
  `;
  document.head.append(style);

  const overlay = document.createElement("div");
  overlay.className = "share-product-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "Shared product");
  overlay.innerHTML = `<section class="share-product-panel"><header class="share-product-head"><strong>Alba Express · Shared product</strong><button class="share-product-close" type="button" aria-label="Close">×</button></header><div class="share-product-body">Loading product…</div></section>`;
  document.body.append(overlay);

  const cleanUrl = () => {
    params.delete("p"); params.delete("product"); params.delete("ref"); params.delete("from");
    history.replaceState(null, "", `${location.pathname}${params.size ? `?${params}` : ""}${location.hash}`);
  };
  const close = () => {
    overlay.remove(); style.remove(); cleanUrl();
  };
  const wireClose = () => {
    const button = overlay.querySelector(".share-product-close");
    if (button) button.addEventListener("click", close);
  };
  wireClose();
  overlay.addEventListener("click", (event) => { if (event.target === overlay) close(); });
  document.addEventListener("keydown", function onEscape(event) {
    if (event.key === "Escape" && overlay.isConnected) { close(); document.removeEventListener("keydown", onEscape); }
  });

  fetch(`${apiBase}/api/products/${encodeURIComponent(productId)}?${query}`, { credentials: "include" })
    .then(async (response) => {
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.detail || "This shared product is no longer available.");
      return body;
    })
    .then((product) => {
      // The marketplace page opens the full product card (with Add to cart) when it can.
      const handled = !window.dispatchEvent(new CustomEvent("alba:shared-product", {
        detail: product, cancelable: true, bubbles: true,
      }));
      if (handled) { close(); return; }
      showStandalone(product);
    })
    .catch((error) => {
      const body = overlay.querySelector(".share-product-body");
      body.innerHTML = `<div style="grid-column:1/-1;padding:20px;color:#a33f33" role="alert">${escapeHtml(error.message)}<p><a href="/alba-express/">Browse Alba Express</a></p></div>`;
      wireClose();
    });

  function showStandalone(product) {
    const phone = String(product.seller_phone || "").replace(/\D/g, "");
    const message = `Hi ${product.seller_name}, I came from ${source} for ${product.name} (${product.currency} ${product.price}). I would like to order. Ref: ${ref || product.seller_id}`;
    const wa = phone ? `https://wa.me/${phone}?text=${encodeURIComponent(message)}` : "";
    const image = product.image_url ? (product.image_url.startsWith("/") ? `${apiBase}${product.image_url}` : product.image_url) : "";
    overlay.querySelector(".share-product-panel").innerHTML = `
      <header class="share-product-head"><strong>Alba Express · Product</strong><button class="share-product-close" type="button" aria-label="Close">×</button></header>
      <article class="share-product-body">${image ? `<img class="share-product-image" src="${escapeHtml(image)}" alt="${escapeHtml(product.name)}">` : `<div class="share-product-image"></div>`}
        <div><h1>${escapeHtml(product.name)}</h1><div class="share-product-price">${escapeHtml(product.currency)} ${Number(product.price).toFixed(2)}</div><p class="share-product-seller">Sold by ${escapeHtml(product.seller_name)}</p><p>${escapeHtml(product.description || "Ask the seller for product details.")}</p><small class="share-product-note">${product.in_stock ? "Seller reports in stock" : "Please confirm availability"}. Product details are provided by the seller.</small></div>
      </article>
      <div class="share-product-chat">${escapeHtml(product.greeting || "")}</div>
      <div class="share-product-actions"><a class="primary" ${!product.in_stock || !wa ? "aria-disabled=\"true\"" : `href="${escapeHtml(wa)}" target="_blank" rel="noopener noreferrer"`}>Order Now</a><a ${wa ? `href="${escapeHtml(wa)}" target="_blank" rel="noopener noreferrer"` : "aria-disabled=\"true\""}>Ask seller</a><a href="/alba-express/">Browse Alba Express</a><button type="button" class="share-product-copy">Copy product link</button></div>`;
    wireClose();
    overlay.querySelector(".share-product-copy").addEventListener("click", async (event) => {
      const shortUrl = `${location.origin}${location.pathname}?p=${encodeURIComponent(productId)}&from=${encodeURIComponent(source)}`;
      try { await navigator.clipboard.writeText(shortUrl); event.currentTarget.textContent = "Copied"; }
      catch { window.prompt("Copy product link", shortUrl); }
    });
  }
})();
