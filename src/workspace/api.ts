import { apiBase } from "../api";

export type Shop = {
  shop_name: string;
  town: string;
  phone: string;
  logo_url: string | null;
  rating: number;
  sales: number;
  ecocash: string;
  delivery: string;
  hours: string;
  trust?: Trust;
};

export type WsProduct = {
  id: string;
  name: string;
  category: string;
  price: number;
  compare_price: number | null;
  cost: number | null;
  stock: number;
  town: string;
  delivery: string;
  delivery_fee: number;
  description: string;
  photos: string[];
  status: "live" | "draft";
  views: number;
  orders: number;
  boosted: boolean;
  share_url: string;
  created_at: string | null;
};

export type OrderStatus =
  | "enquiry_sent"
  | "awaiting_merchant"
  | "confirmed"
  | "preparing"
  | "ready"
  | "completed"
  | "cancelled";

export type OrderEvent = {
  status: OrderStatus;
  actor: "buyer" | "seller";
  note: string;
  at: string | null;
};

export type WsOrder = {
  id: string;
  product_id: string | null;
  product_name: string;
  product_image: string | null;
  price: number;
  quantity: number;
  variant: string;
  total: number;
  payment: string;
  status: OrderStatus;
  product_link: string;
  enquiry_message: string;
  whatsapp_link: string;
  buyer_name: string;
  buyer_phone: string;
  buyer_town: string;
  shop_name: string;
  seller_phone: string;
  rating: number | null;
  created_at: string | null;
  history: OrderEvent[];
};

export type Account = { key: string; name: string; phone: string; role: "seller" | "buyer" };
export type Trust = {
  score: number;
  label: string;
  stars: number;
  reviews: number;
  completed: number;
  cancelled: number;
};
export type SavedItem = {
  id: string;
  product_id: string;
  name: string;
  price: number;
  photo: string | null;
  town: string;
  shop_name: string;
  status: string;
  product_link: string;
  alert_price: number | null;
  price_dropped: boolean;
  saved_at: string | null;
};
export type Review = { rating: number; comment: string; buyer: string; at: string | null; product: string };

export type Caption = { kind: string; text: string };
export type Ad = { text: string; headline: string; hashtags: string; budget_note: string; share_url: string };

const CLIENT_KEY = "zimshop.client.v1";
const TOKEN_KEY = "zimshop.token.v1";

export function clientId(): string {
  try {
    const saved = localStorage.getItem(CLIENT_KEY);
    if (saved) return saved;
    const fresh = "c" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-6);
    localStorage.setItem(CLIENT_KEY, fresh);
    return fresh;
  } catch {
    return "guest";
  }
}

export const absolute = (url: string | null | undefined): string => {
  if (!url) return "";
  return url.startsWith("http") ? url : `${apiBase}${url}`;
};

