import { apiBase } from "../api";

export function compactProductId(id) {
  const hex = String(id).replace(/-/g, "");
  if (!/^[\da-f]{32}$/i.test(hex)) return encodeURIComponent(id);
  const bytes = new Uint8Array(hex.match(/../g).map((part) => parseInt(part, 16)));
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function makeProductLink(product, _seller, from = "tiktok") {
  const url = new URL("/alba-express/", "https://www.zimshopai.co.zw");
  url.searchParams.set("p", compactProductId(product.id));
  url.searchParams.set("from", from);
  return url.toString();
}

export function getProductFromLink(location = window.location) {
  const params = new URLSearchParams(location.search);
  const pathMatch = location.pathname.match(/^\/product\/([^/]+)\/?$/);
  return {
    productId: params.get("p") || params.get("product") || (pathMatch ? decodeURIComponent(pathMatch[1]) : null),
    sellerId: params.get("ref"),
    fromSource: params.get("from") || "direct",
  };
}

export async function fetchDeepLinkProduct(productId, sellerId, fromSource) {
  const params = new URLSearchParams();
  if (sellerId) params.set("ref", sellerId);
  if (fromSource) params.set("from", fromSource);
  const response = await fetch(`${apiBase}/api/products/${encodeURIComponent(productId)}?${params}`, { credentials: "include" });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = body && typeof body === "object" && "detail" in body
      ? String(body.detail)
      : "This product link is unavailable.";
    throw new Error(detail);
  }
  return body;
}
