import { useEffect, useRef, useState } from "react";
import {
  BadgeCheck, Camera, Heart, ImagePlus, Loader2, Send, ShieldCheck, Trash2, TrendingUp, Users,
  Video, BarChart3,
} from "lucide-react";
import { WorkspaceShell } from "./Shell";
import {
  absolute, adminDecide, adminRequests, commentPost, createPost, deletePost, likePost, loadFeed,
  loadProducts, loadTrends, money, snapFind, uploadPhoto, when,
  type FeedMe, type FeedPost, type SnapMatch, type Trends, type Verification, type WsProduct,
} from "./api";
import "./feed.css";

type Tab = "feed" | "snapfind" | "trends" | "moderation";

const TABS: { id: Tab; label: string }[] = [
  { id: "feed", label: "Feed" },
  { id: "snapfind", label: "SnapFind" },
  { id: "trends", label: "Trends" },
  { id: "moderation", label: "Moderation" },
];

export function Feed() {
  const [tab, setTab] = useState<Tab>("feed");

  return (
    <WorkspaceShell title="Feed" subtitle="Photos, videos and real prices from shops across Zimbabwe.">
      <div className="ws-body">
        <nav className="ws-tabs" aria-label="Feed tabs">
          {TABS.map((item) => (
            <button key={item.id} type="button" className={tab === item.id ? "active" : ""}
              onClick={() => setTab(item.id)}>
              {item.label}
            </button>
          ))}
        </nav>
        {tab === "feed" ? <FeedList />
          : tab === "snapfind" ? <SnapFind />
            : tab === "trends" ? <TrendGraph />
              : <Moderation />}
      </div>
    </WorkspaceShell>
  );
}

function FeedList() {
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [me, setMe] = useState<FeedMe | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    void loadFeed()
      .then((body) => { if (live) { setPosts(body.posts); setMe(body.me); } })
      .catch((problem: Error) => live && setError(problem.message))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, []);

  function replace(next: FeedPost) {
    setPosts((current) => current.map((post) => (post.id === next.id ? next : post)));
  }

  return (
    <>
      <Composer onPosted={(post) => setPosts((current) => [post, ...current])} me={me} />
      {error && <p className="ws-error">{error}</p>}
      {loading ? (
        <p className="ws-loading"><Loader2 className="spin" size={18} /> Loading the feed…</p>
      ) : posts.length === 0 ? (
        <div className="ws-empty">
          <Users size={26} />
          <h3>No posts yet</h3>
          <p>Be the first shop on the feed. Post one photo with the price.</p>
        </div>
      ) : (
        <div className="feed-list">
          {posts.map((post) => (
            <PostCard key={post.id} post={post}
              onChanged={replace}
              onDeleted={() => setPosts((current) => current.filter((row) => row.id !== post.id))} />
          ))}
        </div>
      )}
    </>
  );
}

