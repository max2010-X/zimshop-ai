import { useCallback, useEffect, useState } from "react";
import { api, photoUrl } from "../api";
import { useAuth } from "../auth";
import { Empty, Spinner, Stars, money } from "../ui";
import type { Owner } from "../types";

type OwnerListing = {
  id: string; title: string; price_per_day: number; listing_type?: string; category: string; size: string; colour: string;
  city: string; suburb: string; photos: string[]; deposit_amount: number;
};
type OwnerReview = { id: string; rating: number; comment: string; author_name: string; created_at: string };
type Data = { owner: Owner; listings: OwnerListing[]; reviews: OwnerReview[] };

export function OwnerPage({ ownerKey }: { ownerKey: string }) {
  const { account, openAuth } = useAuth();
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [following, setFollowing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await api<Data>(`/api/owners/${ownerKey}`);
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load that owner.");
    } finally {
      setLoading(false);
    }
  }, [ownerKey]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleFollow() {
    if (!account) return openAuth();
    try {
      const result = await api<{ following: boolean }>(`/api/owners/${ownerKey}/follow`, { method: "POST" });
      setFollowing(result.following);
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Could not follow.");
    }
  }

  if (loading) return <div className="wrap"><Spinner /></div>;
  if (error || !data) {
    return <div className="wrap"><Empty title="Owner not found" text={error}><a className="btn btn-dark" href="#/browse">Browse rentals</a></Empty></div>;
  }
  const { owner, listings, reviews } = data;
  const isMe = account?.key === owner.key;

  return (
    <div className="wrap owner-page">
      <a className="back-link" href="#/browse">← Back to browse</a>
      <section className="owner-hero">
        {owner.avatar_url ? <img className="avatar xl" src={photoUrl(owner.avatar_url)} alt="" /> : <span className="avatar-letter xl">{owner.name.slice(0, 1).toUpperCase()}</span>}
        <div className="owner-hero-text">
          <span className="eyebrow">{owner.kind_label}</span>
          <h1 className="display">{owner.name} {owner.verified && <span className="verified">✓ Verified</span>}</h1>
          <p className="muted">{owner.city}{owner.suburb ? `, ${owner.suburb}` : ""} · {listings.length} item{listings.length === 1 ? "" : "s"} for rent</p>
          {owner.reviews > 0 ? (
            <p className="small"><Stars value={owner.rating} /> <span className="muted">{owner.rating} from {owner.reviews} review{owner.reviews === 1 ? "" : "s"}</span></p>
          ) : <p className="small muted">No reviews yet</p>}
          {owner.bio && <p className="owner-bio">{owner.bio}</p>}
          {!isMe && <button className="btn btn-dark btn-sm" onClick={() => void toggleFollow()}>{following ? "Following ✓" : "Follow owner"}</button>}
        </div>
      </section>

      <section className="section">
        <h2 className="display">Items listed</h2>
        {listings.length === 0 ? <Empty title="No live items" text="This owner has no items listed right now." /> : (
          <div className="grid">
            {listings.map((item) => (
              <a className="listing-card sc-card" key={item.id} href={`#/listing/${item.id}`}>
                <div className="listing-photo">
                  {item.photos[0] ? <img src={photoUrl(item.photos[0])} alt={item.title} loading="lazy" /> : <div className="photo-fallback">No photo yet</div>}
                  {item.listing_type === "sale" && <span className="badge-sale">For sale</span>}
                </div>
                <div className="listing-meta">
                  <div className="sc-tags">
                    {item.size && <span className="sc-tag">Size {item.size}</span>}
                    <span className={item.listing_type === "sale" ? "sc-tag sale" : "sc-tag"}>{item.category}</span>
                  </div>
                  <div className="listing-title">{item.title}</div>
                  <div className="sc-price">{money(item.price_per_day)}<small>{item.listing_type === "sale" ? " · for sale" : "/day"}</small></div>
                  <div className="listing-sub">{item.city}{item.suburb ? `, ${item.suburb}` : ""}</div>
                </div>
              </a>
            ))}
          </div>
        )}
      </section>

      {reviews.length > 0 && (
        <section className="section">
          <h2 className="display">Reviews from completed rentals</h2>
          <div className="reviews">
            {reviews.map((review) => (
              <div className="review" key={review.id}>
                <Stars value={review.rating} />
                <p>{review.comment || "No words, just stars."}</p>
                <span className="small muted">{review.author_name}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
