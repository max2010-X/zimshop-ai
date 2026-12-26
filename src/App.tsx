import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUp, ArrowUpRight, Fingerprint, Menu, Paperclip, Square, X } from "lucide-react";
import { apiBase, type ChatStatus } from "./api";
import { MessageItem } from "./MessageItem";
import { Sidebar } from "./Sidebar";
import { Feed } from "./workspace/Feed";
import { MyOrders } from "./workspace/MyOrders";
import { MyProducts } from "./workspace/MyProducts";
import { MyShop } from "./workspace/MyShop";
import { ASK_EVENT, takeAsk } from "./home/ask";
import {
  THEME_KEY, loadConversations, loadOrders, loadShop, saveOrders, saveShop,
  suggestions, titleFrom, uid,
  type Conversation, type Listing, type Message, type Order, type Product,
} from "./chat";

const readView = (): string => window.location.hash.replace(/^#\/?/, "").replace(/\/$/, "");

type ProductEvent = { type: string; products?: Product[] };
type DoneEvent = { type: string; provider?: string; listing?: Listing | null };

export default function App() {
  const [conversations, setConversations] = useState<Conversation[]>(() => loadConversations());
  const [activeId, setActiveId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<ChatStatus | null>(null);
  const [listing, setListing] = useState<Listing | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoName, setPhotoName] = useState("");
  const [uploading, setUploading] = useState(false);
  const [shopProducts, setShopProducts] = useState<Product[]>(() => loadShop());
  const [orders, setOrders] = useState<Order[]>(() => loadOrders());
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === "light" ? "light" : "dark";
  });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [view, setView] = useState<string>(() => readView());

  const abortRef = useRef<AbortController | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const active = conversations.find((item) => item.id === activeId) ?? null;

  useEffect(() => {
    localStorage.setItem("zimshop.chat.v2", JSON.stringify(conversations));
  }, [conversations]);

  useEffect(() => {
    const onHash = () => setView(readView());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    const startAsk = (text: string) => {
      const clean = text.trim().slice(0, 600);
      if (clean) void send(clean, true);
    };
    const urlAsk = new URLSearchParams(window.location.search).get("ask");
    if (urlAsk) {
      window.history.replaceState(null, "", window.location.pathname);
      startAsk(urlAsk);
    } else {
      startAsk(takeAsk());
    }
    const onAsk = () => startAsk(takeAsk());
    window.addEventListener(ASK_EVENT, onAsk);
    return () => window.removeEventListener(ASK_EVENT, onAsk);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetch(`${apiBase}/api/v1/chat/status`)
      .then((response) => (response.ok ? response.json() : null))
      .then((body: ChatStatus | null) => {
        if (!cancelled && body) setStatus(body);
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [active?.messages, busy]);

  useEffect(() => {
    const area = textareaRef.current;
    if (!area) return;
    area.style.height = "auto";
    area.style.height = `${Math.min(area.scrollHeight, 220)}px`;
  }, [input]);

  const updateMessage = useCallback(
    (conversationId: string, messageId: string, update: (message: Message) => Message) => {
      setConversations((current) =>
        current.map((conversation) =>
          conversation.id === conversationId
            ? {
                ...conversation,
                messages: conversation.messages.map((message) =>
                  message.id === messageId ? update(message) : message),
              }
            : conversation));
    },
    [],
  );

  function rememberProduct(product: Product) {
    if (!product.id) return;
    setOrders((current) => {
      if (current.some((order) => order.id === product.id)) return current;
      const next = [
        { id: product.id, name: product.name, price: product.price, town: product.town, seller: product.seller, at: Date.now() },
        ...current,
      ];
      saveOrders(next);
      return next;
    });
  }

  async function uploadPhoto(file: File) {
    if (busy || uploading) return;

    setUploading(true);
    try {
      const body = new FormData();
      body.append("image", file);
      const response = await fetch(`${apiBase}/api/v1/chat/photo`, { method: "POST", body });
      if (!response.ok) throw new Error("upload failed");
      const data = (await response.json()) as { url: string };
      setPhotoUrl(`${apiBase}${data.url}`);
      setPhotoName(file.name.slice(0, 40));
    } catch {
      setPhotoUrl(null);
      setPhotoName("");
      window.alert("That photo did not upload. Use a JPEG, PNG or WebP under 5 MB.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function send(rawText: string, startFresh = false) {
    const text = rawText.trim();
    if (!text || busy) return;

    const now = Date.now();
    const conversationId = startFresh ? uid() : activeId ?? uid();
    const userMessage: Message = { id: uid(), role: "user", content: text };
    const assistantMessage: Message = { id: uid(), role: "assistant", content: "" };

    const existing = conversations.find((item) => item.id === conversationId);
    const previous = existing ? existing.messages : [];
    const history = [...previous, userMessage]
      .filter((message) => !message.error)
      .map(({ role, content }) => ({ role, content }));
    const next: Conversation = existing
      ? { ...existing, messages: [...previous, userMessage, assistantMessage], updatedAt: now }
      : {
          id: conversationId,
          title: titleFrom(text),
          createdAt: now,
          updatedAt: now,
          messages: [userMessage, assistantMessage],
        };
    setConversations((current) => [next, ...current.filter((item) => item.id !== conversationId)]);
    setActiveId(conversationId);
    setInput("");
    setBusy(true);
    setSidebarOpen(false);

    const payload = {
      messages: history,
      listing: startFresh ? null : listing,
      photo_url: startFresh ? null : photoUrl,
      my_products: shopProducts.map((product) => product.id),
      orders,
    };

    const controller = new AbortController();
    abortRef.current = controller;
    let received = "";
    const cards: Product[] = [];

    try {
      const response = await fetch(`${apiBase}/api/v1/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        let detail = `The assistant is unavailable (${response.status}).`;
        try {
          const body = await response.json();
          if (body && typeof body.detail === "string") detail = body.detail;
        } catch { /* keep the status message */ }
        throw new Error(detail);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let split = buffer.indexOf("\n\n");
        while (split !== -1) {
          const block = buffer.slice(0, split);
          buffer = buffer.slice(split + 2);
          for (const line of block.split("\n")) {
            if (!line.startsWith("data:")) continue;
            const raw = line.slice(5).trim();
            if (!raw) continue;
            let event: ProductEvent & DoneEvent;
            try {
              event = JSON.parse(raw) as ProductEvent & DoneEvent;
            } catch {
              continue;
            }
            if (event.type === "delta" && typeof (event as { text?: string }).text === "string") {
              const chunk = (event as unknown as { text: string }).text;
              received += chunk;
              updateMessage(conversationId, assistantMessage.id, (message) => ({
                ...message, content: message.content + chunk,
              }));
            } else if (event.type === "products" && Array.isArray(event.products)) {
              cards.push(...event.products);
              const incoming = event.products;
              updateMessage(conversationId, assistantMessage.id, (message) => ({
                ...message, products: [...(message.products ?? []), ...incoming],
              }));
            } else if (event.type === "done") {
              if (event.listing !== undefined) {
                setListing(event.listing && event.listing.step ? event.listing : null);
              }
              if (received.includes("is live now")) {
                const published = cards.filter((card) => card.id);
                if (published.length) {
                  setShopProducts((current) => {
                    const merged = [...published, ...current.filter((item) => !published.some((card) => card.id === item.id))];
                    saveShop(merged);
                    return merged;
                  });
                }
              }
            } else if (event.type === "error") {
              const detail = (event as unknown as { detail?: string }).detail;
              throw new Error(detail || "The answer stopped early.");
            }
          }
          split = buffer.indexOf("\n\n");
        }
      }

      if (!received.trim() && cards.length === 0) {
        updateMessage(conversationId, assistantMessage.id, (message) => ({
          ...message,
          content: "The assistant returned an empty answer. Please try again.",
          error: true,
        }));
      }
    } catch (error) {
      const aborted = error instanceof DOMException && error.name === "AbortError";
      const detail = aborted
        ? "_Stopped._"
        : error instanceof Error
          ? error.message
          : "Something went wrong. Please try again.";
      updateMessage(conversationId, assistantMessage.id, (message) => ({
        ...message,
        content: message.content ? `${message.content}\n\n_${detail}_` : detail,
        error: true,
      }));
    } finally {
      abortRef.current = null;
      setBusy(false);
      setPhotoUrl(null);
      setPhotoName("");
    }
  }

  function newChat() {
    abortRef.current?.abort();
    setActiveId(null);
    setInput("");
    setListing(null);
    setPhotoUrl(null);
    setPhotoName("");
    setSidebarOpen(false);
    textareaRef.current?.focus();
  }

  function deleteChat(id: string) {
    setConversations((current) => current.filter((item) => item.id !== id));
    if (id === activeId) setActiveId(null);
  }

  if (view === "shop") return <MyShop />;
  if (view === "products") return <MyProducts />;
  if (view === "orders") return <MyOrders />;
  if (view === "feed") return <Feed />;

  return (
    <div className="app">
      <Sidebar
        open={sidebarOpen}
        conversations={conversations}
        activeId={activeId}
        theme={theme}
        onClose={() => setSidebarOpen(false)}
        onNewChat={newChat}
        onSelect={(id) => { setActiveId(id); setSidebarOpen(false); }}
        onDelete={deleteChat}
        onToggleTheme={() => setTheme(theme === "dark" ? "light" : "dark")}
      />

      {sidebarOpen &&
        <button className="scrim" type="button" aria-label="Close menu" onClick={() => setSidebarOpen(false)} />}

      <main className="main">
        <header className="topbar">
          <button className="icon-button menu-button" type="button" aria-label="Open menu"
            onClick={() => setSidebarOpen(true)}>
            <Menu size={22} />
          </button>
          <span className="topbar-title">ZimShop AI</span>
          <a className="topbar-mobile-brand" href="#/" aria-label="ZimShop AI">
            <span className="brand-mark"><Fingerprint size={18} strokeWidth={2.6} /></span>
            <span className="brand-word">ZimShop<i>.</i></span>
          </a>
          <span className="topbar-spacer" />
          {status && !status.configured &&
            <span className="status-pill warn" title="Shop search and listings work. Add an AI key for open questions.">
              AI key not set
            </span>}
          <a className="topbar-link" href="#/orders">
            <span className="topbar-link-label">My Orders</span>
          </a>
        </header>

        <div className="thread">
          {!active || active.messages.length === 0 ? (
            <section className="empty">
              <p className="eye">Real people. Real shops. Real stock.</p>
              <h1 className="display">Find it.<br />Sell it.<br /><span className="lime">Get paid.</span></h1>
              <p className="empty-lead">
                Ask in plain words. Get real prices from real shops in Zimbabwe. <span className="lime">No forms. Just talk.</span>
              </p>
              <p className="empty-copy">
                Search what buyers want, list your own products in minutes, and run every order from one place.
              </p>
              <div className="hero-actions">
                <button className="btn" type="button" onClick={() => void send("I want to buy")}>
                  <span>I want to buy</span>
                  <ArrowUpRight size={18} />
                </button>
                <button className="btn ghost" type="button" onClick={() => void send("I want to sell")}>
                  <span>I want to sell</span>
                  <ArrowRight size={18} />
                </button>
              </div>
              <div className="suggestions">
                {suggestions.map((suggestion) => (
                  <button key={suggestion} type="button" onClick={() => void send(suggestion)}>
                    <span>{suggestion}</span>
                    <ArrowUpRight size={17} />
                  </button>
                ))}
              </div>
            </section>
          ) : (
            <div className="messages">
              {active.messages.map((message) => (
                <MessageItem key={message.id} message={message} onProductOpen={rememberProduct} />
              ))}
              <div ref={bottomRef} />
            </div>
          )}
        </div>

        <div className="composer-wrap">
          {photoUrl && (
            <div className="photo-chip">
              <img src={photoUrl} alt="" />
              <span>{photoName || "Photo ready"}</span>
              <button type="button" aria-label="Remove photo"
                onClick={() => { setPhotoUrl(null); setPhotoName(""); }}>
                <X size={13} />
              </button>
            </div>
          )}

          <form className={`composer ${busy ? "busy" : ""}`}
            onSubmit={(event) => { event.preventDefault(); void send(input); }}>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void uploadPhoto(file);
              }} />
            <button className="attach" type="button" aria-label="Add a product photo"
              disabled={uploading || busy}
              onClick={() => fileRef.current?.click()}>
              <Paperclip size={17} />
            </button>
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void send(input);
                }
              }}
              rows={1}
              placeholder="Ask ZimShop AI..."
              aria-label="Ask ZimShop AI"
              maxLength={8000}
            />
            {busy ? (
              <button className="send stop" type="button" onClick={() => abortRef.current?.abort()} aria-label="Stop">
                <Square size={14} fill="currentColor" />
              </button>
            ) : (
              <button className="send" type="submit" disabled={!input.trim()} aria-label="Send">
                <ArrowUp size={18} />
              </button>
            )}
          </form>
          <p className="composer-note">
            ZimShop AI can make mistakes. Check prices, stock and delivery with the seller.
          </p>
        </div>
      </main>
    </div>
  );
}
