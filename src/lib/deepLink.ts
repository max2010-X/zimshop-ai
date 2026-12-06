import { apiBase } from "../api";

export type ProductLinkSource = "tiktok" | "facebook" | "status" | "whatsapp";
export type ShareProduct = { id: string };
export type ShareSeller = { id: string };

export function makeProductLink(product: ShareProduct, seller: ShareSeller, from: string = "tiktok"): string {
  const url = new URL(`/product/${encodeURIComponent(product.id)}`, "https://www.zimshopai.co.zw");
  url.searchParams.set("ref", seller.id);
  url.searchParams.set("from", from);
  return url.toString();
}

export function getProductFromLink(location: Location = window.location) {
  const params = new URLSearchParams(location.search);
  const pathMatch = location.pathname.match(/^\/product\/([^/]+)\/?$/);
  return {
    productId: params.get("product") || (pathMatch ? decodeURIComponent(pathMatch[1]) : null),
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
