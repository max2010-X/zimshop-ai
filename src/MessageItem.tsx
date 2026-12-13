import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { logo, type Message } from "./chat";
import { renderMarkdown } from "./markdown";

type Props = { message: Message };

export function MessageItem({ message }: Props) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch { /* clipboard can be blocked */ }
  }

  if (message.role === "user") {
    return (
      <article className="message user">
        <div className="message-body">
          <p className="user-text">{message.content}</p>
        </div>
      </article>
    );
  }

  return (
    <article className={`message assistant ${message.error ? "has-error" : ""}`}>
      <img src={logo} alt="" className="message-avatar" />
      <div className="message-body">
        {message.content ? (
          <>
            <div className="markdown" dangerouslySetInnerHTML={{ __html: renderMarkdown(message.content) }} />
            <div className="message-tools">
              <button type="button" onClick={() => void copy()} aria-label="Copy answer">
                {copied ? <Check size={15} /> : <Copy size={15} />}
                <span>{copied ? "Copied" : "Copy"}</span>
              </button>
            </div>
          </>
        ) : (
          <div className="typing" aria-label="Thinking">
            <span /><span /><span />
          </div>
        )}
      </div>
    </article>
  );
}
