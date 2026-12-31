import { useCallback, useEffect, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { api } from "../api";
import { Empty, ListingCard, Spinner } from "../ui";
import type { Listing, Meta } from "../types";

type Props = { initialCategory?: string; initialQuery?: string };

export function Browse({ initialCategory = "", initialQuery = "" }: Props) {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [q, setQ] = useState(initialQuery);
  const [category, setCategory] = useState(initialCategory);
  const [size, setSize] = useState("");
  const [colour, setColour] = useState("");
  const [city, setCity] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [sort, setSort] = useState("featured");
  const [showFilters, setShowFilters] = useState(false);

  // Links like #/browse?q=dress or ?category=Bags update the open Browse page in place.
  useEffect(() => {
    setQ(initialQuery);
    setCategory(initialCategory);
  }, [initialQuery, initialCategory]);

  useEffect(() => {
    api<Meta>("/api/meta").then(setMeta).catch(() => undefined);
  }, []);

  const search = useCallback(async () => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (category) params.set("category", category);
    if (size) params.set("size", size);
    if (colour) params.set("colour", colour);
    if (city) params.set("city", city);
    if (maxPrice) params.set("max_price", maxPrice);
    params.set("sort", sort);
    params.set("limit", "60");
    try {
      const data = await api<{ listings: Listing[] }>(`/api/listings?${params.toString()}`);
      setListings(data.listings);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load listings.");
    } finally {
      setLoading(false);
    }
  }, [q, category, size, colour, city, maxPrice, sort]);

  useEffect(() => {
    const timer = window.setTimeout(() => void search(), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  function reset() {
    setQ("");
    setCategory("");
    setSize("");
    setColour("");
    setCity("");
    setMaxPrice("");
    setSort("featured");
  }

  const hasFilters = Boolean(q || category || size || colour || city || maxPrice);

  return (
    <div className="wrap sc-browse">
      <div className="sc-top">
        <div className="browse-bar">
          <input className="input search-input" value={q} onChange={(event) => setQ(event.target.value)} placeholder="Search title, brand, colour, town..." aria-label="Search listings" />
          <select className="select" value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Sort">
            <option value="featured">Featured first</option>
            <option value="newest">Newest</option>
            <option value="price_low">Price: low to high</option>
            <option value="price_high">Price: high to low</option>
          </select>
          <button className="btn btn-ghost" onClick={() => setShowFilters((value) => !value)}><SlidersHorizontal size={16} /> Filters</button>
        </div>
        <div className="sc-cats" role="tablist" aria-label="Categories">
          <button role="tab" aria-selected={category === ""} className={category === "" ? "sc-cat active" : "sc-cat"} onClick={() => setCategory("")}>All</button>
          {(meta?.categories || []).map((name) => (
            <button role="tab" aria-selected={category === name} key={name} className={category === name ? "sc-cat active" : "sc-cat"} onClick={() => setCategory(name)}>{name}</button>
          ))}
        </div>
      </div>

      {showFilters && meta && (
        <div className="filters" style={{ marginTop: 12 }}>
          <label className="field">
            <span className="label">Size</span>
            <select className="select" value={size} onChange={(event) => setSize(event.target.value)}>
              <option value="">Any size</option>
              {meta.sizes.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <label className="field">
            <span className="label">Colour</span>
            <select className="select" value={colour} onChange={(event) => setColour(event.target.value)}>
              <option value="">Any colour</option>
              {meta.colours.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <label className="field">
            <span className="label">Town</span>
            <select className="select" value={city} onChange={(event) => setCity(event.target.value)}>
              <option value="">All Zimbabwe</option>
              {meta.cities.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <label className="field">
            <span className="label">Max price per day (USD)</span>
            <input className="input" type="number" min={0} value={maxPrice} onChange={(event) => setMaxPrice(event.target.value)} placeholder="e.g. 15" />
          </label>
          {hasFilters && <button className="btn btn-ghost" onClick={reset}>Clear all</button>}
        </div>
      )}

      <div className="sc-feed-head sc-results-head">
        <h2>{category || (q.trim() ? `“${q.trim()}”` : "Browse rentals")}</h2>
        {!loading && !error && (
          <span className="small muted result-count" style={{ margin: 0 }}>{listings.length} item{listings.length === 1 ? "" : "s"}{category || q.trim() ? "" : " to rent"}</span>
        )}
      </div>

      {loading ? <Spinner /> : error ? (
        <Empty title="Could not load listings" text={error}><button className="btn btn-dark" onClick={() => void search()}>Try again</button></Empty>
      ) : listings.length === 0 ? (
        <Empty title="Nothing matches yet" text="Try a different size, colour, town or price.">
          {hasFilters && <button className="btn btn-dark" onClick={reset}>Clear filters</button>}
        </Empty>
      ) : (
        <div className="grid">
          {listings.map((listing) => <ListingCard key={listing.id} listing={listing} />)}
        </div>
      )}
    </div>
  );
}
