const productionApiUrl = "https://zimshop-ai.onrender.com";

export const apiBase = (
  import.meta.env.VITE_API_URL || (import.meta.env.PROD ? productionApiUrl : "")
).replace(/\/$/, "");

export type ChatMsg = { role: "user" | "assistant"; content: string };
export type Product = {
  slug: string;
  business_name: string;
  business_phone?: string;
  name: string;
  description: string;
  price: number;
  currency: string;
  stock: number;
  image_url: string | null;
  delivery: Record<string, number>;
  pickup: boolean;
};
export type OrderResult = {
  order_id: number;
  subtotal: number;
  delivery_fee: number;
  total: number;
  currency: string;
  status: string;
  sms_link: string;
  wa_link: string;
  message: string;
};
export type OrderRow = {
  id: number;
  product_id: number;
  slug: string;
  customer_name: string;
  phone: string;
  address: string;
  zone: string;
  qty: number;
  unit_price: number;
  delivery_fee: number;
  total: number;
  status: string;
};
export type ProductCreate = Omit<Product, "slug"> & { max_discount_pct: number };

async function salesRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBase}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  const body = await response.text();
  let payload: unknown = null;
  if (body) {
    try { payload = JSON.parse(body); } catch { /* retain HTTP status error below */ }
  }
  if (!response.ok) {
    const detail = payload && typeof payload === "object" && "detail" in payload
      ? String(payload.detail)
      : `Request failed (${response.status})`;
    throw new Error(detail);
  }
  return payload as T;
}

export function getProduct(slug: string): Promise<Product> {
  return salesRequest<Product>(`/api/v1/sales/p/${encodeURIComponent(slug)}`);
}

export function chat(slug: string, messages: ChatMsg[]): Promise<{ reply: string; order?: OrderResult | null }> {
  return salesRequest(`/api/v1/sales/chat/${encodeURIComponent(slug)}`, {
    method: "POST", body: JSON.stringify({ messages }),
  });
}

export function placeOrder(slug: string, order: {
  customer_name: string; phone: string; address: string; zone: string; qty: number;
}): Promise<OrderResult> {
  return salesRequest(`/api/v1/sales/orders/${encodeURIComponent(slug)}`, {
    method: "POST", body: JSON.stringify(order),
  });
}

export function createProduct(product: ProductCreate, token: string): Promise<{ slug: string; link: string }> {
  return salesRequest("/api/v1/sales/products", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(product),
  });
}

export function listOrders(token: string): Promise<OrderRow[]> {
  return salesRequest("/api/v1/sales/orders", {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export function waNumber(phone: string): string {
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = `263${digits.slice(1)}`;
  return digits;
}
