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
