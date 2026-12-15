import { apiBase } from "../api";
import { clientId, readToken } from "../workspace/api";

export type ReelProduct = {
  id: string;
  name: string;
  price: number;
  photo: string | null;
  town: string;
  link: string;
  business_url?: string;
  shop_name?: string;
  shop_avatar?: string | null;
};

export type Reel = {
  id: string;
  author: string;
  avatar_url?: string | null;
  shop_name: string;
  town: string;
  verified: boolean;
  mine: boolean;
  caption: string;
  poster_url: string | null;
  video_url: string | null;
  audio_url?: string | null;
  audio_title?: string;
  business_url?: string;
  product: ReelProduct | null;
  likes: number;
  liked: boolean;
  at: string | null;
};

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

export const loadReels = () => request<{ reels: Reel[] }>("/api/reels");

export const createReel = (reel: {
  caption?: string;
  poster_url?: string | null;
  video_url?: string | null;
  audio_url?: string | null;
  audio_title?: string;
  product_id?: string | null;
}) => request<Reel>("/api/reels", { method: "POST", body: JSON.stringify(reel) });

export const likeReel = (id: string) => request<Reel>(`/api/reels/${id}/like`, { method: "POST" });
export const deleteReel = (id: string) => request<void>(`/api/reels/${id}`, { method: "DELETE" });
