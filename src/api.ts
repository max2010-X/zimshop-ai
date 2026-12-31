import type { Listing } from "./types";

const productionApiUrl = "https://zimshop-ai.onrender.com";

export const apiBase = (
  import.meta.env.VITE_API_URL || (import.meta.env.PROD ? productionApiUrl : "")
).replace(/\/$/, "");

const TOKEN_KEY = "zimshop.rental.token";

export function getToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

export function setToken(token: string): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage may be blocked */
  }
}

type Options = { method?: string; body?: unknown; adminKey?: string };

/* Short memory cache for listings, feeds and public pages. Tabs stay open, and
   returning to a page shows the last content at once instead of loading again. */
type CacheRow = { at: number; data: unknown };
const GET_CACHE = new Map<string, CacheRow>();
const CACHE_MS = 60_000;
const FRESH_PREFIXES = [
  "/api/auth", "/api/admin", "/api/messages", "/api/conversations", "/api/notifications",
  "/api/rentals", "/api/rental-requests", "/api/queue", "/api/reports", "/api/verification",
  "/api/appeals", "/api/dashboard", "/api/studio", "/api/wishlist", "/api/following",
  "/api/people", "/api/assistant", "/api/v1", "/api/ai",
];

function freshPath(path: string): boolean {
  return FRESH_PREFIXES.some((prefix) => path.startsWith(prefix));
}

export function clearApiCache(): void {
  GET_CACHE.clear();
}

/* Every listing we have already seen, by id. List cards and opened pages fill
   this, so the next open shows the item at once and refreshes in the back. */
const LISTING_CACHE = new Map<string, Listing>();

export function rememberListing(listing: Listing): void {
  if (listing && listing.id) LISTING_CACHE.set(listing.id, listing);
}

export function peekListing(id: string): Listing | null {
  if (!id) return null;
  const remembered = LISTING_CACHE.get(id);
  if (remembered) return remembered;
  const cached = peekCache<{ listing: Listing }>(`/api/listings/${id}`);
  if (cached && cached.listing) {
    LISTING_CACHE.set(id, cached.listing);
    return cached.listing;
  }
  return null;
}

/** Read a cached GET response without waiting for the network. */
export function peekCache<T>(path: string): T | null {
  const row = GET_CACHE.get(path);
  if (!row) return null;
  if (Date.now() - row.at > CACHE_MS) {
    GET_CACHE.delete(path);
    return null;
  }
  return row.data as T;
}

export async function api<T>(path: string, options: Options = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.adminKey) headers["X-Admin-Key"] = options.adminKey;
  let body: BodyInit | undefined;
  if (options.body instanceof FormData) {
    body = options.body;
  } else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }
  const method = options.method || (body ? "POST" : "GET");
  const cacheable = method === "GET" && !options.adminKey && !freshPath(path);
  if (cacheable) {
    const cached = peekCache<T>(path);
    if (cached !== null) return cached;
  }
  if (method !== "GET") GET_CACHE.clear();
  let response: Response;
  try {
    response = await fetch(`${apiBase}${path}`, { method, headers, body });
  } catch {
    throw new Error("No connection. Check your internet and try again.");
  }
  const text = await response.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!response.ok) {
    const detail = (data as { detail?: unknown } | null)?.detail;
    if (typeof detail === "string") throw new Error(detail);
    if (Array.isArray(detail) && detail.length && typeof detail[0]?.msg === "string") {
      throw new Error("Please check the form fields and try again.");
    }
    throw new Error("Something went wrong. Please try again.");
  }
  if (cacheable) {
    GET_CACHE.set(path, { at: Date.now(), data });
    if (data && typeof data === "object") {
      const bag = data as { listings?: unknown; listing?: unknown };
      if (Array.isArray(bag.listings)) {
        for (const item of bag.listings) {
          if (item && typeof item === "object" && "id" in item && "owner" in item && "photos" in item) {
            rememberListing(item as Listing);
          }
        }
      }
      if (bag.listing && typeof bag.listing === "object" && "id" in bag.listing && "owner" in bag.listing) {
        rememberListing(bag.listing as Listing);
      }
    }
  }
  return data as T;
}

export function photoUrl(url: string | null | undefined): string {
  if (!url) return "";
  if (url.startsWith("http") || url.startsWith("data:")) return url;
  return `${apiBase}${url}`;
}

export async function uploadPhoto(file: File, kind: "photo" | "avatar" | "id-document" | "selfie" = "photo"): Promise<string> {
  const body = new FormData();
  body.append("file", file);
  const data = await api<{ url: string }>(`/api/uploads/${kind}`, { method: "POST", body });
  return data.url;
}


/** Turn a chosen photo into a small JPEG data URL so it can be sent with a form. */
export async function imageToDataUrl(file: File, maxSize = 1100): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read that photo."));
    reader.readAsDataURL(file);
  });
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("That file is not a photo."));
      img.src = dataUrl;
    });
    const scale = Math.min(1, maxSize / Math.max(image.width || 1, image.height || 1));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return dataUrl;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.82);
  } catch {
    if (dataUrl.startsWith("data:image/")) return dataUrl;
    throw new Error("Choose a JPEG, PNG or WebP photo.");
  }
}