function Composer({ onPosted, me }: { onPosted: (post: FeedPost) => void; me: FeedMe | null }) {
  const [body, setBody] = useState("");
  const [media, setMedia] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [showLink, setShowLink] = useState(false);
  const [products, setProducts] = useState<WsProduct[]>([]);
  const [productId, setProductId] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void loadProducts().then(setProducts).catch(() => undefined);
  }, []);

  async function upload(file: File) {
    setUploading(true);
    setError("");
    try {
      setMedia(await uploadPhoto(file));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "The photo did not upload.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function submit() {
    if (busy) return;
    if (!body.trim() && !media && !link.trim()) {
      setError("Write something, add a photo or paste a video link.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const post = await createPost({
        body: body.trim(),
        media_url: media,
        link_url: link.trim() || null,
        product_id: productId || null,
      });
      onPosted(post);
      setBody("");
      setMedia(null);
      setLink("");
      setProductId("");
      setShowLink(false);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not post.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="ws-card feed-composer">
      <header>
        <h3>{me?.shop_name || me?.name || "New post"}</h3>
        <span className="ws-meta">{me?.verified ? "Verified shop" : "Anyone can see this post"}</span>
      </header>
      <textarea value={body} onChange={(event) => setBody(event.target.value)} rows={3}
        maxLength={1000} placeholder="What are you selling today? Add the price and the town." />
      {media && (
        <div className="composer-photo">
          <img src={absolute(media)} alt="" />
          <button type="button" aria-label="Remove photo" onClick={() => setMedia(null)}>✕</button>
        </div>
      )}
      {showLink && (
        <input className="search" value={link} onChange={(event) => setLink(event.target.value)}
          placeholder="Paste a TikTok or YouTube video link" inputMode="url" />
      )}
      {products.length > 0 && (
        <select value={productId} onChange={(event) => setProductId(event.target.value)}>
          <option value="">No product attached</option>
          {products.map((product) => (
            <option key={product.id} value={product.id}>{product.name} · {money(product.price)}</option>
          ))}
        </select>
      )}
      <div className="ws-actions wrap">
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden
          onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); }} />
        <button className="ws-button ghost small" type="button" disabled={uploading} onClick={() => fileRef.current?.click()}>
          {uploading ? <Loader2 className="spin" size={14} /> : <ImagePlus size={14} />} Photo
        </button>
        <button className="ws-button ghost small" type="button" onClick={() => setShowLink((value) => !value)}>
          <Video size={14} /> Video link
        </button>
        <button className="ws-button small" type="button" disabled={busy} onClick={() => void submit()}>
          {busy ? <Loader2 className="spin" size={14} /> : <Send size={14} />} Post
        </button>
      </div>
      {error && <p className="ws-error">{error}</p>}
    </section>
  );
}

