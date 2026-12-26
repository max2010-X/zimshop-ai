import type { Account, AccountType, BusinessPageData, StoreProduct } from "./apiTypes";
import { request, readToken, writeToken } from "./api";

export const getAccount = () => request<{ account: Account | null }>("/api/auth/me");
export const signUp = (phone: string, password: string, name: string, accountType: AccountType) =>
  request<{ token: string; account: Account }>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({ phone, password, name, role: accountType === "business" ? "seller" : "buyer", account_type: accountType }),
  });
export const signIn = (phone: string, password: string) =>
  request<{ token: string; account: Account }>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ phone, password }),
  });
export const updateAccount = (patch: { name?: string; account_type?: AccountType; avatar_url?: string | null; bio?: string }) =>
  request<{ account: Account }>("/api/auth/me", { method: "PATCH", body: JSON.stringify(patch) });
export const signOut = () => request<{ ok: boolean }>("/api/auth/logout", { method: "POST" });
export const deleteAccount = (password: string) =>
  request<{ ok: boolean }>("/api/auth/delete", { method: "POST", body: JSON.stringify({ password }) });
export const sendInvite = (friendPhone = "") =>
  request<{ account: Account }>("/api/auth/invite", { method: "POST", body: JSON.stringify({ friend_phone: friendPhone }) });
export const inviteLink = (): string => {
  const base = typeof window !== "undefined" ? window.location.origin : "https://zimshopai.co.zw";
  return `${base}/`;
};
export const inviteText = (): string => `Join me on ZimShop AI, Zimbabwe's social shop. Shop and sell here: ${inviteLink()}`;
export async function uploadFile(kind: "avatar" | "video" | "audio", file: Blob): Promise<string> {
  const body = new FormData();
  body.append("file", file, kind === "video" ? "video.mp4" : kind === "audio" ? "sound.mp3" : "photo.jpg");
  const token = readToken();
  const { apiBase } = await import("../api");
  const response = await fetch(`${apiBase}/api/uploads/${kind}`, { method: "POST", body, headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!response.ok) {
    let detail = "The file did not upload.";
    try { const data = await response.json(); if (data && typeof data.detail === "string") detail = data.detail; } catch { /* keep */ }
    throw new Error(detail);
  }
  const data = (await response.json()) as { url: string };
  return data.url;
}
export const uploadAvatar = (file: Blob) => uploadFile("avatar", file);
export const uploadVideo = (file: Blob) => uploadFile("video", file);
export const uploadAudio = (file: Blob) => uploadFile("audio", file);
export const loadStore = (q = "", category = "") =>
  request<{ products: StoreProduct[]; categories: string[]; live: number }>(
    `/api/store/products?q=${encodeURIComponent(q)}&category=${encodeURIComponent(category)}`,
  );
export const loadBusiness = (id: string) =>
  request<BusinessPageData>(`/api/business/${encodeURIComponent(id)}`);

export function hasSavedSignIn(): boolean { return Boolean(readToken()); }
export async function restoreSession(): Promise<Account | null> {
  if (!readToken()) return null;
  try {
    const body = await getAccount();
    if (!body.account) { writeToken(null); return null; }
    return body.account;
  } catch { return null; }
}
