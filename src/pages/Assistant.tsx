import { useEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  ArrowUp, Camera, ChevronDown, Globe, Image as ImageIcon, Menu, Paperclip, Pin, PinOff, Plus, Search,
  Shirt, Sparkles, Square, SquarePen, Tag, Trash2, Wallet, X,
} from "lucide-react";
import { api, apiBase, photoUrl } from "../api";
import { money } from "../ui";
import type { Listing } from "../types";

type Source = { title: string; url: string; domain: string; snippet?: string };
type Message = {
  role: "user" | "assistant";
  content: string;
  listings?: Listing[];
  error?: boolean;
  images?: string[];
  generated?: string[];
  sources?: Source[];
};
type Chat = { id: string; title: string; updated_at: number; messages: Message[] };
type Attachment = { id: string; name: string; preview: string; file: File };

const CHATS_KEY = "zimshop.ai.chats.v1";
const PINS_KEY = "zimshop.ai.pins.v1";
const MAX_ATTACHMENTS = 2;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

const STARTERS: { label: string; icon: LucideIcon; prompt: string }[] = [
  { label: "Wedding outfit", icon: Shirt, prompt: "Suggest a full outfit for a wedding under $40 a day" },
  { label: "Find an item", icon: Search, prompt: "Red dress under $15 a day in Harare this weekend" },
  { label: "Create a look", icon: ImageIcon, prompt: "Generate an outfit image for a garden wedding under $40 a day" },
  { label: "Style a photo", icon: Camera, prompt: "I attached an outfit from TikTok. Describe it and find a similar look to rent." },
  { label: "Deposits", icon: Wallet, prompt: "How does the deposit work?" },
  { label: "Lend & earn", icon: Tag, prompt: "How do I lend my clothes and earn?" },
];

const FEATURES: { icon: LucideIcon; title: string; body: string }[] = [
  { icon: Shirt, title: "Researched plans", body: "Tell Coral the event, budget and town. Coral searches the web for styles and finds real items to rent." },
  { icon: Camera, title: "Style a photo", body: "Attach a screenshot from TikTok, Instagram or WhatsApp. Coral names the pieces and finds a similar look." },
  { icon: ImageIcon, title: "Create outfit images", body: "Ask for a look and Coral makes a high-quality outfit picture you can save and share." },
  { icon: Sparkles, title: "Lend with tips", body: "Get pricing, photo and description help to rent your clothes faster." },
];

const GREETING: Message = {
  role: "assistant",
  content: "Hi! I am Coral, the ZimShop AI rental assistant. I help you find outfits to rent, suggest looks for an occasion and explain how renting works in Zimbabwe.\n\nAsk me anything about renting or lending clothes. Attach a photo with the paperclip to find a similar look. Tap Pin on any item to keep it here.",
};

function isStoredGreeting(message: Message, index: number): boolean {
  if (index !== 0 || message.role !== "assistant" || message.listings?.length || message.generated?.length) return false;
  return message.content === GREETING.content || message.content.startsWith("Hi! I am ZimShop AI") || message.content.startsWith("Hi! I am Coral");
}

function loadChats(): Chat[] {
  try {
    const raw = localStorage.getItem(CHATS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.id === "string" && Array.isArray(item.messages))
      .map((item) => ({ id: item.id, title: String(item.title || "Chat"), updated_at: Number(item.updated_at) || Date.now(), messages: item.messages as Message[] }))
      .sort((a, b) => b.updated_at - a.updated_at);
  } catch {
    return [];
  }
}

function loadPins(): Listing[] {
  try {
    const raw = localStorage.getItem(PINS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as Listing[]).filter((item) => item && item.id) : [];
  } catch {
    return [];
  }
}

