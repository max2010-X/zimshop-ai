import { useEffect, useRef, useState } from "react";
import { ArrowUp, Sparkles } from "lucide-react";
import { api, apiBase } from "../api";
import { ListingCard, Spinner } from "../ui";
import type { Listing } from "../types";

type Message = { role: "user" | "assistant"; content: string; listings?: Listing[]; error?: boolean };

const PROMPTS = [
  "How does the deposit work?",
  "Suggest an outfit for a wedding under $40 a day",
  "How do I return an item?",
  "Red dress under $15 a day in Harare this weekend",
  "How do I lend my clothes and earn?",
];

const GREETING: Message = {
  role: "assistant",
  content: "Hi! I am ZimShop AI. I help you find outfits to rent, suggest looks for an occasion and explain how renting works in Zimbabwe.\n\nAsk me anything about renting or lending clothes.",
};

export function Assistant() {
  const [messages, setMessages] = useState<Message[]>([GREETING]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ configured: boolean; provider: string } | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    api<{ configured: boolean; provider: string }>("/api/v1/chat/status").then(setStatus).catch(() => undefined);
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function send(raw: string) {
    const text = raw.trim();
    if (!text || busy) return;
    const userMessage: Message = { role: "user", content: text };
    const history = [...messages, userMessage].filter((item) => !item.error).map(({ role, content }) => ({ role, content }));
    setMessages((current) => [...current, userMessage, { role: "assistant", content: "" }]);
    setInput("");
    setBusy(true);

    const controller = new AbortController();
    abortRef.current = controller;
    let answer = "";
    let listings: Listing[] | undefined;
    let failed = false;

    const update = (patch: Partial<Message>) => {
      setMessages((current) => {
        const copy = [...current];
        const last = copy.length - 1;
        copy[last] = { ...copy[last], ...patch };
        return copy;
      });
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
            listings = event.listings;
            update({ listings });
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
      setBusy(false);
      abortRef.current = null;
    }
  }

  return (
    <div className="wrap assistant-page">
      <div className="page-head">
        <span className="eyebrow"><Sparkles size={14} /> ZimShop AI</span>
        <h1 className="display">Your rental helper</h1>
        <p className="muted">
          Rental rules, outfit ideas and real items. {status && !status.configured ? "The full AI model is not connected yet, so I answer with the rental rules and real search results." : ""}
        </p>
      </div>

      <div className="chat-box">
        <div className="chat-scroll">
          {messages.map((message, index) => (
            <div key={index} className={`msg ${message.role}${message.error ? " error" : ""}`}>
              {message.role === "assistant" && <span className="msg-mark"><Sparkles size={15} /></span>}
              <div className="msg-body">
                <div className="msg-text">{message.content || (busy && index === messages.length - 1 ? <span className="typing"><i /><i /><i /></span> : "")}</div>
                {message.listings && message.listings.length > 0 && (
                  <div className="msg-listings">
                    {message.listings.map((listing) => <ListingCard key={listing.id} listing={listing} />)}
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
