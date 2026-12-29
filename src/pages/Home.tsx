import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Search, Sparkles } from "lucide-react";
import { api, peekCache } from "../api";
import { Empty, ListingCard, Spinner } from "../ui";
import type { Listing, Meta } from "../types";

const HOME_LISTINGS = "/api/listings?limit=60&sort=featured";

const STEPS = [
  { n: "01", t: "Discover", d: "Swipe outfits near you or search in plain words." },
  { n: "02", t: "Pick your dates", d: "Every item has its own calendar. Choose collection and return dates (3 days minimum)." },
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

  const featured = useMemo(() => {
    const picks = listings.filter((item) => item.featured);
    return (picks.length ? picks : listings).slice(0, 8);
  }, [listings]);
  const cities = useMemo(() => Array.from(new Set(listings.map((item) => item.city))).slice(0, 6), [listings]);
  const near = useMemo(() => (city === "All" ? listings : listings.filter((item) => item.city === city)), [city, listings]);

  return (
    <div className="home">
      <section className="hero-wrap">
        <div className="wrap hero-inner">
          <div className="hero-copy">
            <span className="eyebrow"><Sparkles size={14} /> Clothing rental in Zimbabwe</span>
            <h1 className="display hero-title">Rent the look.<br /><em>Return the love.</em></h1>
            <p className="hero-sub">
              Dresses, suits, traditional wear, shoes and bags from boutiques and people near you.
              Pick your dates, send a rental request, and the owner approves it. Wear it for the day, then send it back.
              Or lend your own wardrobe and earn in USD.
            </p>
            <div className="hero-cta">
              <a className="btn btn-dark" href="#/discover">Find your rotation <ArrowRight size={17} /></a>
              <a className="btn btn-ghost" href="#/studio">Lend your clothes</a>
            </div>
            <form className="hero-search" onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const q = String(form.get("q") || "").trim();
              window.location.hash = `browse${q ? `?q=${encodeURIComponent(q)}` : ""}`;
            }}>
              <Search size={18} />
              <input name="q" placeholder="Search dresses, suits, sizes, towns..." aria-label="Search clothing" />
              <button className="btn btn-accent btn-sm">Search</button>
            </form>
            <p className="tiny">Try the <a href="#/search">AI search</a>: “red dress under $15 a day in Avondale this weekend”.</p>
          </div>
        </div>
      </section>

      {meta && (
        <section className="wrap category-strip" aria-label="Categories">
          {meta.categories.map((category) => (
            <a key={category} className="chip" href={`#/browse?category=${encodeURIComponent(category)}`}>{category}</a>
          ))}
        </section>
      )}

      <section className="wrap section">
        <div className="section-head">
          <div>
            <span className="eyebrow">Handpicked</span>
            <h2 className="display">Trending now</h2>
          </div>
          <a className="link-more" href="#/browse">See all <ArrowRight size={15} /></a>
        </div>
        {loading ? <Spinner /> : featured.length > 0 ? (
          <div className="rail">
            {featured.map((listing) => <ListingCard key={listing.id} listing={listing} />)}
          </div>
        ) : (
          <Empty title="No outfits yet" text="When lenders post their first pieces, they will show here.">
            <a className="btn btn-dark" href="#/studio">List the first item</a>
          </Empty>
        )}
      </section>

      {listings.length > 0 && (
        <section className="wrap section">
          <div className="section-head">
            <div>
              <span className="eyebrow">Near you</span>
              <h2 className="display">Rentals near me</h2>
            </div>
            <div className="chips">
              <button className={city === "All" ? "chip active" : "chip"} onClick={() => setCity("All")}>All towns</button>
              {cities.map((name) => (
                <button key={name} className={city === name ? "chip active" : "chip"} onClick={() => setCity(name)}>{name}</button>
              ))}
            </div>
          </div>
          {near.length > 0 ? (
            <div className="grid">
              {near.slice(0, 8).map((listing) => <ListingCard key={listing.id} listing={listing} />)}
            </div>
          ) : (
            <Empty title={`Nothing in ${city} yet`} text="Try another town, or list an item in your area." />
          )}
        </section>
      )}

      <section className="wrap section">
        <div className="section-head">
          <div>
            <span className="eyebrow">Simple and safe</span>
            <h2 className="display">How renting works</h2>
          </div>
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
