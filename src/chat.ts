export type Role = "user" | "assistant";

export type Product = {
  id: string;
  source: string;
  name: string;
  price: string;
  currency: string;
  town: string;
  seller: string;
  phone: string;
  image_url: string | null;
  stock: string;
  buy_url: string;
  chat_url: string;
  business_id?: string;
  business_avatar?: string | null;
  business_url?: string;
  product_url?: string;
};

export type Message = {
  id: string;
  role: Role;
  content: string;
  error?: boolean;
  products?: Product[];
};

export type Conversation = {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: Message[];
};

export type Listing = { step: string; data: Record<string, unknown> };

export type Order = { id: string; name: string; price: string; town: string; seller: string; at: number };

export const STORAGE_KEY = "zimshop.chat.v2";
export const THEME_KEY = "zimshop.theme";
export const SHOP_KEY = "zimshop.shop.products.v1";
export const ORDERS_KEY = "zimshop.orders.v1";

export const suggestions = [
  "Laptop Masvingo under $200",
  "Shoes Harare",
  "I want to sell tomatoes",
  "Help my business",
];

export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export function loadConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Conversation =>
        Boolean(item) && typeof item === "object" &&
        typeof (item as Conversation).id === "string" &&
        Array.isArray((item as Conversation).messages))
      .slice(0, 60);
  } catch {
    return [];
  }
}

export function loadShop(): Product[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SHOP_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item.id === "string") as Product[] : [];
  } catch {
    return [];
  }
}

export function saveShop(products: Product[]) {
  try {
    localStorage.setItem(SHOP_KEY, JSON.stringify(products.slice(0, 40)));
  } catch { /* storage can be blocked */ }
}

export function loadOrders(): Order[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(ORDERS_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item.id === "string") as Order[] : [];
  } catch {
    return [];
  }
}

export function saveOrders(orders: Order[]) {
  try {
    localStorage.setItem(ORDERS_KEY, JSON.stringify(orders.slice(0, 40)));
  } catch { /* storage can be blocked */ }
}

export function titleFrom(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "New chat";
  return clean.length > 52 ? `${clean.slice(0, 52)}…` : clean;
}

export function relativeDay(value: number): string {
  const date = new Date(value);
  const today = new Date();
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  if (value >= startOfToday) return "Today";
  if (value >= startOfToday - 86_400_000) return "Yesterday";
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(date);
}