function newId(): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  } catch {
    /* fall back below */
  }
  return `chat-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
}

function timeLabel(ts: number): string {
  const date = new Date(ts);
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  if (sameDay) return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return date.toLocaleDateString([], { day: "numeric", month: "short" });
}

async function uploadChatPhoto(file: File): Promise<string> {
  const body = new FormData();
  body.append("image", file);
  const data = await api<{ url: string }>("/api/v1/chat/photo", { method: "POST", body });
  return data.url;
}

function renderInline(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g);
  return parts.map((part, partIndex) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={partIndex}>{part.slice(2, -2)}</strong>;
    }
    const link = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(part);
    if (link) {
      return <a key={partIndex} href={link[2]} target="_blank" rel="noreferrer">{link[1]}</a>;
    }
    return part;
  });
}

function renderText(text: string) {
  return text.split("\n").map((line, index) => {
    const cleaned = line
      .replace(/^#{1,4}\s+/, "")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "");
    return (
      <div className="coral-line" key={index}>
        {renderInline(cleaned)}
      </div>
    );
  });
}

function SourceList({ sources }: { sources: Source[] }) {
  const [open, setOpen] = useState(false);
  const label = sources.length === 1 ? "1 source" : `${sources.length} sources`;
  return (
    <div className="coral-research">
      <button
        type="button"
        className="coral-research-btn"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Globe size={13} />
        <span>Searched the web</span>
        <em>· {label}</em>
        <ChevronDown size={13} className={open ? "coral-chevron open" : "coral-chevron"} />
      </button>
      {open && (
        <div className="coral-sources">
          {sources.map((source, index) => (
            <a key={index} className="coral-source" href={source.url} target="_blank" rel="noreferrer">
              <span className="coral-source-fav">{(source.domain || "W").slice(0, 1).toUpperCase()}</span>
              <span className="coral-source-body">
                <b>{source.title}</b>
                <small>{source.domain}</small>
              </span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

function PinListing({ listing, pinned, onToggle }: { listing: Listing; pinned: boolean; onToggle: (listing: Listing) => void }) {
  return (
    <div className="ai-listing">
      <a className="listing-card" href={`#/listing/${listing.id}`}>
        <div className="listing-photo">
          {listing.photos && listing.photos[0] ? (
            <img src={photoUrl(listing.photos[0])} alt={listing.title} loading="lazy" />
          ) : (
            <div className="photo-fallback">No photo yet</div>
          )}
          <span className="price-tag">{money(listing.price_per_day)}<small>{listing.listing_type === "sale" ? " · for sale" : "/day"}</small></span>
        </div>
        <div className="listing-meta">
          <div className="listing-title">{listing.title}</div>
          <div className="listing-sub">
            {listing.size ? `Size ${listing.size} · ` : ""}
            {listing.city}{listing.suburb ? `, ${listing.suburb}` : ""}
          </div>
          <div className="listing-owner">{listing.owner?.name}</div>
        </div>
      </a>
      <button type="button" className={pinned ? "pin-btn on" : "pin-btn"} onClick={() => onToggle(listing)} aria-label={pinned ? "Unpin item" : "Pin item"}>
        {pinned ? <PinOff size={14} /> : <Pin size={14} />}
        {pinned ? "Pinned" : "Pin"}
      </button>
    </div>
  );
}

