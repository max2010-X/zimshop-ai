import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, Briefcase, Footprints, Gem, LayoutGrid, Plus, RefreshCw, Search, Shirt, ShoppingBag, Sparkles, Tag } from "lucide-react";
import { api, peekCache } from "../api";
import { Empty, ListingCard, Spinner } from "../ui";
import type { Listing, Meta } from "../types";

const LISTINGS_PATH = "/api/listings?limit=100&sort=newest";

const CATEGORY_ICONS: Record<string, typeof Shirt> = {
  Dresses: Shirt,
  Suits: Briefcase,
  "Casual wear": LayoutGrid,
  "Traditional wear": Gem,
  Shoes: Footprints,
  Bags: ShoppingBag,
  Accessories: Sparkles,
};

export function Discover() {
  const cachedListings = peekCache<{ listings: Listing[] }>(LISTINGS_PATH);
  const cachedMeta = peekCache<Meta>("/api/meta");
  const [listings, setListings] = useState<Listing[]>(cachedListings?.listings || []);
  const [meta, setMeta] = useState<Meta | null>(cachedMeta);
  const [loading, setLoading] = useState(!cachedListings);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");

  const load = useCallback(async () => {
    if (!peekCache<{ listings: Listing[] }>(LISTINGS_PATH)) setLoading(true);
    setError("");
    try {
      const [listingsRes, metaRes] = await Promise.all([
        api<{ listings: Listing[] }>(LISTINGS_PATH),
        api<Meta>("/api/meta"),
      ]);
      setListings(listingsRes.listings);
      setMeta(metaRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the marketplace.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const trending = useMemo(() => {
    const featured = listings.filter((item) => item.featured);
    const rest = listings.filter((item) => !item.featured);
    return [...featured, ...rest].slice(0, 8);
  }, [listings]);

  const trendingIds = useMemo(() => new Set(trending.map((item) => item.id)), [trending]);

  const deals = useMemo(
    () => [...listings].sort((a, b) => a.price_per_day - b.price_per_day).slice(0, 8),
    [listings],
  );

  const fresh = useMemo(
    () => listings.filter((item) => !trendingIds.has(item.id)).slice(0, 10),
    [listings, trendingIds],
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of listings) counts[item.category] = (counts[item.category] || 0) + 1;
    return counts;
  }, [listings]);

  function submitSearch(event: React.FormEvent) {
    event.preventDefault();
    const q = query.trim();
    window.location.hash = `browse${q ? `?q=${encodeURIComponent(q)}` : ""}`;
  }

  const categories = meta?.categories || [];

  return (
    <div className="discover-page">
      <section className="disc-hero">
        <div className="wrap disc-hero-inner">
          <span className="eyebrow light"><Sparkles size={14} /> ZimShop AI marketplace</span>
          <h1 className="display disc-hero-title">Find your next look. <em>Rent it today.</em></h1>
          <p className="disc-hero-sub">
            Dresses, suits, shoes and bags from real lenders across Zimbabwe.
            Search, pick your dates and send a rental request.
          </p>
          <form className="disc-search" onSubmit={submitSearch}>
            <Search size={20} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search dresses, suits, shoes, bags, towns..."
              aria-label="Search rentals"
            />
            <button className="btn btn-accent">Search</button>
          </form>
          <div className="disc-hero-links">
            <a href="#/search">AI search</a>
            <a href="#/ai">Ask Coral</a>
            <a href="#/studio">Lend your clothes</a>
          </div>
        </div>
      </section>

      {categories.length > 0 && (
        <section className="wrap disc-cats-wrap" aria-label="Categories">
          <div className="disc-cats">
            {categories.map((category) => {
              const Icon = CATEGORY_ICONS[category] || Tag;
              const count = categoryCounts[category] || 0;
              return (
                <a key={category} className="disc-cat" href={`#/browse?category=${encodeURIComponent(category)}`}>
                  <span className="disc-cat-icon"><Icon size={22} /></span>
                  <b>{category}</b>
                  <span className="disc-cat-count">{count} item{count === 1 ? "" : "s"}</span>
                </a>
              );
            })}
            <a className="disc-cat" href="#/browse">
              <span className="disc-cat-icon"><LayoutGrid size={22} /></span>
              <b>All rentals</b>
              <span className="disc-cat-count">{listings.length} item{listings.length === 1 ? "" : "s"}</span>
            </a>
          </div>
        </section>
      )}

      {loading && listings.length === 0 ? (
        <div className="wrap"><Spinner /></div>
      ) : error && listings.length === 0 ? (
        <div className="wrap disc-section">
          <Empty title="Marketplace did not load" text={error}>
            <button className="btn btn-dark" onClick={() => void load()}><RefreshCw size={16} /> Try again</button>
          </Empty>
        </div>
      ) : listings.length === 0 ? (
        <div className="wrap disc-section">
          <Empty title="No rentals yet" text="When lenders post their first pieces, they will show here with prices, deals and trending picks.">
            <a className="btn btn-dark" href="#/studio"><Plus size={16} /> List the first item</a>
          </Empty>
        </div>
      ) : (
        <>
          <section className="wrap disc-section" aria-label="Deals">
            <div className="disc-head">
              <div>
                <span className="disc-kicker"><Tag size={13} /> Deals</span>
                <h2 className="display">Lowest prices right now</h2>
                <p className="muted small">Real daily prices from lenders across Zimbabwe. Tap an item to check dates and send a request.</p>
              </div>
              <a className="link-more" href="#/browse">Browse all <ArrowRight size={15} /></a>
            </div>
            <div className="rail">
              {deals.map((listing) => <ListingCard key={listing.id} listing={listing} />)}
            </div>
          </section>

          <section className="wrap disc-section" aria-label="Trending now">
            <div className="disc-head">
              <div>
                <span className="disc-kicker"><Sparkles size={13} /> Trending</span>
                <h2 className="display">Trending now</h2>
                <p className="muted small">Featured pieces and new arrivals from real lenders.</p>
              </div>
              <a className="link-more" href="#/browse">See all <ArrowRight size={15} /></a>
            </div>
            <div className="grid">
              {trending.map((listing) => <ListingCard key={listing.id} listing={listing} />)}
            </div>
          </section>

          {fresh.length > 0 && (
            <section className="wrap disc-section" aria-label="New arrivals">
              <div className="disc-head">
                <div>
                  <span className="disc-kicker"><Sparkles size={13} /> New in</span>
                  <h2 className="display">New arrivals</h2>
                  <p className="muted small">The latest items listed on ZimShop AI.</p>
                </div>
                <a className="link-more" href="#/browse">Browse all <ArrowRight size={15} /></a>
              </div>
              <div className="rail">
                {fresh.map((listing) => <ListingCard key={listing.id} listing={listing} />)}
              </div>
            </section>
          )}
        </>
      )}

      <section className="wrap disc-section" aria-label="How ZimShop AI works">
        <div className="disc-trust">
          <div>
            <b>Verified lenders</b>
            <span className="muted">Lenders can verify their ID. Look for the Verified badge on items and profiles.</span>
          </div>
          <div>
            <b>Real dates, real stock</b>
            <span className="muted">Every item has its own calendar. Taken dates join a waiting queue.</span>
          </div>
          <div>
            <b>No online payments</b>
            <span className="muted">ZimShop AI does not take payments. Agree rent and deposit directly with the owner.</span>
          </div>
        </div>

        <div className="disc-cta">
          <div>
            <h2>Have clothes to lend?</h2>
            <p>List a piece in Studio. You set the daily price, the deposit and how renters get it.</p>
          </div>
          <a className="btn btn-accent" href="#/studio"><Plus size={16} /> Open Studio</a>
        </div>
      </section>
    </div>
  );
}
