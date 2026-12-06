import { apiBase } from "../api";

export type ProductLinkSource = "tiktok" | "facebook" | "status" | "whatsapp";
export type ShareProduct = { id: string };
export type ShareSeller = { id: string };

export function compactProductId(id: string): string {
  const hex = id.replace(/-/g, "");
  if (!/^[\da-f]{32}$/i.test(hex)) return id;
  const pairs = hex.match(/../g);
  if (!pairs) return id;
  const binary = pairs.map((part) => String.fromCharCode(parseInt(part, 16))).join("");
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function makeProductLink(product: ShareProduct, _seller: ShareSeller, from: string = "tiktok"): string {
  const url = new URL("/alba-express/", "https://www.zimshopai.co.zw");
  url.searchParams.set("p", compactProductId(product.id));
  url.searchParams.set("from", from);
  return url.toString();
}

export function getProductFromLink(location: Location = window.location) {
  const params = new URLSearchParams(location.search);
  const pathMatch = location.pathname.match(/^\/product\/([^/]+)\/?$/);
  return {
    productId: params.get("p") || params.get("product") || (pathMatch?.[1] ? decodeURIComponent(pathMatch[1]) : null),
    sellerId: params.get("ref"),
    fromSource: params.get("from") || "direct",
  };
}

export async function fetchDeepLinkProduct(productId: string, sellerId: string | null, fromSource: string) {
  const params = new URLSearchParams();
  if (sellerId) params.set("ref", sellerId);
  if (fromSource) params.set("from", fromSource);
  const response = await fetch(`${apiBase}/api/products/${encodeURIComponent(productId)}?${params}`, { credentials: "include" });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = body && typeof body === "object" && "detail" in body ? String(body.detail) : "This product link is unavailable.";
    throw new Error(detail);
  }
  return body;
}