export function readToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function writeToken(value: string | null): void {
  try {
    if (value) localStorage.setItem(TOKEN_KEY, value);
    else localStorage.removeItem(TOKEN_KEY);
  } catch { /* storage can be blocked */ }
  window.dispatchEvent(new Event("zimshop:account"));
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = readToken();
  const response = await fetch(`${apiBase}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "X-ZimShop-Client": clientId(),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers ?? {}),
    },
  });
  if (!response.ok) {
    let detail = `Request failed (${response.status}).`;
    try {
      const body = await response.json();
      if (body && typeof body.detail === "string") detail = body.detail;
    } catch { /* keep the status message */ }
    throw new Error(detail);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export const getAccount = () => request<{ account: Account | null }>("/api/auth/me");
export const signUp = (phone: string, password: string, name: string, role: "seller" | "buyer") =>
  request<{ token: string; account: Account }>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({ phone, password, name, role }),
  });
export const signIn = (phone: string, password: string) =>
  request<{ token: string; account: Account }>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ phone, password }),
  });
export const signOut = () => request<{ ok: boolean }>("/api/auth/logout", { method: "POST" });

export const loadSaved = () => request<{ saved: SavedItem[] }>("/api/saved");
export const saveProduct = (product_id: string, alert_price: number | null = null) =>
  request<SavedItem>("/api/saved", { method: "POST", body: JSON.stringify({ product_id, alert_price }) });
export const unsaveProduct = (product_id: string) =>
  request<void>(`/api/saved/${product_id}`, { method: "DELETE" });
export const loadReviews = (sellerKey: string) =>
  request<{ reviews: Review[]; trust: Trust }>(`/api/shops/${sellerKey}/reviews`);
export const postReview = (order_id: string, rating: number, comment: string) =>
  request<{ review: Review; trust: Trust }>("/api/reviews", {
    method: "POST",
    body: JSON.stringify({ order_id, rating, comment }),
  });

export const loadShop = () => request<Shop>("/api/shop");
export const saveShop = (shop: Partial<Shop>) =>
  request<Shop>("/api/shop", { method: "PUT", body: JSON.stringify(shop) });

export const loadProducts = () => request<WsProduct[]>("/api/products");
export const createProduct = (product: Partial<WsProduct>) =>
  request<WsProduct>("/api/products", { method: "POST", body: JSON.stringify(product) });
export const patchProduct = (id: string, product: Partial<WsProduct>) =>
  request<WsProduct>(`/api/products/${id}`, { method: "PATCH", body: JSON.stringify(product) });
export const deleteProduct = (id: string) =>
  request<void>(`/api/products/${id}`, { method: "DELETE" });
export const duplicateProduct = (id: string) =>
  request<WsProduct>(`/api/products/${id}/duplicate`, { method: "POST" });
export const boostProduct = (id: string) =>
  request<WsProduct>(`/api/products/${id}/boost`, { method: "POST" });
export const bulkProducts = (items: Partial<WsProduct>[]) =>
  request<{ created: number }>("/api/products/bulk", { method: "POST", body: JSON.stringify(items) });

export const loadOrders = (role: "seller" | "buyer") =>
  request<WsOrder[]>(`/api/orders?role=${role}`);
export type EnquiryInput = {
  product_id: string;
  quantity?: number;
  variant?: string;
  buyer_name?: string;
  buyer_phone?: string;
  buyer_town?: string;
};

// Starts a WhatsApp enquiry. The server builds the message and the merchant link.
export const createOrder = (order: EnquiryInput) =>
  request<WsOrder>("/api/orders", { method: "POST", body: JSON.stringify(order) });
export const setOrderStatus = (id: string, status: OrderStatus, options: { rating?: number; note?: string } = {}) =>
  request<WsOrder>(`/api/orders/${id}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status, ...options }),
  });

export const makeCaptions = (product: string, price: string) =>
  request<{ captions: Caption[]; provider: string }>("/api/captions/generate", {
    method: "POST",
    body: JSON.stringify({ product, price }),
  });

export const makeAd = (product: string, platform: string, budget: string) =>
  request<Ad & { provider: string }>("/api/ads/generate", {
    method: "POST",
    body: JSON.stringify({ product, platform, budget }),
  });

export const makeDescription = (name: string, price: string, town: string, category: string) =>
  request<{ description: string }>("/api/products/description", {
    method: "POST",
    body: JSON.stringify({ name, price, town, category }),
  });

export async function uploadPhoto(file: Blob): Promise<string> {
  const body = new FormData();
  body.append("image", file, "photo.jpg");
  const response = await fetch(`${apiBase}/api/v1/chat/photo`, { method: "POST", body });
  if (!response.ok) throw new Error("The photo did not upload.");
  const data = (await response.json()) as { url: string };
  return data.url;
}

export const money = (value: number): string =>
  `$${Number.isFinite(value) ? value.toFixed(2).replace(/\.00$/, "") : "0"}`;

export const when = (value: string | null): string => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
    .format(date);
};

export const waLink = (phone: string, text: string): string => {
  const digits = (phone || "").replace(/\D/g, "");
  if (digits.length < 9) return "";
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
};
