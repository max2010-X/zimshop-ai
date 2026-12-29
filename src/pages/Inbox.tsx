import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Flag, ImagePlus, Send } from "lucide-react";
import { api, photoUrl, uploadPhoto } from "../api";
import { useAuth } from "../auth";
import { Empty, Spinner } from "../ui";
import { ReportBox } from "../report";
import type { ChatMessage, Conversation } from "../types";

function clock(value: string): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function dayLabel(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString([], { day: "numeric", month: "short", year: date.getFullYear() === today.getFullYear() ? undefined : "numeric" });
}

function summary(item: Conversation): string {
  return item.last_message || "Say hello";
}

export function Inbox({ conversationId }: { conversationId: string }) {
  const { account, openAuth } = useAuth();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [active, setActive] = useState<Conversation | null>(null);
  const [loading, setLoading] = useState(true);
  const [threadLoading, setThreadLoading] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reportMessage, setReportMessage] = useState("");
  const [reportOther, setReportOther] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const nearBottom = useRef(true);
  const lastCount = useRef(0);

  const loadList = useCallback(async (silent = false) => {
    if (!account) return;
    if (!silent) setLoading(true);
    try {
      const data = await api<{ conversations: Conversation[] }>("/api/conversations");
      setConversations(data.conversations);
    } catch (err) {
      if (!silent) setError(err instanceof Error ? err.message : "Could not load messages.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [account]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const loadThread = useCallback(async (silent = false) => {
    if (!account || !conversationId) {
      setMessages([]);
      setActive(null);
      return;
    }
    if (!silent) {
      setThreadLoading(true);
      setError("");
      setReportMessage("");
      setReportOther(false);
    }
    try {
      const data = await api<{ conversation: Conversation; messages: ChatMessage[] }>(`/api/conversations/${conversationId}/messages`);
      setActive(data.conversation);
      setMessages((current) => {
        const local = current.filter((item) => item.pending || item.failed);
        const server = data.messages;
        const ids = new Set(server.map((item) => item.id));
        const unsent = local.filter((item) => !ids.has(item.id));
        return [...server, ...unsent];
      });
      setConversations((items) => items.map((item) => (item.id === conversationId ? { ...item, unread: 0 } : item)));
    } catch (err) {
      if (!silent) setError(err instanceof Error ? err.message : "Could not open that chat.");
    } finally {
      if (!silent) setThreadLoading(false);
    }
  }, [account, conversationId]);

  useEffect(() => {
    lastCount.current = 0;
    nearBottom.current = true;
    void loadThread();
  }, [loadThread]);

  /* Live refresh like Messenger: new messages and new chats show without reloading. */
  useEffect(() => {
    if (!account) return;
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      void loadThread(true);
      void loadList(true);
    };
    const timer = window.setInterval(tick, 4000);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [account, loadThread, loadList]);

  useEffect(() => {
    if (messages.length > lastCount.current && (nearBottom.current || messages[messages.length - 1]?.sender_key === account?.key)) {
      endRef.current?.scrollIntoView({ behavior: lastCount.current === 0 ? "auto" : "smooth" });
    }
    lastCount.current = messages.length;
  }, [messages, account]);

  function onScroll() {
    const el = bodyRef.current;
    if (!el) return;
    nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
  }

  async function send(image?: string) {
    if (!account || !conversationId) return;
    const body = text.trim();
    if (!body && !image) return;
    const tempId = `local-${Date.now()}`;
    const optimistic: ChatMessage = {
      id: tempId, sender_key: account.key, body, image_url: image || null,
      created_at: new Date().toISOString(), read_at: null, pending: true,
    };
    setMessages((items) => [...items, optimistic]);
    setText("");
    nearBottom.current = true;
    setBusy(true);
    setError("");
    try {
      const res = await api<{ message: ChatMessage }>(`/api/conversations/${conversationId}/messages`, {
        body: { body, image_url: image || null },
      });
      setMessages((items) => items.map((item) => (item.id === tempId ? res.message : item)));
      void loadList(true);
    } catch (err) {
      setMessages((items) => items.map((item) => (item.id === tempId ? { ...item, pending: false, failed: true } : item)));
      if (body && !text) setText(body);
      setError(err instanceof Error ? err.message : "Message did not send.");
    } finally {
      setBusy(false);
    }
  }

  async function sendPhoto(file: File) {
    if (!account) return;
    setBusy(true);
    setError("");
    try {
      const url = await uploadPhoto(file, "photo");
      await send(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Photo did not upload.");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  if (!account) {
    return (
      <div className="wrap signin-page">
        <Empty title="Sign in to see your messages" text="Chat with owners and renters about bookings, sizes and delivery.">
          <button className="btn btn-dark" onClick={() => openAuth("login")}>Sign in</button>
        </Empty>
      </div>
    );
  }

  let lastDay = "";

  return (
    <div className="wrap inbox-page">
      <div className="page-head">
        <span className="eyebrow">Inbox</span>
        <h1 className="display">Chats</h1>
      </div>
      {error && <p className="error">{error}</p>}
      <div className={conversationId ? "inbox-layout thread-open" : "inbox-layout"}>
        <aside className="conv-list">
          {loading ? <Spinner /> : conversations.length === 0 ? (
            <Empty title="No chats yet" text="Open any rental and tap Message to start a chat with the owner." />
          ) : conversations.map((item) => (
            <a key={item.id} className={item.id === conversationId ? "conv active" : "conv"} href={`#/inbox/${item.id}`}>
              {item.listing_photo ? <img className="conv-photo" src={photoUrl(item.listing_photo)} alt="" /> : <span className="conv-photo fallback">{item.other.name.slice(0, 1)}</span>}
              <div className="conv-text">
                <b>{item.other.name}</b>
                <span className="small muted">{item.listing_title || "General chat"}</span>
                <span className={item.unread > 0 ? "small conv-last unread-text" : "small conv-last"}>{summary(item)}</span>
              </div>
              <div className="conv-side">
                {item.last_at && <span className="tiny muted">{clock(item.last_at)}</span>}
                {item.unread > 0 && <span className="unread">{item.unread}</span>}
              </div>
            </a>
          ))}
        </aside>

        <section className="thread">
          {!conversationId ? (
            <Empty title="Pick a chat" text="Your conversations with owners and renters show on the left." />
          ) : threadLoading && messages.length === 0 ? <Spinner /> : (
            <>
              <div className="thread-head">
                <a className="icon-btn mobile-only" href="#/inbox" aria-label="Back"><ArrowLeft size={18} /></a>
                {active && (
                  <>
                    {active.other.avatar_url
                      ? <img className="avatar sm" src={photoUrl(active.other.avatar_url)} alt="" />
                      : <span className="avatar-letter sm">{active.other.name.slice(0, 1).toUpperCase()}</span>}
                    <b>{active.other.name}</b>
                    <span className="small muted">{active.listing_title}</span>
                    {active.booking_id && (
                      <a className="chip" href="#/dashboard?tab=requests">Rental {active.booking_status ? active.booking_status.replace(/_/g, " ") : "linked"}{active.booking_dates ? ` · ${active.booking_dates}` : ""}</a>
                    )}
                    <button type="button" className="btn btn-ghost btn-sm danger" onClick={() => { setReportOther((value) => !value); setReportMessage(""); }}><Flag size={14} /> Report {active.other.name}</button>
                  </>
                )}
              </div>
              <div className="thread-body" ref={bodyRef} onScroll={onScroll}>
                {messages.length === 0 && <p className="small muted center">Say hello. Ask about dates, size or delivery.</p>}
                {messages.map((message) => {
                  const mine = message.mine ?? (message.sender_key === account.key);
                  const day = dayLabel(message.created_at);
                  const showDay = day && day !== lastDay;
                  if (showDay) lastDay = day;
                  return (
                    <div key={message.id} className="bubble-row">
                      {showDay && <div className="day-sep"><span>{day}</span></div>}
                      <div className={mine ? "bubble mine" : "bubble"}>
                        {message.image_url && <img src={photoUrl(message.image_url)} alt="Shared photo" loading="lazy" />}
                        {message.body && <span>{message.body}</span>}
                        <span className="bubble-meta">
                          {clock(message.created_at)}
                          {mine && (
                            message.failed ? " · Not sent"
                              : message.pending ? " · Sending…"
                              : message.read_at ? " · Seen" : " · Sent"
                          )}
                        </span>
                        {!mine && !message.pending && (
                          <button type="button" className="bubble-report" onClick={() => { setReportMessage(message.id); setReportOther(false); }} aria-label="Report this message"><Flag size={12} /> Report</button>
                        )}
                      </div>
                    </div>
                  );
                })}
                <div ref={endRef} />
              </div>
              {(reportMessage || reportOther) && (
                <div className="thread-report">
                  {reportMessage && <ReportBox messageId={reportMessage} title="Report this message" onCancel={() => setReportMessage("")} onDone={() => setReportMessage("")} />}
                  {reportOther && active && <ReportBox reportedKey={active.other.key} title={`Report ${active.other.name}`} onCancel={() => setReportOther(false)} onDone={() => setReportOther(false)} />}
                </div>
              )}
              <form className="thread-input" onSubmit={(event) => { event.preventDefault(); void send(); }}>
                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) void sendPhoto(file); }} />
                <button type="button" className="icon-btn" onClick={() => fileRef.current?.click()} disabled={busy} aria-label="Send photo"><ImagePlus size={19} /></button>
                <input value={text} onChange={(event) => setText(event.target.value)} placeholder="Type a message..." aria-label="Message" maxLength={2000} />
                <button className="round-btn like sm" disabled={busy || !text.trim()} aria-label="Send"><Send size={16} /></button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