function PostCard({ post, onChanged, onDeleted }: {
  post: FeedPost;
  onChanged: (post: FeedPost) => void;
  onDeleted: () => void;
}) {
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function like() {
    try {
      onChanged(await likePost(post.id));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not like the post.");
    }
  }

  async function sendComment() {
    const text = comment.trim();
    if (!text || busy) return;
    setBusy(true);
    try {
      onChanged(await commentPost(post.id, text));
      setComment("");
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not send the comment.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    try {
      await deletePost(post.id);
      onDeleted();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not delete the post.");
    }
  }

  return (
    <article className="feed-post">
      <header className="feed-post-head">
        <div className="feed-avatar">
          {post.avatar_url
            ? <img src={absolute(post.avatar_url)} alt={`${post.shop_name || post.author} profile photo`} loading="lazy" />
            : (post.shop_name || post.author).slice(0, 1).toUpperCase()}
        </div>
        <div className="feed-who">
          <strong>
            {post.shop_name || post.author}
            {post.verified && <BadgeCheck className="verified-tick" size={15} />}
          </strong>
          <p>{[post.town, when(post.at)].filter(Boolean).join(" · ")}</p>
        </div>
        {post.mine && (
          <button className="icon-button" type="button" aria-label="Delete post" onClick={() => void remove()}>
            <Trash2 size={15} />
          </button>
        )}
      </header>

      {post.body && <p className="feed-body">{post.body}</p>}
      {post.media_url && <img className="feed-photo" src={absolute(post.media_url)} alt={post.body ? post.body.slice(0, 90) : "Post photo"} loading="lazy" />}
      {post.link_url && (
        <a className="feed-video" href={post.link_url} target="_blank" rel="noopener noreferrer">
          <Video size={15} /> Watch the video
        </a>
      )}
      {post.product && (
        <a className="feed-product" href={`#/products`}>
          <span className="feed-product-photo">
            {post.product.photo ? <img src={absolute(post.product.photo)} alt="Product photo" /> : "🛍️"}
          </span>
          <span>
            <b>{post.product.name}</b>
            <small>{money(post.product.price)} · {post.product.town || "Zimbabwe"}</small>
          </span>
        </a>
      )}

      <div className="feed-actions">
        <button type="button" className={`feed-like ${post.liked ? "on" : ""}`} onClick={() => void like()}>
          <Heart size={16} fill={post.liked ? "currentColor" : "none"} /> {post.likes}
        </button>
        <span className="ws-meta">{post.comment_count} comment{post.comment_count === 1 ? "" : "s"}</span>
      </div>

      {post.comments.length > 0 && (
        <ul className="feed-comments">
          {post.comments.map((row) => (
            <li key={row.id}><b>{row.author}</b> {row.body}</li>
          ))}
        </ul>
      )}

      <form className="ws-composer" onSubmit={(event) => { event.preventDefault(); void sendComment(); }}>
        <input value={comment} onChange={(event) => setComment(event.target.value)}
          placeholder="Write a comment" maxLength={400} />
        <button className="ws-button small" type="submit" disabled={busy || !comment.trim()} aria-label="Send comment">
          <Send size={14} />
        </button>
      </form>
      {error && <p className="ws-error">{error}</p>}
    </article>
  );
}

function SnapFind() {
  const [photo, setPhoto] = useState<string | null>(null);
  const [matches, setMatches] = useState<SnapMatch[]>([]);
  const [note, setNote] = useState("");
  const [compared, setCompared] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement | null>(null);

  async function search(file: File) {
    setBusy(true);
    setError("");
    setMatches([]);
    try {
      const result = await snapFind(file);
      setPhoto(result.photo);
      setMatches(result.matches);
      setCompared(result.compared);
      setNote(result.note);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "That photo did not search.");
      setPhoto(null);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <>
      <section className="ws-card">
        <header><h3>Snap a photo, find the product</h3></header>
        <p className="ws-muted">
          Take a photo of the item you want. ZimShop finds live listings that look like it.
          The match is by colour and shape, so check the photos yourself.
        </p>
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden
          onChange={(event) => { const file = event.target.files?.[0]; if (file) void search(file); }} />
        <button className="ws-button" type="button" disabled={busy} onClick={() => fileRef.current?.click()}>
          {busy ? <Loader2 className="spin" size={16} /> : <Camera size={16} />}
          {busy ? "Searching…" : "Take or choose a photo"}
        </button>
        {error && <p className="ws-error">{error}</p>}
      </section>

      {photo && (
        <section className="ws-card snap-result">
          <header><h3>Your photo</h3></header>
          <img src={absolute(photo)} alt="" />
          <p className="ws-muted">{matches.length ? `${matches.length} of ${compared} live listings look close.` : "No listing looked close."}</p>
          {note && matches.length > 0 && <p className="ws-muted">{note}</p>}
        </section>
      )}

      {matches.length > 0 && (
        <div className="product-list">
          {matches.map((match) => (
            <article key={match.id} className="ws-product">
              <div className="ws-product-photo">
                {match.photo ? <img src={absolute(match.photo)} alt={`${match.name} product photo`} loading="lazy" /> : <span aria-hidden="true">🛍️</span>}
              </div>
              <div className="ws-product-info">
                <div className="ws-product-top">
                  <h3>{match.name}</h3>
                  <span className="badge">{match.look}% look</span>
                </div>
                <p className="ws-price">{money(match.price)}</p>
                <p className="ws-meta">
                  {[match.shop_name, match.town].filter(Boolean).join(" · ")}
                  {match.verified ? " · Verified" : ""}
                </p>
                <div className="ws-actions wrap">
                  <a className="ws-button small" href={match.link}>View product</a>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}

function TrendGraph() {
  const [data, setData] = useState<Trends | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    void loadTrends()
      .then((body) => live && setData(body))
      .catch((problem: Error) => live && setError(problem.message))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, []);

  if (loading) return <p className="ws-loading"><Loader2 className="spin" size={18} /> Loading the trends…</p>;
  if (error) return <p className="ws-error">{error}</p>;
  if (!data) return null;

  const busiest = Math.max(1, ...data.days.map((day) => day.enquiries));
  const mostViews = Math.max(1, ...data.categories.map((row) => row.views));

  return (
    <div className="ws-stack">
      <div className="stat-grid">
        <div className="stat"><span>Live products</span><strong>{data.live_products}</strong></div>
        <div className="stat"><span>Enquiries</span><strong>{data.enquiries}</strong></div>
        <div className="stat hot"><span>This week</span><strong>{data.days.reduce((total, day) => total + day.enquiries, 0)}</strong></div>
      </div>

      <section className="ws-card">
        <header><h3>Enquiries, last 7 days</h3></header>
        <div className="chart">
          {data.days.map((day) => (
            <div key={day.date} className="chart-day">
              <div className="chart-bar" style={{ height: `${Math.max(4, (day.enquiries / busiest) * 100)}%` }}>
                <span>{day.enquiries > 0 ? day.enquiries : ""}</span>
              </div>
              <small>{day.label}</small>
            </div>
          ))}
        </div>
      </section>

      <section className="ws-card">
        <header><h3>What buyers look at</h3><BarChart3 size={16} /></header>
        {data.categories.length === 0 ? (
          <p className="ws-muted">No live products yet.</p>
        ) : (
          <div className="trend-rows">
            {data.categories.map((row) => (
              <div key={row.name} className="trend-row">
                <span className="trend-name">{row.name}</span>
                <span className="trend-track"><span style={{ width: `${Math.max(4, (row.views / mostViews) * 100)}%` }} /></span>
                <span className="trend-value">{row.views} views · {row.orders} orders</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="ws-card">
        <header><h3>Towns with the most listings</h3><TrendingUp size={16} /></header>
        {data.towns.length === 0 ? <p className="ws-muted">No towns yet.</p> : (
          <div className="chip-row wrap">
            {data.towns.map((row) => (
              <span key={row.name} className="chip">{row.name} · {row.products}</span>
            ))}
          </div>
        )}
      </section>

      <section className="ws-card">
        <header><h3>Top products</h3></header>
        {data.top_products.length === 0 ? <p className="ws-muted">No products yet.</p> : (
          <div className="ws-stack">
            {data.top_products.map((row) => (
              <a key={row.id} className="trend-product" href={row.link}>
                <b>{row.name}</b>
                <small>{money(row.price)} · {row.views} views · {row.orders} orders</small>
              </a>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function Moderation() {
  const [adminKey, setAdminKey] = useState("");
  const [requests, setRequests] = useState<(Verification & { owner_key: string })[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    if (!adminKey.trim()) return;
    setBusy(true);
    setError("");
    try {
      const body = await adminRequests(adminKey.trim());
      setRequests(body.requests);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not load the requests.");
      setRequests([]);
    } finally {
      setBusy(false);
    }
  }

  async function decide(ownerKey: string, decision: "verified" | "rejected") {
    try {
      await adminDecide(ownerKey, adminKey.trim(), decision);
      setRequests((current) => current.filter((row) => row.owner_key !== ownerKey));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not save the decision.");
    }
  }

  return (
    <div className="ws-stack">
      <section className="ws-card">
        <header><h3>Moderator only</h3><ShieldCheck size={16} /></header>
        <p className="ws-muted">
          Enter the admin key to see shops that asked for a verified badge. Shops pass six written checks first.
        </p>
        <div className="ws-composer">
          <input type="password" value={adminKey} onChange={(event) => setAdminKey(event.target.value)}
            placeholder="Admin key" />
          <button className="ws-button" type="button" disabled={busy || !adminKey.trim()} onClick={() => void load()}>
            {busy ? <Loader2 className="spin" size={15} /> : <ShieldCheck size={15} />} Load
          </button>
        </div>
        {error && <p className="ws-error">{error}</p>}
      </section>

      {requests.length === 0 ? (
        <p className="ws-muted">No requests to show.</p>
      ) : requests.map((row) => (
        <section key={row.owner_key} className="ws-card">
          <header>
            <h3>{row.owner_key}</h3>
            <span className="badge">{row.status}</span>
          </header>
          <ul className="check-list">
            {row.checks.map((check) => (
              <li key={check.name} className={check.ok ? "ok" : "bad"}>{check.ok ? "✓" : "•"} {check.name}</li>
            ))}
          </ul>
          <div className="ws-actions">
            <button className="ws-button small" type="button" onClick={() => void decide(row.owner_key, "verified")}>
              <BadgeCheck size={14} /> Verify
            </button>
            <button className="ws-button ghost small danger" type="button" onClick={() => void decide(row.owner_key, "rejected")}>
              Reject
            </button>
          </div>
        </section>
      ))}
    </div>
  );
}
