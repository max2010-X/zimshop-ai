import { useState } from "react";
import { BadgeCheck, Bookmark, Heart, Loader2, MessageCircle, MoreHorizontal, Send, Share2, Sparkles } from "lucide-react";
import { whenAgo } from "./demo";
import { askQuestion } from "./ask";
import { absolute, money, type FeedPost } from "../workspace/api";

export function RealCard({ post, following, saved, onFollow, onLike, onComment, onSave, onShare }: {
  post: FeedPost;
  following: boolean;
  saved: boolean;
  onFollow: () => void;
  onLike: () => void;
  onComment: (text: string) => Promise<void>;
  onSave: () => void;
  onShare: () => void;
}) {
  const [openComments, setOpenComments] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const shop = post.shop_name || post.author;
  const productHref = post.product ? (post.product.business_url || absolute(post.product.link)) : "";
  const productExternal = /^https?:\/\//.test(productHref);

  async function send() {
    const text = draft.trim();
    if (!text || busy) return;
    setBusy(true);
    setProblem("");
    try {
      await onComment(text);
      setDraft("");
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Could not send the comment.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="home-post">
      <header className="post-head">
        <span className="post-avatar">{post.avatar_url ? <img src={absolute(post.avatar_url)} alt="" /> : shop.slice(0, 1).toUpperCase()}</span>
        <div className="post-who">
          <strong>{shop}{post.verified && <BadgeCheck className="tick" size={15} />}</strong>
          <p>{[whenAgo(post.at), post.town].filter(Boolean).join(" · ")}</p>
        </div>
        <button className={`post-follow ${following ? "on" : ""}`} type="button" onClick={onFollow}>
          {following ? "Following" : "Follow"}
        </button>
        <button className="icon-button" type="button" aria-label="Share" onClick={onShare}>
          <MoreHorizontal size={18} />
        </button>
      </header>

      {post.body && <p className="post-body"><b>{shop}</b> {post.body}</p>}

      {post.audio_url && (
        <div className="post-audio">
          <span className="post-audio-title">{post.audio_title || "Sound"}</span>
          <audio src={absolute(post.audio_url)} controls preload="metadata" />
        </div>
      )}

      {post.media_url && (
        <div className="post-media">
          <img src={absolute(post.media_url)} alt="" loading="lazy" />
          {post.product && <span className="post-price">{money(post.product.price)}</span>}
        </div>
      )}

      <div className="post-actions">
        <button type="button" className={`post-action ${post.liked ? "liked" : ""}`} onClick={onLike}>
          <Heart size={21} fill={post.liked ? "currentColor" : "none"} /> {post.likes}
        </button>
        <button type="button" className="post-action" onClick={() => setOpenComments((value) => !value)}>
          <MessageCircle size={21} /> {post.comment_count}
        </button>
        <button type="button" className="post-action" onClick={onShare} aria-label="Share">
          <Share2 size={20} />
        </button>
        <button type="button" className={`post-action post-save ${saved ? "on" : ""}`} onClick={onSave}
          aria-label={saved ? "Remove from your list" : "Save this post"}>
          <Bookmark size={21} fill={saved ? "currentColor" : "none"} />
        </button>
      </div>

      {openComments && (
        <>
          {post.comments.length > 0 && (
            <ul className="post-comments">
              {post.comments.map((row) => (
                <li key={row.id}><b>{row.author}</b> {row.body}</li>
              ))}
            </ul>
          )}
          <form className="post-comment-form" onSubmit={(event) => { event.preventDefault(); void send(); }}>
            <input value={draft} onChange={(event) => setDraft(event.target.value)}
              placeholder="Write a comment" maxLength={400} />
            <button type="submit" className="ws-button small" disabled={busy || !draft.trim()} aria-label="Send comment">
              {busy ? <Loader2 className="spin" size={14} /> : <Send size={14} />}
            </button>
          </form>
          {problem && <p className="home-error">{problem}</p>}
        </>
      )}

      {post.product ? (
        <a className="post-order whatsapp" href={productHref}
          {...(productExternal ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
          <span className="wa-dot" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 2a10 10 0 0 0-8.6 15L2 22l5.2-1.4A10 10 0 1 0 12 2Zm0 18a8 8 0 0 1-4.1-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8 8 0 1 1 12 20Zm4.5-5.7c-.2-.1-1.4-.7-1.6-.8-.2-.1-.4-.1-.6.1l-.6.7c-.1.1-.3.2-.5.1a6.5 6.5 0 0 1-1.9-1.2 7.2 7.2 0 0 1-1.3-1.7c-.1-.2 0-.4.1-.5l.5-.6c.1-.2.1-.3 0-.5l-.7-1.6c-.2-.4-.4-.4-.6-.4h-.5c-.2 0-.4.1-.6.3-.2.3-.8.8-.8 2s.8 2.3 1 2.5a9.4 9.4 0 0 0 3.7 3.2c1.4.6 1.9.6 2.5.5.4-.1 1.3-.5 1.5-1.1.2-.5.2-1 .1-1.1 0-.1-.1-.2-.2-.3Z" />
            </svg>
          </span>
          <span>
            <b>View product · place order</b>
            <small>{post.product.name} · {money(post.product.price)} · {post.product.town || "Zimbabwe"}</small>
          </span>
          <span aria-hidden="true">›</span>
        </a>
      ) : (
        <button className="post-order" type="button"
          onClick={() => askQuestion(post.body || `Find products from ${shop}${post.town ? ` in ${post.town}` : ""}`)}>
          <Sparkles size={16} /> Ask ZimShop AI about this
          <span aria-hidden="true">›</span>
        </button>
      )}
    </article>
  );
}
