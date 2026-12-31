import { useEffect, useMemo, useState } from "react";
import { ArrowRight, ChevronRight, Search, Truck } from "lucide-react";
import { api, peekCache, photoUrl } from "../api";
import { Empty, ListingCard, Spinner, money } from "../ui";
import type { Listing, Meta } from "../types";

const HOME_LISTINGS = "/api/listings?limit=60&sort=featured";

const STEPS = [
  { n: "01", t: "Discover", d: "Swipe outfits near you or search in plain words." },
  { n: "02", t: "Pick your dates", d: "Every item has its own calendar. Choose collection and return dates (1 day minimum)." },
  { n: "03", t: "Send a rental request", d: "The first valid request holds the dates. If they are taken, you join the waiting queue." },
  { n: "04", t: "Owner approves", d: "Approve or decline in the Dashboard. A WhatsApp message with the request details opens for you." },
  { n: "05", t: "Wear it", d: "Collect in person or get it delivered. Pay and deposit are agreed directly with the owner." },
  { n: "06", t: "Return and review", d: "Mark the item as returned, the owner confirms, and the deposit comes back." },
];

export function Home() {
  const cachedListings = peekCache<{ listings: Listing[] }>(HOME_LISTINGS);
  const cachedMeta = peekCache<Meta>("/api/meta");
  const [listings, setListings] = useState<Listing[]>(cachedListings?.listings || []);
  const [meta, setMeta] = useState<Meta | null>(cachedMeta);
  const [loading, setLoading] = useState(!cachedListings);
  const [city, setCity] = useState("All");

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const [listingsRes, metaRes] = await Promise.all([
          api<{ listings: Listing[] }>(HOME_LISTINGS),
          api<Meta>("/api/meta"),
        ]);
        if (!live) return;
        if (listingsRes.listings.length > 0 || !cachedListings) setListings(listingsRes.listings);
        setMeta(metaRes);
      } catch {
        /* the empty states below explain what to do */
      } finally {
        if (live) setLoading(false);
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  const feed = useMemo(() => {
    const picks = listings.filter((item) => item.featured);
    const rest = listings.filter((item) => !item.featured);
    return [...picks, ...rest];
  }, [listings]);
  const trendPicks = useMemo(() => feed.slice(0, 2), [feed]);
  const salePicks = useMemo(() => feed.slice(2, 4), [feed]);
  const cities = useMemo(() => Array.from(new Set(listings.map((item) => item.city))).slice(0, 6), [listings]);
  const near = useMemo(() => (city === "All" ? feed : feed.filter((item) => item.city === city)), [city, feed]);

  return (
    <div className="home sc-home">
      <section className="wrap sc-top">
        <form className="sc-search" role="search" onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const q = String(form.get("q") || "").trim();
          window.location.hash = `browse${q ? `?q=${encodeURIComponent(q)}` : ""}`;
        }}>
          <Search size={18} />
          <input name="q" placeholder="Search dresses, suits, sizes, towns..." aria-label="Search clothing" />
          <button type="submit" aria-label="Search"><Search size={18} /></button>
        </form>
        {meta && meta.categories.length > 0 && (
          <nav className="sc-cats" aria-label="Categories">
            <a className="sc-cat active" href="#/browse">All</a>
            {meta.categories.map((category) => (
              <a key={category} className="sc-cat" href={`#/browse?category=${encodeURIComponent(category)}`}>{category}</a>
            ))}
          </nav>
        )}
      </section>

      <div className="sc-strip">
        <div className="sc-strip-inner">
          <Truck size={15} />
          <b>Free to join</b>
          <span>Rent the look in Zimbabwe, or list your own clothes for free.</span>
        </div>
      </div>

      <section className="wrap sc-topics" aria-label="Highlights">
        <a className="sc-topic" href="#/discover">
          <div className="sc-topic-head"><span className="sc-topic-title">Trending <em>now</em></span><ChevronRight size={17} /></div>
          <div className="sc-topic-imgs">
            {trendPicks.length > 0 ? trendPicks.map((item) => (
              <div className="sc-topic-img" key={item.id}>
                {item.photos[0] ? <img src={photoUrl(item.photos[0])} alt="" loading="lazy" /> : <div className="photo-fallback">No photo</div>}
              </div>
            )) : <><div className="sc-topic-img" /><div className="sc-topic-img" /></>}
          </div>
          <div className="sc-topic-foot">
            <b>{trendPicks[0] ? money(trendPicks[0].price_per_day) : "New"}</b>
            <span>{trendPicks[0] ? "Handpicked looks" : "Be the first to list"}</span>
          </div>
        </a>
        <a className="sc-topic" href="#/studio">
          <div className="sc-topic-head"><span className="sc-topic-title">Sell & <em>lend</em></span><ChevronRight size={17} /></div>
          <div className="sc-topic-imgs">
            {salePicks.length > 0 ? salePicks.map((item) => (
              <div className="sc-topic-img" key={item.id}>
                {item.photos[0] ? <img src={photoUrl(item.photos[0])} alt="" loading="lazy" /> : <div className="photo-fallback">No photo</div>}
              </div>
            )) : <><div className="sc-topic-img" /><div className="sc-topic-img" /></>}
          </div>
          <div className="sc-topic-foot">
            <b>Earn USD</b>
            <span>List in under 2 minutes</span>
          </div>
        </a>
      </section>

      <section className="wrap sc-feed">
        <div className="sc-feed-head">
          <h2>Just for You</h2>
          {listings.length > 0 && <span className="small muted">{listings.length} item{listings.length === 1 ? "" : "s"}</span>}
        </div>
        {loading ? <Spinner /> : feed.length === 0 ? (
          <Empty title="No outfits yet" text="When lenders post their first pieces, they will show here.">
            <a className="btn btn-dark" href="#/studio">List the first item</a>
          </Empty>
        ) : (
          <>
            {cities.length > 0 && (
              <div className="sc-city-row" aria-label="Filter by town">
                <button className={city === "All" ? "chip active" : "chip"} onClick={() => setCity("All")}>All towns</button>
                {cities.map((name) => (
                  <button key={name} className={city === name ? "chip active" : "chip"} onClick={() => setCity(name)}>{name}</button>
                ))}
              </div>
            )}
            {near.length > 0 ? (
              <div className="grid">
                {near.map((listing) => <ListingCard key={listing.id} listing={listing} />)}
              </div>
            ) : (
              <Empty title={`Nothing in ${city} yet`} text="Try another town, or list an item in your area." />
            )}
          </>
        )}
      </section>

      <section className="wrap section">
        <div className="section-head">
          <div>
            <span className="eyebrow">Simple and safe</span>
            <h2 className="display">How renting works</h2>
          </div>
          <a className="link-more" href="#/browse">See all <ArrowRight size={15} /></a>
        </div>
        <div className="steps">
          {STEPS.map((step) => (
            <div className="step" key={step.n}>
              <span className="step-n">{step.n}</span>
              <b>{step.t}</b>
              <p className="small muted">{step.d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="wrap">
        <div className="lender-banner">
          <div>
            <span className="eyebrow light">For boutiques, shops and wardrobes</span>
            <h2 className="display">Your clothes can pay you back.</h2>
            <p>List a piece in under two minutes with up to four photos. You set the daily price, the deposit and how renters get it. Approve requests and track returns in your Dashboard.</p>
          </div>
          <a className="btn btn-accent" href="#/studio">Open Studio <ArrowRight size={17} /></a>
        </div>
      </section>

      <p className="tiny muted center" style={{ margin: "18px 0 0" }}>
        <a href="#/terms">Terms and Conditions</a>
      </p>
    </div>
  );
}
