import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowUp, MessageSquare, Pin, PinOff, Plus, Sparkles, Trash2 } from "lucide-react";
import { api, apiBase, photoUrl } from "../api";
import { Spinner, money } from "../ui";
import type { Listing } from "../types";

type Message = { role: "user" | "assistant"; content: string; listings?: Listing[]; error?: boolean };
type Chat = { id: string; title: string; updated_at: number; messages: Message[] };

const CHATS_KEY = "zimshop.ai.chats.v1";
const PINS_KEY = "zimshop.ai.pins.v1";

const PROMPTS = [
  "How does the deposit work?",
  "Suggest an outfit for a wedding under $40 a day",
  "How do I return an item?",
  "Red dress under $15 a day in Harare this weekend",
  "How do I lend my clothes and earn?",
];

const GREETING: Message = {
  role: "assistant",
  content: "Hi! I am ZimShop AI. I help you find outfits to rent, suggest looks for an occasion and explain how renting works in Zimbabwe.\n\nAsk me anything about renting or lending clothes. Tap Pin on any item to keep it here.",
};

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

function chatPreview(chat: Chat): string {
  const last = [...chat.messages].reverse().find((item) => item.content);
  return (last?.content || "No messages yet").replace(/\s+/g, " ").slice(0, 90);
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
  const [screen, setScreen] = useState<"recents" | "chat">("recents");
  const [chats, setChats] = useState<Chat[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([GREETING]);
  const [pins, setPins] = useState<Listing[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ configured: boolean; provider: string } | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const chatsRef = useRef<Chat[]>([]);
  const activeIdRef = useRef<string | null>(null);

  useEffect(() => {
    const stored = loadChats();
    const storedPins = loadPins();
    chatsRef.current = stored;
    setChats(stored);
    setPins(storedPins);
    if (stored.length > 0) {
      setScreen("recents");
    } else {
      setScreen("chat");
      setActiveId(null);
      activeIdRef.current = null;
      setMessages([GREETING]);
    }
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
    if (screen === "chat") bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, screen]);

  function commitChats(next: Chat[]) {
    chatsRef.current = next;
    setChats(next);
  }

  function openChat(id: string) {
    const chat = chatsRef.current.find((item) => item.id === id);
    if (!chat) return;
    setActiveId(id);
    activeIdRef.current = id;
    setMessages(chat.messages.length ? chat.messages : [GREETING]);
    setScreen("chat");
    setInput("");
  }

  function startNew() {
    if (busy) abortRef.current?.abort();
    setActiveId(null);
    activeIdRef.current = null;
    setMessages([GREETING]);
    setScreen("chat");
    setInput("");
  }

  function backToRecents() {
    if (busy) abortRef.current?.abort();
    setScreen("recents");
    setActiveId(null);
    activeIdRef.current = null;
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
    setBusy(true);
    setScreen("chat");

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
      if (!response.ok || !response.body) throw new Error("The assistant is not reachable right now.");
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
        update({ content: err instanceof Error ? err.message : "Could not reach the assistant.", error: true });
      }
    } finally {
      persist();
      setBusy(false);
      abortRef.current = null;
    }
  }

  const activeChat = activeId ? chats.find((item) => item.id === activeId) : null;

  const pinnedStrip = pins.length > 0 && (
    <section className="ai-pins">
      <div className="row between">
        <span className="eyebrow"><Pin size={13} /> Pinned items ({pins.length})</span>
      </div>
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

  if (screen === "recents") {
    return (
      <div className="wrap assistant-page">
        <div className="page-head row between wrap-row">
          <div>
            <span className="eyebrow"><Sparkles size={14} /> ZimShop AI</span>
            <h1 className="display">Recent chats</h1>
            <p className="muted">Open a chat to continue where you stopped. Delete the ones you do not need. Pin items you like to keep them close.</p>
          </div>
          <button className="btn btn-dark" onClick={startNew}><Plus size={17} /> New chat</button>
        </div>

        {pinnedStrip}

        {chats.length === 0 ? (
          <div className="empty">
            <div className="empty-mark" aria-hidden="true">✦</div>
            <h3 className="display">No chats yet</h3>
            <p className="muted">Start a chat and ask about outfits, sizes, deposits or returns.</p>
            <button className="btn btn-dark" onClick={startNew}><Plus size={17} /> Start a chat</button>
          </div>
        ) : (
          <div className="ai-history">
            {chats.map((chat) => (
              <div className="ai-chat-row" key={chat.id}>
                <button type="button" className="ai-chat-open" onClick={() => openChat(chat.id)}>
                  <span className="ai-chat-icon"><MessageSquare size={18} /></span>
                  <span className="ai-chat-text">
                    <b>{chat.title}</b>
                    <span className="small muted">{chatPreview(chat)}</span>
                  </span>
                  <span className="tiny muted ai-chat-time">{timeLabel(chat.updated_at)}</span>
                </button>
                <button type="button" className="icon-btn danger" onClick={() => deleteChat(chat.id)} aria-label={`Delete chat ${chat.title}`}><Trash2 size={17} /></button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="wrap assistant-page">
      <div className="page-head row between wrap-row">
        <div>
          <span className="eyebrow"><Sparkles size={14} /> ZimShop AI</span>
          <h1 className="display">{activeChat ? activeChat.title : "New chat"}</h1>
          <p className="muted">
            Rental rules, outfit ideas and real items. {status && !status.configured ? "The full AI model is not connected yet, so I answer with the rental rules and real search results." : ""}
          </p>
        </div>
        <div className="row">
          <button className="btn btn-ghost" onClick={backToRecents}><ArrowLeft size={16} /> Recent chats</button>
          <button className="btn btn-dark" onClick={startNew}><Plus size={17} /> New chat</button>
        </div>
      </div>

      {pinnedStrip}

      <div className="chat-box">
        <div className="chat-scroll">
          {messages.map((message, index) => (
            <div key={index} className={`msg ${message.role}${message.error ? " error" : ""}`}>
              {message.role === "assistant" && <span className="msg-mark"><Sparkles size={15} /></span>}
              <div className="msg-body">
                <div className="msg-text">{message.content || (busy && index === messages.length - 1 ? <span className="typing"><i /><i /><i /></span> : "")}</div>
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
        {messages.length <= 1 && (
          <div className="chips chat-prompts">
            {PROMPTS.map((prompt) => <button key={prompt} className="chip" onClick={() => void send(prompt)}>{prompt}</button>)}
          </div>
        )}
        <form className="chat-input" onSubmit={(event) => { event.preventDefault(); void send(input); }}>
          <input value={input} onChange={(event) => setInput(event.target.value)} placeholder="Ask about renting, sizes, deposits, outfits..." aria-label="Message ZimShop AI" maxLength={1000} />
          <button className="round-btn like" disabled={busy || !input.trim()} aria-label="Send"><ArrowUp size={20} /></button>
        </form>
        {busy && <div className="chat-thinking"><Spinner /></div>}
      </div>
      <p className="tiny muted center">ZimShop AI cannot take payments, approve bookings or change a booking. Open Bookings to see real status.</p>
    </div>
  );
}
