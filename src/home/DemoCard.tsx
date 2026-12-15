import { useState } from "react";
import { BadgeCheck, Bookmark, Heart, MessageCircle, MoreHorizontal, Share2, Sparkles } from "lucide-react";
import { DEMO_POSTS } from "./demo";
import { askQuestion } from "./ask";

type DemoPost = (typeof DEMO_POSTS)[number];

export function DemoCard({ post, following, liked, saved, onFollow, onLike, onSave, onShare }: {
  post: DemoPost;
  following: boolean;
  liked: boolean;
  saved: boolean;
  onFollow: () => void;
  onLike: () => void;
  onSave: () => void;
  onShare: () => void;
}) {
  const [openComments, setOpenComments] = useState(false);
  const likes = post.likes + (liked ? 1 : 0);

  return (
    <article className="home-post">
      <header className="post-head">
        <span className="post-avatar">
          {post.avatar
            ? <img src={post.avatar} alt={`${post.shop} profile photo`} loading="eager" decoding="async" />
            : post.shop.slice(0, 1).toUpperCase()}
        </span>
        <div className="post-who">
          <strong>{post.shop}{post.verified && <BadgeCheck className="tick" size={15} />}</strong>
          <p>{post.at} · {post.town} · <span className="demo-chip">Demo</span></p>
        </div>
        <button className={`post-follow ${following ? "on" : ""}`} type="button" onClick={onFollow}>
          {following ? "Following" : "Follow"}
        </button>
        <button className="icon-button" type="button" aria-label="Share this post" onClick={onShare}>
          <MoreHorizontal size={18} />
        </button>
      </header>

      <div className="post-media demo-art">
        <img src={post.art.url} alt={`${post.shop} demo photo`} loading="eager" decoding="async" />
        <span className="demo-art-note">Demo photo</span>
        <span className="post-price">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
            <path d="M6 8h12l-1 12H7L6 8Z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" />
          </svg>
          {post.price}
        </span>
      </div>

      <div className="post-actions">
        <button type="button" className={`post-action ${liked ? "liked" : ""}`} onClick={onLike}
          aria-label={liked ? "Remove your like" : "Like this post"}>
          <Heart size={21} fill={liked ? "currentColor" : "none"} /> {likes}
        </button>
        <button type="button" className="post-action" onClick={() => setOpenComments((value) => !value)}>
          <MessageCircle size={21} /> {post.comments.length}
        </button>
        <button type="button" className="post-action" onClick={onShare} aria-label="Share">
          <Share2 size={20} />
        </button>
        <button type="button" className={`post-action post-save ${saved ? "on" : ""}`} onClick={onSave}
          aria-label={saved ? "Remove from your list" : "Save this post"}>
          <Bookmark size={21} fill={saved ? "currentColor" : "none"} />
        </button>
      </div>

      <p className="post-body"><b>{post.shop}</b> {post.caption}</p>
      <p className="post-tags">{post.tags.join(" ")}</p>

      {openComments && (
        <ul className="post-comments">
          {post.comments.map((comment, index) => (
            <li key={index}><b>{comment.author}</b> {comment.body}</li>
          ))}
          <li className="post-comments-note">Comments on a demo post are examples.</li>
        </ul>
      )}

      <a className="post-order" href="#/chat"
        onClick={(event) => { event.preventDefault(); askQuestion(post.ask); }}>
        <Sparkles size={16} /> Ask ZimShop AI to find this
        <span aria-hidden="true">›</span>
      </a>
    </article>
  );
}
