import { useEffect, useMemo, useState } from "react";
import { Bell, Flame, Laptop, Loader2, MessageCircle, Plus, Search, Shirt, SlidersHorizontal, Sparkles, Tag } from "lucide-react";
import { BottomNav } from "./BottomNav";
import { CreateSheet } from "./CreateSheet";
import { DemoCard } from "./DemoCard";
import { RealCard } from "./RealCard";
import { DEMO_POSTS, STORIES, type DemoPost } from "./demo";
import { askQuestion } from "./ask";
import { commentPost, likePost, loadFeed, type FeedPost } from "../workspace/api";
import "./home.css";
import "./post.css";

const FOLLOW_KEY = "zimshop.following.v1";
const SAVED_KEY = "zimshop.savedposts.v1";

function readSet(key: string): Set<string> {
  try {
    return new Set<string>(JSON.parse(localStorage.getItem(key) ?? "[]"));
  } catch {
    return new Set<string>();
  }
}

function writeSet(key: string, value: Set<string>) {
  try {
    localStorage.setItem(key, JSON.stringify([...value]));
  } catch { /* storage can be blocked */ }
}

const STORY_ICON = { trending: Flame, fashion: Shirt, tech: Laptop, deals: Tag } as const;

export function Home() {
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<"all" | "trending" | "fashion" | "tech" | "deals">("all");
  const [query, setQuery] = useState("");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [demoLikes, setDemoLikes] = useState<Set<string>>(new Set());
  const [following, setFollowing] = useState<Set<string>>(() => readSet(FOLLOW_KEY));
  const [saved, setSaved] = useState<Set<string>>(() => readSet(SAVED_KEY));
  const [toast, setToast] = useState("");

  useEffect(() => {
    let live = true;
    void loadFeed()
      .then((body) => live && setPosts(body.posts))
      .catch((problem: Error) => live && setError(problem.message))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 1800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function toggleFollow(shop: string) {
    setFollowing((current) => {
      const next = new Set(current);
      if (next.has(shop)) next.delete(shop);
      else next.add(shop);
      writeSet(FOLLOW_KEY, next);
      return next;
    });
  }

  function toggleSave(id: string) {
    setSaved((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      writeSet(SAVED_KEY, next);
      setToast(next.has(id) ? "Saved to your list" : "Removed from your list");
      return next;
    });
  }

  async function share(text: string) {
    const url = `${window.location.origin}/`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "ZimShop AI", text, url });
        return;
      } catch { /* the user closed the share sheet */ }
    }
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      setToast("Link copied");
    } catch {
      setToast("Could not share on this browser");
    }
  }

  async function likeReal(id: string) {
    try {
      const next = await likePost(id);
      setPosts((current) => current.map((post) => (post.id === next.id ? next : post)));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not like the post.");
    }
  }

  async function sendComment(id: string, text: string) {
    const next = await commentPost(id, text);
    setPosts((current) => current.map((post) => (post.id === next.id ? next : post)));
  }

  const needle = query.trim().toLowerCase();

  const realPosts = useMemo(() => posts.filter((post) => {
    if (!needle) return true;
    return `${post.body} ${post.shop_name} ${post.town}`.toLowerCase().includes(needle);
  }), [posts, needle]);

  const demoPosts = useMemo<DemoPost[]>(() => DEMO_POSTS.filter((post) => {
    if (needle) {
      const text = `${post.caption} ${post.shop} ${post.town} ${post.tags.join(" ")}`.toLowerCase();
      if (!text.includes(needle)) return false;
    }
    return filter === "all" || filter === "trending" || post.category === filter;
  }), [needle, filter]);

  return (
    <div className="home">
      <header className="home-top">
        <div className="home-bar">
          <a className="home-logo" href="#/" aria-label="ZimShop AI home">
            <span className="brand-mark">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
                <path d="M6 8h12l-1 12H7L6 8Z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" />
              </svg>
            </span>
            <span className="brand-word">ZimShop<i>.</i></span>
          </a>
          <div className="home-bar-actions">
            <a className="icon-button" href="#/orders" aria-label="Your orders">
              <Bell size={21} />
              <span className="bell-dot">3</span>
            </a>
            <a className="icon-button" href="#/chat" aria-label="Ask ZimShop AI">
              <MessageCircle size={21} />
            </a>
          </div>
        </div>

        <form className="home-search" onSubmit={(event) => {
          event.preventDefault();
          const text = query.trim();
          if (text) askQuestion(text);
          else window.location.hash = "#/chat";
        }}>
          <Search size={17} />
          <input value={query} onChange={(event) => setQuery(event.target.value)}
            placeholder="Search products, creators and more…" aria-label="Search ZimShop"
            enterKeyHint="search" />
          <button type="button" className="home-filter" aria-label="Show every post"
            onClick={() => { setFilter("all"); setQuery(""); }}><SlidersHorizontal size={16} /></button>
        </form>
      </header>

      <nav className="story-row" aria-label="Stories and categories">
        <button className="story add" type="button" onClick={() => setSheetOpen(true)}>
          <span className="story-ring"><span><Plus size={24} /></span></span>
          <span className="story-label">Create<br />Post</span>
        </button>
        <button className="story" type="button" onClick={() => setSheetOpen(true)}>
          <span className="story-ring"><span><Sparkles size={22} /></span></span>
          <span className="story-label">Your<br />Story</span>
        </button>
        {STORIES.map((story) => {
          const Icon = STORY_ICON[story.id];
          return (
            <button key={story.id} type="button"
              className={`story ${filter === story.id ? "active" : ""}`}
              onClick={() => setFilter((current) => (current === story.id ? "all" : story.id))}>
              <span className="story-ring"><span><Icon size={22} /></span></span>
              <span className="story-label">{story.label}</span>
            </button>
          );
        })}
      </nav>

      {error && <p className="home-error">{error}</p>}

      <main className="home-feed">
        {loading && (
          <p className="home-loading"><Loader2 className="spin" size={18} /> Loading the feed…</p>
        )}

        {realPosts.map((post) => (
          <RealCard key={post.id} post={post}
            following={following.has(post.shop_name)}
            saved={saved.has(post.id)}
            onFollow={() => toggleFollow(post.shop_name)}
            onLike={() => void likeReal(post.id)}
            onComment={(text) => sendComment(post.id, text)}
            onSave={() => toggleSave(post.id)}
            onShare={() => void share(post.body)}
          />
        ))}

        {demoPosts.map((post) => (
          <DemoCard key={post.id} post={post}
            following={following.has(post.shop)}
            liked={demoLikes.has(post.id)}
            saved={saved.has(post.id)}
            onFollow={() => toggleFollow(post.shop)}
            onLike={() => {
              setDemoLikes((current) => {
                const next = new Set(current);
                if (next.has(post.id)) next.delete(post.id);
                else next.add(post.id);
                return next;
              });
            }}
            onSave={() => toggleSave(post.id)}
            onShare={() => void share(post.caption)}
          />
        ))}

        {!loading && realPosts.length === 0 && demoPosts.length === 0 && (
          <div className="ws-empty">
            <Search size={24} />
            <h3>Nothing matched</h3>
            <p>Try another word, or ask ZimShop AI to find it.</p>
          </div>
        )}
      </main>

      <BottomNav active="home" />

      {sheetOpen && <CreateSheet onClose={() => setSheetOpen(false)}
        onPosted={(post) => setPosts((current) => [post, ...current])} />}

      {toast && <p className="home-toast">{toast}</p>}
    </div>
  );
}
