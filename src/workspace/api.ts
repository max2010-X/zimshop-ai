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
  verified?: boolean;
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

export type FeedProduct = {
  id: string;
  name: string;
  price: number;
  photo: string | null;
  town: string;
  link: string;
};
export type FeedComment = { id: string; author: string; body: string; at: string | null; mine: boolean };
export type FeedPost = {
  id: string;
  author: string;
  shop_name: string;
  town: string;
  verified: boolean;
  mine: boolean;
  kind: "text" | "photo" | "video";
  body: string;
  media_url: string | null;
  link_url: string | null;
  product: FeedProduct | null;
  likes: number;
  liked: boolean;
  comments: FeedComment[];
  comment_count: number;
  at: string | null;
};
export type FeedMe = { name: string; shop_name: string; town: string; verified: boolean };
export type SnapMatch = {
  id: string;
  name: string;
  price: number;
  photo: string | null;
  town: string;
  category: string;
  stock: number;
  shop_name: string;
  verified: boolean;
  look: number;
  link: string;
};
export type TrendRow = { name: string; products: number; views: number; orders: number };
export type TrendDay = { date: string; label: string; enquiries: number; confirmed: number; value: number };
export type Trends = {
  categories: TrendRow[];
  towns: TrendRow[];
  days: TrendDay[];
  top_products: { id: string; name: string; price: number; views: number; orders: number; town: string; link: string }[];
  live_products: number;
  enquiries: number;
};
export type VerificationCheck = { name: string; ok: boolean };
export type Verification = {
  status: "none" | "pending" | "verified" | "rejected";
  note: string;
  requested_at: string | null;
  decided_at: string | null;
  checks: VerificationCheck[];
  ready: boolean;
  moderator: boolean;
};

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

export const loadFeed = () => request<{ posts: FeedPost[]; me: FeedMe }>("/api/feed");
export const createPost = (post: { body?: string; media_url?: string | null; link_url?: string | null; product_id?: string | null }) =>
  request<FeedPost>("/api/feed", { method: "POST", body: JSON.stringify(post) });
export const deletePost = (id: string) => request<void>(`/api/feed/${id}`, { method: "DELETE" });
export const likePost = (id: string) => request<FeedPost>(`/api/feed/${id}/like`, { method: "POST" });
export const commentPost = (id: string, body: string) =>
  request<FeedPost>(`/api/feed/${id}/comments`, { method: "POST", body: JSON.stringify({ body }) });

export const loadTrends = () => request<Trends>("/api/trends");

export async function snapFind(file: Blob): Promise<{ photo: string; matches: SnapMatch[]; compared: number; note: string }> {
  const body = new FormData();
  body.append("image", file, "look.jpg");
  const response = await fetch(`${apiBase}/api/snapfind`, { method: "POST", body });
  if (!response.ok) {
    let detail = "That photo did not search.";
    try {
      const data = await response.json();
      if (data && typeof data.detail === "string") detail = data.detail;
    } catch { /* keep the message */ }
    throw new Error(detail);
  }
  return response.json();
}

export const loadVerification = () => request<Verification>("/api/verification");
export const requestVerification = () => request<Verification>("/api/verification", { method: "POST" });

export const adminRequests = (adminKey: string) =>
  request<{ requests: (Verification & { owner_key: string })[] }>("/api/admin/verifications", {
    headers: { "X-Admin-Key": adminKey },
  });
export const adminDecide = (ownerKey: string, adminKey: string, decision: "verified" | "rejected" | "pending", note = "") =>
  request<Verification>(`/api/admin/verifications/${ownerKey}`, {
    method: "POST",
    headers: { "X-Admin-Key": adminKey },
    body: JSON.stringify({ decision, note }),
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
