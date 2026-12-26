import { useState } from "react";
import { Sparkles } from "lucide-react";
import { api } from "../api";
import { Empty, ListingCard, Spinner } from "../ui";
import type { Listing } from "../types";

const EXAMPLES = [
  "Red dress under $15 a day in Avondale this weekend",
  "Wedding guest outfit size M in Harare",
  "Suit for an interview under $20 a day",
  "Traditional wear in Bulawayo",
  "Nike sneakers size 42",
];

type SearchResult = {
  query: string;
  interpretation: string;
  filters: Record<string, string | number>;
  listings: Listing[];
  count: number;
};

const FILTER_LABELS: Record<string, string> = {
  category: "Category", colour: "Colour", city: "Town", suburb: "Area", max_price: "Max $/day",
  size: "Size", brand: "Brand", available_from: "From", available_to: "To", q: "Words",
};

export function SearchPage() {
  const [q, setQ] = useState("");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function run(text: string) {
    const clean = text.trim();
    if (clean.length < 2) return;
    setQ(clean);
    setLoading(true);
    setError("");
    try {
      const data = await api<SearchResult>("/api/ai/search", { body: { q: clean } });
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="wrap search-page">
      <div className="page-head">
        <span className="eyebrow"><Sparkles size={14} /> AI search</span>
        <h1 className="display">Say what you need.</h1>
        <p className="muted">Type it like you would tell a friend. We turn it into real filters and show real items for rent.</p>
      </div>
      <form className="search-big" onSubmit={(event) => { event.preventDefault(); void run(q); }}>
        <input value={q} onChange={(event) => setQ(event.target.value)} placeholder="e.g. blue suit size L in Harare under $20 a day" aria-label="Describe what you need" />
        <button className="btn btn-dark" disabled={loading}>{loading ? "Searching..." : "Search"}</button>
      </form>
      <div className="chips">
        {EXAMPLES.map((example) => (
          <button key={example} className="chip" onClick={() => void run(example)}>{example}</button>
        ))}
      </div>

      {loading && <Spinner />}
      {error && <Empty title="Search did not work" text={error} />}
      {result && !loading && (
        <section className="section">
          <div className="interpret">
            <b>{result.interpretation}</b>
            <div className="chips">
              {Object.entries(result.filters).map(([key, value]) => (
                <span className="chip static" key={key}>{FILTER_LABELS[key] || key}: {String(value)}</span>
              ))}
            </div>
          </div>
          {result.count === 0 ? (
            <Empty title="No real items match that yet" text="Try a higher price, another town, size or colour. Only real listings are shown.">
              <a className="btn btn-dark" href="#/browse">Browse all rentals</a>
            </Empty>
          ) : (
            <div className="grid">
              {result.listings.map((listing) => <ListingCard key={listing.id} listing={listing} />)}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
