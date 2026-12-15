import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Loader2, Plus } from "lucide-react";
import { BottomNav } from "./BottomNav";
import { ReelCard } from "./ReelCard";
import { ReelSheet } from "./ReelSheet";
import { DEMO_REELS, whenAgo } from "./demo";
import { money } from "../workspace/api";
import { commentReel, deleteReel, likeReel, loadReels, type Reel } from "./reelsApi";
import "./home.css";
import "./post.css";
import "./reels.css";

export function Reels() {
  const [reels, setReels] = useState<Reel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [likedDemo, setLikedDemo] = useState<Set<string>>(new Set());
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const currentId = activeId ?? reels[0]?.id ?? DEMO_REELS[0]?.id ?? null;

  useEffect(() => {
    let live = true;
    void loadReels()
      .then((body) => {
        if (!live) return;
        setReels(body.reels);
        // The newest uploaded reel is always the first one on screen.
        if (body.reels.length > 0) {
          setActiveId(body.reels[0].id);
          window.requestAnimationFrame(() => scrollerRef.current?.scrollTo({ top: 0 }));
        }
      })
      .catch((problem: Error) => live && setError(problem.message))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, []);

  // The reel in the middle of the screen is the one that plays.
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const sections = Array.from(scroller.querySelectorAll<HTMLElement>("[data-reel-id]"));
    if (sections.length === 0) return;
    const observer = new IntersectionObserver((entries) => {
      let best: IntersectionObserverEntry | null = null;
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        if (!best || entry.intersectionRatio > best.intersectionRatio) best = entry;
      }
      if (!best) return;
      const id = best.target.getAttribute("data-reel-id");
      if (id) setActiveId(id);
    }, { root: scroller, threshold: [0.15, 0.35, 0.6, 0.85, 1] });
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [reels.length, loading]);

  function showNewReel(reel: Reel) {
    setReels((current) => [reel, ...current]);
    setActiveId(reel.id);
    window.requestAnimationFrame(() => scrollerRef.current?.scrollTo({ top: 0 }));
  }

  async function likeReal(reel: Reel) {
    try {
      const next = await likeReel(reel.id);
      setReels((current) => current.map((row) => (row.id === next.id ? next : row)));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not like the reel.");
    }
  }

  async function addComment(reel: Reel, text: string) {
    const next = await commentReel(reel.id, text);
    setReels((current) => current.map((row) => (row.id === next.id ? next : row)));
  }

  async function remove(reel: Reel) {
    try {
      await deleteReel(reel.id);
      setReels((current) => current.filter((row) => row.id !== reel.id));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not delete the reel.");
    }
  }

  return (
    <div className="reels">
      <header className="reels-top">
        <a className="icon-button" href="#/" aria-label="Back home"><ArrowLeft size={20} /></a>
        <strong>Reels</strong>
        <button className="icon-button" type="button" aria-label="New reel" onClick={() => setSheetOpen(true)}>
          <Plus size={22} />
        </button>
      </header>

      <div className="reel-scroller" ref={scrollerRef}>
        {loading && <p className="reels-loading"><Loader2 className="spin" size={20} /> Loading reels…</p>}
        {error && <p className="home-error">{error}</p>}

        {reels.map((reel) => (
          <ReelCard key={reel.id} reelId={reel.id} active={currentId === reel.id}
            poster={reel.poster_url} video={reel.video_url} avatarUrl={reel.avatar_url}
            audioUrl={reel.audio_url} audioTitle={reel.audio_title} businessUrl={reel.product?.business_url || reel.business_url}
            shop={reel.shop_name || reel.author} town={reel.town} verified={reel.verified}
            at={whenAgo(reel.at)} caption={reel.caption}
            price={reel.product ? money(reel.product.price) : null}
            productName={reel.product?.name ?? null}
            productLink={reel.product ? reel.product.link : null}
            likes={reel.likes} liked={reel.liked} demo={false}
            comments={reel.comments ?? []} commentCount={reel.comment_count ?? 0}
            onComment={(text) => addComment(reel, text)}
            onLike={() => void likeReal(reel)}
            onDelete={reel.mine ? () => void remove(reel) : undefined}
            ask={reel.caption || "Find this product"}
          />
        ))}

        {!loading && DEMO_REELS.map((reel) => (
          <ReelCard key={reel.id} reelId={reel.id} active={currentId === reel.id}
            poster={null} video={null} art={reel.art} avatarUrl={reel.avatar}
            shop={reel.shop} town={reel.town} verified={reel.verified} at="Just now"
            caption={reel.caption} price={reel.price} productName={null} productLink={null}
            likes={reel.likes + (likedDemo.has(reel.id) ? 1 : 0)} liked={likedDemo.has(reel.id)} demo
            onLike={() => setLikedDemo((current) => {
              const next = new Set(current);
              if (next.has(reel.id)) next.delete(reel.id);
              else next.add(reel.id);
              return next;
            })}
            ask={reel.ask}
          />
        ))}

        {!loading && reels.length === 0 && !error && (
          <p className="reels-hint">Demo reels are playing. Tap the + to post your own reel.</p>
        )}
      </div>

      <BottomNav active="reels" />

      {sheetOpen && <ReelSheet onClose={() => setSheetOpen(false)} onPosted={showNewReel} />}
    </div>
  );
}
