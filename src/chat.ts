export type Role = "user" | "assistant";

export type Message = { id: string; role: Role; content: string; error?: boolean };

export type Conversation = {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: Message[];
};

export const STORAGE_KEY = "zimshop.chat.v2";
export const THEME_KEY = "zimshop.theme";
export const logo = "/ZimShop-sticker.png";

export const suggestions = [
  "Help me write a product description for a second-hand fridge",
  "A customer says the item arrived damaged. Draft a calm reply",
  "How do I price school uniforms for a small shop in Harare?",
  "What is Alba Express and how do buyers contact sellers?",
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
