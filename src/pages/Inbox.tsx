import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Flag, ImagePlus, Send } from "lucide-react";
import { api, photoUrl, uploadPhoto } from "../api";
import { useAuth } from "../auth";
import { Empty, Spinner } from "../ui";
import { ReportBox } from "../report";
import type { ChatMessage, Conversation } from "../types";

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

  const loadList = useCallback(async () => {
    if (!account) return;
    setLoading(true);
    try {
      const data = await api<{ conversations: Conversation[] }>("/api/conversations");
      setConversations(data.conversations);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load messages.");
    } finally {
      setLoading(false);
    }
  }, [account]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const loadThread = useCallback(async () => {
    if (!account || !conversationId) {
      setMessages([]);
      setActive(null);
      return;
    }
    setThreadLoading(true);
    setError("");
    setReportMessage("");
    setReportOther(false);
    try {
      const data = await api<{ conversation: Conversation; messages: ChatMessage[] }>(`/api/conversations/${conversationId}/messages`);
      setActive(data.conversation);
      setMessages(data.messages);
      setConversations((items) => items.map((item) => (item.id === conversationId ? { ...item, unread: 0 } : item)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open that chat.");
    } finally {
      setThreadLoading(false);
    }
  }, [account, conversationId]);

  useEffect(() => {
    void loadThread();
  }, [loadThread]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function send(image?: string) {
    if (!account || !conversationId) return;
    const body = text.trim();
    if (!body && !image) return;
    setBusy(true);
    setError("");
    try {
      await api(`/api/conversations/${conversationId}/messages`, { body: { body, image_url: image || null } });
      setText("");
      await loadThread();
    } catch (err) {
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
                <span className="small">{item.last_message.slice(0, 48)}</span>
              </div>
              {item.unread > 0 && <span className="unread">{item.unread}</span>}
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
                    <b>{active.other.name}</b>
                    <span className="small muted">{active.listing_title}</span>
                    {active.booking_id && (
                      <a className="chip" href="#/dashboard">Rental {active.booking_status ? active.booking_status.replace(/_/g, " ") : "linked"}{active.booking_dates ? ` · ${active.booking_dates}` : ""}</a>
                    )}
                    <button type="button" className="btn btn-ghost btn-sm danger" onClick={() => { setReportOther((value) => !value); setReportMessage(""); }}><Flag size={14} /> Report {active.other.name}</button>
                  </>
                )}
              </div>
              <div className="thread-body">
                {messages.length === 0 && <p className="small muted center">Say hello. Ask about dates, size or delivery.</p>}
                {messages.map((message) => {
                  const mine = message.sender_key === account.key;
                  return (
                    <div key={message.id} className={mine ? "bubble mine" : "bubble"}>
                      {message.image_url && <img src={photoUrl(message.image_url)} alt="Shared photo" />}
                      {message.body && <span>{message.body}</span>}
                      {!mine && (
                        <button type="button" className="bubble-report" onClick={() => { setReportMessage(message.id); setReportOther(false); }} aria-label="Report this message"><Flag size={12} /> Report</button>
                      )}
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
