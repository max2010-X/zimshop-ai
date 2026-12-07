/* Alba Express commerce helpers.
   Shared by the marketplace page and by shared product links.
   Loaded as a module by the page and imported directly by the tests. */

export const DEFAULT_COUNTRY_CODE = "263";

/* Turns any way a seller or buyer writes a number into a wa.me-ready number. */
export function normalizeWhatsAppNumber(phone, defaultCountryCode = DEFAULT_COUNTRY_CODE) {
  const raw = String(phone ?? "").trim();
  if (!raw) return "";
  const code = String(defaultCountryCode || DEFAULT_COUNTRY_CODE).replace(/\D/g, "");
  let digits = raw.replace(/[^\d+]/g, "");
  if (!digits) return "";
  if (digits.startsWith("+")) digits = digits.slice(1);
  else if (digits.startsWith("00")) digits = digits.slice(2);
  else if (digits.startsWith("0")) digits = code + digits.slice(1);
  else if (digits.length <= 9 && code) digits = code + digits;
  return /^\d{8,15}$/.test(digits) ? digits : "";
}

export function money(amount, currency = "USD") {
  const value = Number(amount);
  const code = String(currency || "USD").toUpperCase();
  if (!Number.isFinite(value)) return "price to confirm";
  return `${code} ${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/* A short, human-readable reference the buyer and seller can both quote. */
export function createOrderReference(now = new Date()) {
  const stamp = `${String(now.getFullYear()).slice(-2)}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
  const random = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `AE-${stamp}-${random}`;
}

/* The message a buyer sends to a seller: itemised, professional and honest about payment. */
export function buildOrderMessage(options = {}) {
  const {
    sellerName = "",
    items = [],
    customer = {},
    fulfillment = "",
    location = "",
    notes = "",
    reference = "",
    productUrl = "",
  } = options;

  const seller = String(sellerName || "there").trim() || "there";
  const ref = String(reference || createOrderReference()).trim();
  const totals = new Map();
  const lines = [];

  lines.push("NEW ORDER REQUEST · ALBA EXPRESS");
  lines.push(`Order reference: ${ref}`);
  lines.push("");
  lines.push(`Hello ${seller},`);
  lines.push("");
  lines.push("I would like to order the following:");

  for (const item of items) {
    if (!item) continue;
    const qty = Math.max(1, Math.min(99, parseInt(item.qty, 10) || 1));
    const name = String(item.name || "Product").trim() || "Product";
    const price = Number(item.price);
    const currency = String(item.currency || "USD").toUpperCase();
    if (Number.isFinite(price)) {
      const subtotal = price * qty;
      totals.set(currency, (totals.get(currency) || 0) + subtotal);
      lines.push(`• ${qty} x ${name} — ${money(price, currency)} each · Listed subtotal: ${money(subtotal, currency)}`);
    } else {
      lines.push(`• ${qty} x ${name} — price to confirm`);
    }
  }

  const totalText = totals.size
    ? [...totals].map(([currency, value]) => money(value, currency)).join(" + ")
    : "to be confirmed";

  lines.push("");
  lines.push(`Estimated goods total: ${totalText}`);
  lines.push("");
  lines.push(`Fulfilment: ${String(fulfillment || "To be confirmed with seller").trim()}`);
  if (String(location || "").trim()) lines.push(`Delivery / collection location: ${String(location).trim()}`);

  lines.push("");
  lines.push("Customer details:");
  if (String(customer.name || "").trim()) lines.push(`Name: ${String(customer.name).trim()}`);
  if (String(customer.phone || "").trim()) lines.push(`Contact number: ${String(customer.phone).trim()}`);
  if (String(notes || "").trim()) {
    lines.push("");
    lines.push(`Order notes: ${String(notes).trim()}`);
  }

  lines.push("");
  lines.push("Please confirm stock availability, the final total (including any delivery charges), payment method, expected fulfilment time, and applicable return or warranty terms.");
  lines.push("");
  lines.push("No payment has been made through Alba Express. This order becomes confirmed only after your reply.");
  lines.push("");
  lines.push("Discover local products and grow your business with Alba Express · Powered by ZimShop AI.");
  if (String(productUrl || "").trim()) lines.push(String(productUrl).trim());

  return lines.join("\n");
}

const AlbaCommerce = { DEFAULT_COUNTRY_CODE, normalizeWhatsAppNumber, money, createOrderReference, buildOrderMessage };

// The marketplace page runs as a classic script and reaches these helpers through the window.
if (typeof window !== "undefined") window.AlbaCommerce = AlbaCommerce;

export default AlbaCommerce;
