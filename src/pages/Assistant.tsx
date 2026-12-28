import { useEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { ArrowUp, Menu, Pin, PinOff, Plus, RotateCcw, Ruler, Search, Shirt, SquarePen, Tag, Trash2, Wallet, X } from "lucide-react";
import { api, apiBase, photoUrl } from "../api";
import { Spinner, money } from "../ui";
import type { Listing } from "../types";

type Message = { role: "user" | "assistant"; content: string; listings?: Listing[]; error?: boolean };
type Chat = { id: string; title: string; updated_at: number; messages: Message[] };

const CHATS_KEY = "zimshop.ai.chats.v1";
const PINS_KEY = "zimshop.ai.pins.v1";

const STARTERS: { label: string; icon: LucideIcon; prompt: string }[] = [
  { label: "Wedding outfit", icon: Shirt, prompt: "Suggest an outfit for a wedding under $40 a day" },
  { label: "Find an item", icon: Search, prompt: "Red dress under $15 a day in Harare this weekend" },
  { label: "Deposits", icon: Wallet, prompt: "How does the deposit work?" },
  { label: "Returns", icon: RotateCcw, prompt: "How do I return an item?" },
  { label: "Lend & earn", icon: Tag, prompt: "How do I lend my clothes and earn?" },
  { label: "Size help", icon: Ruler, prompt: "How do I choose the right size for a dress?" },
];

const GREETING: Message = {
  role: "assistant",
  content: "Hi! I am Coral, the ZimShop AI rental assistant. I help you find outfits to rent, suggest looks for an occasion and explain how renting works in Zimbabwe.\n\nAsk me anything about renting or lending clothes. Tap Pin on any item to keep it here.",
};

function isStoredGreeting(message: Message, index: number): boolean {
  if (index !== 0 || message.role !== "assistant" || message.listings?.length) return false;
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
          <span className="price-tag">{money(listing.price_per_day)}<small>/day</small></span>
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
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ configured: boolean; provider: string } | null>(null);
  const [sideOpen, setSideOpen] = useState(false);
  const [plusOpen, setPlusOpen] = useState(false);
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
    api<{ configured: boolean; provider: string }>("/api/v1/chat/status").then(setStatus).catch(() => undefined);
  }, []);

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
  }, [messages, busy]);

  function commitChats(next: Chat[]) {
    chatsRef.current = next;
    setChats(next);
  }

  function openChat(id: string) {
    const chat = chatsRef.current.find((item) => item.id === id);
    if (!chat) return;
    if (busy) abortRef.current?.abort();
    setActiveId(id);
    activeIdRef.current = id;
    setMessages(chat.messages.length ? chat.messages : [GREETING]);
    setInput("");
    setPlusOpen(false);
    setSideOpen(false);
  }

  function startNew() {
    if (busy) abortRef.current?.abort();
    setActiveId(null);
    activeIdRef.current = null;
    setMessages([GREETING]);
    setInput("");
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

  async function send(raw: string) {
    const text = raw.trim();
    if (!text || busy) return;
    const userMessage: Message = { role: "user", content: text };
    const base = [...messages, userMessage].filter((item) => !item.error);
    const history = base.map(({ role, content }) => ({ role, content }));
    let localMessages: Message[] = [...base, { role: "assistant", content: "" }];
    setMessages(localMessages);
    setInput("");
    setPlusOpen(false);
    setSideOpen(false);
    setBusy(true);

    const existing = activeIdRef.current ? chatsRef.current.find((item) => item.id === activeIdRef.current) : null;
    const chatId = existing ? existing.id : newId();
    const title = existing ? existing.title : text.slice(0, 60);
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
        .filter((item) => item.content || (item.listings && item.listings.length > 0))
        .map((item) => (item.error ? { ...item } : item));
      const chat: Chat = { id: chatId, title, updated_at: Date.now(), messages: cleaned.length ? cleaned : [GREETING] };
      const rest = chatsRef.current.filter((item) => item.id !== chatId);
      commitChats([chat, ...rest]);
    };

    try {
      const response = await fetch(`${apiBase}/api/v1/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) throw new Error("Coral is not reachable right now.");
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() || "";
        for (const part of parts) {
          const line = part.split("\n").find((row) => row.startsWith("data:"));
          if (!line) continue;
          let event: { type?: string; text?: string; detail?: string; listings?: Listing[] };
          try {
            event = JSON.parse(line.slice(5).trim());
          } catch {
            continue;
          }
          if (event.type === "delta" && event.text) {
            answer += event.text;
            update({ content: answer });
          } else if (event.type === "listings" && event.listings) {
            update({ listings: event.listings });
          } else if (event.type === "error") {
            failed = true;
            update({ content: event.detail || "Something went wrong. Please try again.", error: true });
          }
        }
      }
      if (!answer && !failed) update({ content: "I did not get an answer. Please try again.", error: true });
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        update({ content: err instanceof Error ? err.message : "Could not reach Coral.", error: true });
      }
    } finally {
      persist();
      setBusy(false);
      abortRef.current = null;
    }
  }

  const activeChat = activeId ? chats.find((item) => item.id === activeId) : null;
  const visibleMessages = messages.filter((message, index) => !isStoredGreeting(message, index));
  const isHome = visibleMessages.length === 0 && !busy;

  function composer(variant: "home" | "dock") {
    return (
      <form className={`coral-composer ${variant}`} onSubmit={(event) => { event.preventDefault(); void send(input); }}>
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
          placeholder="Ask Coral about outfits, sizes, deposits or lending…"
          aria-label="Message Coral"
          maxLength={1000}
        />
        <div className="coral-composer-bottom">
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
                {STARTERS.slice(0, 4).map((item) => {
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
          <span className="coral-composer-hint">Enter to send</span>
          <button type="submit" className="coral-send" disabled={busy || !input.trim()} aria-label="Send message">
            <ArrowUp size={19} />
          </button>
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
                <img src="/favicon-192.png" alt="" className="coral-hero-logo" />
                <h1 className="coral-hello">Hi, I&apos;m <em>Coral</em></h1>
                <p className="coral-hello-sub">Your ZimShop AI rental assistant. Ask me to find an outfit, explain a rule, or help you lend.</p>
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
                      <div className="coral-msg-text">
                        {message.content || (busy && index === visibleMessages.length - 1 ? <span className="typing"><i /><i /><i /></span> : "")}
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
                {busy && <Spinner />}
                {status && !status.configured && (
                  <p className="coral-note">Basic mode: the full AI model is not connected yet.</p>
                )}
                <p className="coral-foot-note">Coral can make mistakes. Check prices, stock and delivery with the seller. Book directly with the owner on WhatsApp or by phone. ZimShop AI takes no payments.</p>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
