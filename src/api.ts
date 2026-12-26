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
  let response: Response;
  try {
    response = await fetch(`${apiBase}${path}`, { method: options.method || (body ? "POST" : "GET"), headers, body });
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
