import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, Menu, Square, Store } from "lucide-react";
import { apiBase, type ChatStatus } from "./api";
import { MessageItem } from "./MessageItem";
import { Sidebar } from "./Sidebar";
import {
  THEME_KEY, logo, loadConversations, suggestions, titleFrom, uid,
  type Conversation, type Message,
} from "./chat";

export default function App() {
  const [conversations, setConversations] = useState<Conversation[]>(() => loadConversations());
  const [activeId, setActiveId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<ChatStatus | null>(null);
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "dark" || saved === "light") return saved;
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  });
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const active = conversations.find((item) => item.id === activeId) ?? null;

  useEffect(() => {
    localStorage.setItem("zimshop.chat.v2", JSON.stringify(conversations));
  }, [conversations]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    const ask = new URLSearchParams(window.location.search).get("ask");
    if (!ask) return;
    setInput(ask.slice(0, 600));
    window.history.replaceState(null, "", window.location.pathname);
    textareaRef.current?.focus();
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

  async function send(rawText: string) {
    const text = rawText.trim();
    if (!text || busy) return;

    const now = Date.now();
    const conversationId = activeId ?? uid();
    const userMessage: Message = { id: uid(), role: "user", content: text };
    const assistantMessage: Message = { id: uid(), role: "assistant", content: "" };

    const existing = conversations.find((item) => item.id === conversationId);
    const previous = existing ? existing.messages : [];
    const history = [...previous, userMessage].map(({ role, content }) => ({ role, content }));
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

    const controller = new AbortController();
    abortRef.current = controller;
    let received = "";

    try {
      const response = await fetch(`${apiBase}/api/v1/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history }),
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
            const payload = line.slice(5).trim();
            if (!payload) continue;
            try {
              const event = JSON.parse(payload) as { type: string; text?: string; detail?: string };
              if (event.type === "delta" && event.text) {
                received += event.text;
                const chunk = event.text;
                updateMessage(conversationId, assistantMessage.id, (message) => ({
                  ...message, content: message.content + chunk,
                }));
              } else if (event.type === "error") {
                throw new Error(event.detail || "The answer stopped early.");
              }
            } catch (error) {
              if (error instanceof Error && error.message === "The answer stopped early.") throw error;
            }
          }
          split = buffer.indexOf("\n\n");
        }
      }

      if (!received.trim()) {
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
    }
  }

  function newChat() {
    abortRef.current?.abort();
    setActiveId(null);
    setInput("");
    setSidebarOpen(false);
    textareaRef.current?.focus();
  }

  function deleteChat(id: string) {
    setConversations((current) => current.filter((item) => item.id !== id));
    if (id === activeId) setActiveId(null);
  }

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
            <Menu size={20} />
          </button>
          <span className="topbar-title">ZimShop AI</span>
          <span className="topbar-spacer" />
          {status && !status.configured &&
            <span className="status-pill warn" title="Add an AI key on the server to answer questions.">
              AI not connected
            </span>}
          <a className="topbar-link" href="/alba-express/">
            <Store size={15} /> <span className="topbar-link-label">Alba Express</span>
          </a>
        </header>

        <div className="thread">
          {!active || active.messages.length === 0 ? (
            <section className="empty">
              <img src={logo} alt="" className="empty-logo" />
              <h1>What can I help with?</h1>
              <p>Ask about a product, a customer message, a price or your business.</p>
              <div className="suggestions">
                {suggestions.map((suggestion) => (
                  <button key={suggestion} type="button" onClick={() => void send(suggestion)}>
                    {suggestion}
                  </button>
                ))}
              </div>
            </section>
          ) : (
            <div className="messages">
              {active.messages.map((message) => <MessageItem key={message.id} message={message} />)}
              <div ref={bottomRef} />
            </div>
          )}
        </div>

        <div className="composer-wrap">
          <form className={`composer ${busy ? "busy" : ""}`}
            onSubmit={(event) => { event.preventDefault(); void send(input); }}>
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
              placeholder="Message ZimShop AI"
              aria-label="Message ZimShop AI"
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
