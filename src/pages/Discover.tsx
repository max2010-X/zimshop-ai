import { useCallback, useEffect, useState } from "react";
import { Heart, RefreshCw, X } from "lucide-react";
import { api, peekCache, photoUrl } from "../api";
import { useAuth } from "../auth";
import { Empty, Spinner, money } from "../ui";
import type { Listing } from "../types";

const FEED_PATH = "/api/listings/feed?limit=20";

export function Discover() {
  const { account, openAuth } = useAuth();
  const cached = peekCache<{ listings: Listing[] }>(FEED_PATH);
  const [deck, setDeck] = useState<Listing[]>(cached?.listings || []);
  const [loading, setLoading] = useState(!cached);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!peekCache<{ listings: Listing[] }>(FEED_PATH)) setLoading(true);
    setError("");
    try {
      const data = await api<{ listings: Listing[] }>(FEED_PATH);
      setDeck(data.listings);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the feed.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const current = deck[0] || null;

  const decide = useCallback(async (liked: boolean) => {
    if (!current || busy) return;
    if (!account) {
      openAuth("register");
      return;
    }
    setBusy(true);
    try {
      await api(`/api/listings/${current.id}/swipe`, { body: { liked } });
      setDeck((items) => items.slice(1));
      setToast(liked ? `Saved “${current.title}” to your rotation` : "");
      if (liked) window.setTimeout(() => setToast(""), 1800);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save that swipe.");
    } finally {
      setBusy(false);
    }
  }, [account, busy, current, openAuth]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") void decide(true);
      if (event.key === "ArrowLeft") void decide(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [decide]);

  return (
    <div className="wrap discover">
      <div className="page-head">
        <span className="eyebrow">Your Rotation</span>
        <h1 className="display">Swipe. Save. Wear.</h1>
        <p className="muted">Right to save it to your wishlist. Left to pass. The deck learns your taste as you go.</p>
      </div>

      {loading ? <Spinner /> : error ? (
        <Empty title="Feed did not load" text={error}><button className="btn btn-dark" onClick={() => void load()}>Try again</button></Empty>
      ) : !current ? (
        <Empty title="You've seen everything" text="New outfits arrive every day. Come back later, or browse all rentals.">
          <div className="row center">
            <button className="btn btn-dark" onClick={() => void load()}><RefreshCw size={16} /> Refresh deck</button>
            <a className="btn btn-ghost" href="#/browse">Browse all</a>
          </div>
        </Empty>
      ) : (
        <div className="deck-wrap">
          <div className="deck">
            {deck[1] && (
              <div className="deck-card behind" aria-hidden="true">
                {deck[1].photos[0] && <img src={photoUrl(deck[1].photos[0])} alt="" />}
              </div>
            )}
            <a className="deck-card top" href={`#/listing/${current.id}`}>
              {current.photos[0] ? (
                <img src={photoUrl(current.photos[0])} alt={current.title} />
              ) : (
                <div className="photo-fallback">No photo yet</div>
              )}
              <div className="deck-info">
                <span className="price-tag big">{money(current.price_per_day)}<small>/day</small></span>
                <h2 className="display">{current.title}</h2>
                <p>
                  {current.category}{current.size ? ` · Size ${current.size}` : ""}{current.colour ? ` · ${current.colour}` : ""}
                </p>
                <p className="small">
                  {current.owner.name}{current.owner.verified ? " · Verified" : ""} · {current.city}
                </p>
              </div>
            </a>
          </div>
          <div className="deck-actions">
            <button className="round-btn pass" onClick={() => void decide(false)} disabled={busy} aria-label="Pass"><X size={26} /></button>
            <a className="btn btn-ghost" href={`#/listing/${current.id}`}>View & rent</a>
            <button className="round-btn like" onClick={() => void decide(true)} disabled={busy} aria-label="Like and save"><Heart size={24} fill="currentColor" /></button>
          </div>
          <p className="tiny muted center">{deck.length} item{deck.length === 1 ? "" : "s"} left · use ← and → keys</p>
        </div>
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