export function Assistant() {
  const [chats, setChats] = useState<Chat[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([GREETING]);
  const [pins, setPins] = useState<Listing[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [attachError, setAttachError] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ configured: boolean; provider: string; research?: string } | null>(null);
  const [statusText, setStatusText] = useState("");
  const [sideOpen, setSideOpen] = useState(false);
  const [plusOpen, setPlusOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const chatsRef = useRef<Chat[]>([]);
  const activeIdRef = useRef<string | null>(null);

  useEffect(() => {
    const stored = loadChats();
    chatsRef.current = stored;
    setChats(stored);
    setPins(loadPins());
    setLoaded(true);
    api<{ configured: boolean; provider: string; research?: string }>("/api/v1/chat/status").then(setStatus).catch(() => undefined);
  }, []);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [input]);

  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(CHATS_KEY, JSON.stringify(chats));
    } catch {
      /* storage may be full or blocked */
    }
  }, [chats, loaded]);

  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(PINS_KEY, JSON.stringify(pins));
    } catch {
      /* storage may be full or blocked */
    }
  }, [pins, loaded]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busy, statusText]);

  function commitChats(next: Chat[]) {
    chatsRef.current = next;
    setChats(next);
  }

  function clearAttachments() {
    setAttachments((current) => {
      current.forEach((item) => URL.revokeObjectURL(item.preview));
      return [];
    });
    setAttachError("");
  }

  function openChat(id: string) {
    const chat = chatsRef.current.find((item) => item.id === id);
    if (!chat) return;
    if (busy) abortRef.current?.abort();
    setActiveId(id);
    activeIdRef.current = id;
    setMessages(chat.messages.length ? chat.messages : [GREETING]);
    setInput("");
    clearAttachments();
    setPlusOpen(false);
    setSideOpen(false);
  }

  function startNew() {
    if (busy) abortRef.current?.abort();
    setActiveId(null);
    activeIdRef.current = null;
    setMessages([GREETING]);
    setInput("");
    clearAttachments();
    setPlusOpen(false);
    setSideOpen(false);
    inputRef.current?.focus();
  }

  function deleteChat(id: string) {
    const chat = chatsRef.current.find((item) => item.id === id);
    if (!chat) return;
    if (!window.confirm(`Delete chat “${chat.title}”? This cannot be undone.`)) return;
    commitChats(chatsRef.current.filter((item) => item.id !== id));
    if (activeIdRef.current === id) {
      setActiveId(null);
      activeIdRef.current = null;
      setMessages([GREETING]);
    }
  }

  function togglePin(listing: Listing) {
    setPins((current) => (
      current.some((item) => item.id === listing.id)
        ? current.filter((item) => item.id !== listing.id)
        : [listing, ...current]
    ));
  }

  function addFiles(list: FileList | null) {
    if (!list || list.length === 0) return;
    setAttachError("");
    const next: Attachment[] = [];
    for (const file of Array.from(list)) {
      if (attachments.length + next.length >= MAX_ATTACHMENTS) {
        setAttachError(`You can attach up to ${MAX_ATTACHMENTS} photos.`);
        break;
      }
      if (!PHOTO_TYPES.includes(file.type)) {
        setAttachError("Attach a JPEG, PNG or WebP photo.");
        continue;
      }
      if (file.size > MAX_PHOTO_BYTES) {
        setAttachError("Each photo must be 5 MB or smaller.");
        continue;
      }
      next.push({ id: newId(), name: file.name, preview: URL.createObjectURL(file), file });
    }
    if (next.length) setAttachments((current) => [...current, ...next].slice(0, MAX_ATTACHMENTS));
    if (fileRef.current) fileRef.current.value = "";
  }

  function removeAttachment(id: string) {
    setAttachments((current) => {
      const found = current.find((item) => item.id === id);
      if (found) URL.revokeObjectURL(found.preview);
      return current.filter((item) => item.id !== id);
    });
  }

  async function send(raw: string) {
    const text = raw.trim();
    const files = attachments;
    if ((!text && files.length === 0) || busy) return;
    const content = text || "Look at this outfit photo. Describe it and find a similar look to rent.";
    const userMessage: Message = { role: "user", content, images: [] };
    setBusy(true);
    setStatusText("");
    setInput("");
    setPlusOpen(false);
    setSideOpen(false);

    const uploaded: string[] = [];
    try {
      for (const item of files) uploaded.push(await uploadChatPhoto(item.file));
    } catch (err) {
      setBusy(false);
      setMessages([
        ...messages,
        { role: "assistant", content: err instanceof Error ? err.message : "Could not upload that photo.", error: true },
      ]);
      return;
    }
    if (uploaded.length) userMessage.images = uploaded;
    if (files.length) clearAttachments();

    const base = [...messages, userMessage].filter((item) => !item.error);
    const history = base.map((item) => (
      item.role === "user"
        ? { role: item.role, content: item.content, images: item.images || [] }
        : { role: item.role, content: item.content }
    ));
    let localMessages: Message[] = [...base, { role: "assistant", content: "" }];
    setMessages(localMessages);

    const existing = activeIdRef.current ? chatsRef.current.find((item) => item.id === activeIdRef.current) : null;
    const chatId = existing ? existing.id : newId();
    const title = existing ? existing.title : content.slice(0, 60);
    if (!existing) {
      setActiveId(chatId);
      activeIdRef.current = chatId;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    let answer = "";
    let failed = false;

    const update = (patch: Partial<Message>) => {
      localMessages = localMessages.map((item, index) => (index === localMessages.length - 1 ? { ...item, ...patch } : item));
      setMessages(localMessages);
    };

    const persist = () => {
      const cleaned = localMessages
        .filter((item) => item.content || (item.listings && item.listings.length > 0) || (item.generated && item.generated.length > 0) || (item.sources && item.sources.length > 0));
      const chat: Chat = { id: chatId, title, updated_at: Date.now(), messages: cleaned.length ? cleaned : [GREETING] };
      const rest = chatsRef.current.filter((item) => item.id !== chatId);
      commitChats([chat, ...rest]);
    };

    const WAKING = "Coral is waking up. One moment…";
    const OFFLINE = "Coral could not connect. Check your internet and tap send again.";

    const streamOnce = async (): Promise<"done" | "retry"> => {
      let response: Response;
      try {
        response = await fetch(`${apiBase}/api/v1/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messages: history }),
          signal: controller.signal,
        });
      } catch (err) {
        if ((err as Error).name === "AbortError") throw err;
        return "retry";
      }
      if (!response.ok || !response.body) {
        if (response.status >= 500 || response.status === 429) return "retry";
        failed = true;
        update({ content: "Coral is not reachable right now. Please try again.", error: true });
        return "done";
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split("\n\n");
          buffer = parts.pop() || "";
          for (const part of parts) {
            const line = part.split("\n").find((row) => row.startsWith("data:"));
            if (!line) continue;
            let event: { type?: string; text?: string; detail?: string; listings?: Listing[]; url?: string; sources?: Source[] };
            try {
              event = JSON.parse(line.slice(5).trim());
            } catch {
              continue;
            }
            if (event.type === "status" && event.text) {
              setStatusText(event.text);
            } else if (event.type === "research" && event.sources) {
              update({ sources: event.sources });
              setStatusText("Reading the results…");
            } else if (event.type === "delta" && event.text) {
              if (!answer) setStatusText("");
              answer += event.text;
              update({ content: answer, error: false });
            } else if (event.type === "image" && event.url) {
              const lastMessage = localMessages[localMessages.length - 1];
              update({ content: answer, generated: [...(lastMessage.generated || []), event.url] });
            } else if (event.type === "listings" && event.listings) {
              update({ listings: event.listings });
            } else if (event.type === "error") {
              failed = true;
              update({ content: event.detail || "Something went wrong. Please try again.", error: true });
            }
          }
        }
      } catch (err) {
        if ((err as Error).name === "AbortError") throw err;
        return answer ? "done" : "retry";
      }
      return "done";
    };

    try {
      let result: "done" | "retry" = "retry";
      for (let attempt = 0; attempt < 3; attempt++) {
        if (controller.signal.aborted) break;
        if (attempt > 0 && !answer) update({ content: WAKING, error: false });
        result = await streamOnce();
        if (result === "done") break;
        await new Promise((resolve) => window.setTimeout(resolve, 1200 * (attempt + 1)));
      }
      if (result === "retry" && !answer && !failed && !controller.signal.aborted) {
        failed = true;
        update({ content: OFFLINE, error: true });
      }
      if (result === "done" && !answer && !failed) {
        const lastMessage = localMessages[localMessages.length - 1];
        if (!lastMessage.generated || lastMessage.generated.length === 0) {
          update({ content: "I did not get an answer. Please try again.", error: true });
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        update({ content: OFFLINE, error: true });
      }
    } finally {
      setStatusText("");
      persist();
      setBusy(false);
      abortRef.current = null;
    }
  }

  const activeChat = activeId ? chats.find((item) => item.id === activeId) : null;
  const visibleMessages = messages.filter((message, index) => !isStoredGreeting(message, index));
  const isHome = visibleMessages.length === 0 && !busy;

  function composer(variant: "home" | "dock") {
    const canSend = !busy && (input.trim().length > 0 || attachments.length > 0);
    return (
      <form className={`coral-composer ${variant}`} onSubmit={(event) => { event.preventDefault(); void send(input); }}>
        {attachments.length > 0 && (
          <div className="coral-attachments">
            {attachments.map((item) => (
              <div className="coral-attachment" key={item.id}>
                <img src={item.preview} alt={item.name} />
                <button type="button" onClick={() => removeAttachment(item.id)} aria-label={`Remove ${item.name}`}><X size={13} /></button>
              </div>
            ))}
          </div>
        )}
        {attachError && <div className="coral-attach-error">{attachError}</div>}
        <textarea
          ref={inputRef}
          value={input}
          rows={1}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              void send(input);
            }
          }}
          placeholder={variant === "dock" ? "Message Coral…" : "Ask Coral about outfits, sizes, deposits or lending…"}
          aria-label="Message Coral"
          maxLength={2000}
        />
        <div className="coral-composer-bottom">
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            hidden
            onChange={(event) => addFiles(event.target.files)}
          />
          <button
            type="button"
            className="coral-plus coral-attach"
            aria-label="Attach a photo"
            title="Attach a photo"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
          >
            <Paperclip size={17} />
          </button>
          <div className="coral-plus-wrap">
            <button
              type="button"
              className="coral-plus"
              aria-label="Add a starter prompt"
              aria-expanded={plusOpen}
              onClick={() => setPlusOpen((value) => !value)}
            >
              {plusOpen ? <X size={18} /> : <Plus size={18} />}
            </button>
            {plusOpen && (
              <div className="coral-plus-menu" role="menu">
                <div className="coral-plus-label">Try asking</div>
                {STARTERS.slice(0, 5).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.label}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setInput(item.prompt);
                        setPlusOpen(false);
                        inputRef.current?.focus();
                      }}
                    >
                      <Icon size={15} /> {item.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <span className="coral-composer-hint">Enter to send · Shift + Enter for a new line</span>
          {busy ? (
            <button type="button" className="coral-send stop" onClick={() => abortRef.current?.abort()} aria-label="Stop reply">
              <Square size={14} fill="currentColor" />
            </button>
          ) : (
            <button type="submit" className="coral-send" disabled={!canSend} aria-label="Send message">
              <ArrowUp size={19} />
            </button>
          )}
        </div>
      </form>
    );
  }

  const pinnedRail = pins.length > 0 && (
    <section className="coral-pins">
      <div className="coral-pins-head"><Pin size={13} /> Pinned items ({pins.length})</div>
      <div className="pins-rail">
        {pins.map((item) => (
          <div className="pin-card" key={item.id}>
            <a href={`#/listing/${item.id}`} className="pin-photo">
              {item.photos && item.photos[0] ? <img src={photoUrl(item.photos[0])} alt={item.title} /> : <span className="photo-fallback">Item</span>}
            </a>
            <div className="pin-info">
              <a href={`#/listing/${item.id}`} className="pin-title">{item.title}</a>
              <span className="tiny muted">{money(item.price_per_day)}/day</span>
            </div>
            <button type="button" className="icon-btn sm" onClick={() => togglePin(item)} aria-label={`Unpin ${item.title}`}><PinOff size={15} /></button>
          </div>
        ))}
      </div>
    </section>
  );

  return (
    <div className="coral-page">
      <div className="coral-shell">
        <aside className={sideOpen ? "coral-side open" : "coral-side"} aria-label="Coral chats">
          <div className="coral-brand-row">
            <img src="/favicon-192.png" alt="" className="coral-logo" />
            <span className="coral-brand-name">Coral <em>AI</em></span>
            <button type="button" className="coral-side-close" onClick={() => setSideOpen(false)} aria-label="Close chats"><X size={18} /></button>
          </div>
          <button type="button" className="coral-new-btn" onClick={startNew}><Plus size={18} /> New chat</button>
          <div className="coral-side-label">Chats</div>
          {chats.length === 0 ? (
            <p className="coral-side-empty">Your chats will appear here.</p>
          ) : (
            <div className="coral-chat-list">
              {chats.map((chat) => (
                <div className={chat.id === activeId ? "coral-chat-row active" : "coral-chat-row"} key={chat.id}>
                  <button type="button" className="coral-chat-open" onClick={() => openChat(chat.id)}>
                    <span className="coral-chat-title">{chat.title}</span>
                    <span className="coral-chat-time">{timeLabel(chat.updated_at)}</span>
                  </button>
                  <button type="button" className="coral-chat-del" onClick={() => deleteChat(chat.id)} aria-label={`Delete chat ${chat.title}`}><Trash2 size={15} /></button>
                </div>
              ))}
            </div>
          )}
          {pins.length > 0 && (
            <div className="coral-side-pins">
              <div className="coral-side-label"><Pin size={12} /> Pinned</div>
              {pins.map((item) => (
                <div className="coral-side-pin" key={item.id}>
                  <a href={`#/listing/${item.id}`} className="coral-side-pin-photo">
                    {item.photos && item.photos[0] ? <img src={photoUrl(item.photos[0])} alt="" /> : <span className="photo-fallback">Item</span>}
                  </a>
                  <a href={`#/listing/${item.id}`} className="coral-side-pin-title">{item.title}</a>
                  <button type="button" onClick={() => togglePin(item)} aria-label={`Unpin ${item.title}`}><PinOff size={14} /></button>
                </div>
              ))}
            </div>
          )}
          <div className="coral-side-foot">
            <a href="#/browse">Browse rentals</a> · <a href="#/studio">Lend clothes</a>
          </div>
        </aside>
        {sideOpen && <button type="button" className="coral-side-backdrop" aria-label="Close chats" onClick={() => setSideOpen(false)} />}

        <section className="coral-main">
          <header className="coral-top">
            <button type="button" className="coral-menu-btn" onClick={() => setSideOpen(true)} aria-label="Open chats"><Menu size={20} /></button>
            <div className="coral-top-title">
              <img src="/favicon-192.png" alt="" className="coral-top-logo" />
              <span>{activeChat ? activeChat.title : "Coral"}</span>
            </div>
            <button type="button" className="coral-top-new" onClick={startNew} aria-label="New chat"><SquarePen size={17} /><span>New chat</span></button>
          </header>

          {isHome ? (
            <div className="coral-home">
              <div className="coral-home-inner">
                <span className="coral-hero-badge"><Sparkles size={13} /> ZimShop AI assistant</span>
                <img src="/favicon-192.png" alt="" className="coral-hero-logo" />
                <h1 className="coral-hello">Hi, I&apos;m <em>Coral</em></h1>
                <p className="coral-hello-sub">Your ZimShop AI rental assistant. Coral searches the web before it answers, finds real items to rent, reads outfit photos and creates look images.</p>
                {composer("home")}
                <div className="coral-starters">
                  {STARTERS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button key={item.label} type="button" className="coral-starter" onClick={() => void send(item.prompt)}>
                        <span className="coral-starter-icon"><Icon size={18} /></span>
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="coral-features">
                  {FEATURES.map((item) => {
                    const Icon = item.icon;
                    return (
                      <div className="coral-feature" key={item.title}>
                        <span className="coral-feature-icon"><Icon size={17} /></span>
                        <b>{item.title}</b>
                        <span>{item.body}</span>
                      </div>
                    );
                  })}
                </div>
                <div className="coral-how">
                  <span><b>1.</b> Tell Coral the event, budget or size.</span>
                  <span><b>2.</b> Attach a photo or ask for a look image.</span>
                  <span><b>3.</b> Pin real items and book with the owner.</span>
                </div>
                {pinnedRail}
                {status && !status.configured && (
                  <p className="coral-note">Basic mode: the full AI model is not connected yet. Coral still uses the rental rules and real item search.</p>
                )}
                <p className="coral-foot-note">Coral can make mistakes. Check prices, stock and delivery with the seller. Book directly with the owner on WhatsApp or by phone. ZimShop AI takes no payments.</p>
              </div>
            </div>
          ) : (
            <div className="coral-chat">
              <div className="coral-thread">
                {visibleMessages.map((message, index) => (
                  <div key={index} className={`coral-msg ${message.role}${message.error ? " error" : ""}`}>
                    {message.role === "assistant" && <img className="coral-msg-logo" src="/favicon-192.png" alt="" />}
                    <div className="msg-body">
                      {message.sources && message.sources.length > 0 && <SourceList sources={message.sources} />}
                      {message.images && message.images.length > 0 && (
                        <div className="coral-msg-imgs">
                          {message.images.map((url, imageIndex) => (
                            <a key={imageIndex} href={photoUrl(url)} target="_blank" rel="noreferrer">
                              <img src={photoUrl(url)} alt="Attached photo" loading="lazy" />
                            </a>
                          ))}
                        </div>
                      )}
                      {message.generated && message.generated.length > 0 && (
                        <div className="coral-gen">
                          {message.generated.map((url, imageIndex) => (
                            <figure key={imageIndex}>
                              <a href={photoUrl(url)} target="_blank" rel="noreferrer">
                                <img src={photoUrl(url)} alt="Outfit image from Coral" loading="lazy" />
                              </a>
                              <figcaption>
                                <span>Made by Coral</span>
                                <a href={photoUrl(url)} download target="_blank" rel="noreferrer">Save image</a>
                              </figcaption>
                            </figure>
                          ))}
                        </div>
                      )}
                      <div className="coral-msg-text">
                        {message.content
                          ? renderText(message.content)
                          : busy && index === visibleMessages.length - 1
                            ? (statusText
                              ? <span className="coral-status-line"><Globe size={14} className="coral-shimmer" /> {statusText}</span>
                              : <span className="typing"><i /><i /><i /></span>)
                            : ""}
                      </div>
                      {message.listings && message.listings.length > 0 && (
                        <div className="msg-listings">
                          {message.listings.map((listing) => (
                            <PinListing
                              key={listing.id}
                              listing={listing}
                              pinned={pins.some((item) => item.id === listing.id)}
                              onToggle={togglePin}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                <div ref={bottomRef} />
              </div>
              <div className="coral-dock">
                {composer("dock")}
                {status && !status.configured && (
                  <p className="coral-note">Basic mode: the full AI model is not connected yet.</p>
                )}
                <p className="coral-foot-note">Coral can make mistakes. Check prices and stock with the seller. ZimShop AI takes no payments.</p>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
