import { useEffect, useState } from "react";
import { MapPin, Package, User as UserIcon } from "lucide-react";
import { api, photoUrl } from "../api";
import { Empty, ListingCard, Spinner, money } from "../ui";
import type { Listing, Owner } from "../types";

type OwnerProfile = Owner & { bio: string; interests: string[] };
type OwnerResponse = { owner: OwnerProfile; listings: Listing[] };

export function OwnerPage({ ownerKey }: { ownerKey: string }) {
  const [data, setData] = useState<OwnerResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError("");
    (async () => {
      try {
        const res = await api<OwnerResponse>(`/api/owners/${ownerKey}`);
        if (live) setData(res);
      } catch (err) {
        if (live) setError(err instanceof Error ? err.message : "Could not load this owner.");
      } finally {
        if (live) setLoading(false);
      }
    })();
    return () => { live = false; };
  }, [ownerKey]);

  if (loading) return <div className="wrap"><Spinner /></div>;
  if (error || !data) {
    return <div className="wrap"><Empty title="Owner not found" text={error || "This owner may have been removed."}><a className="btn btn-dark" href="#/browse">Browse rentals</a></Empty></div>;
  }

  const { owner, listings } = data;
  const active = listings.filter((item) => item.is_active);

  return (
    <div className="wrap owner-page">
      <a className="back-link" href="#/browse">← Back to browse</a>
      <section className="owner-hero">
        <div className="owner-avatar">
          {owner.avatar_url ? (
            <img src={photoUrl(owner.avatar_url)} alt={owner.name} />
          ) : (
            <span className="avatar-letter lg">{owner.name.slice(0, 1).toUpperCase()}</span>
          )}
        </div>
        <div className="owner-info">
          <h1 className="display">{owner.name}</h1>
          <p className="small muted">{owner.kind_label} · {owner.city || "Zimbabwe"}</p>
          {owner.verified && <span className="verified">Verified lender</span>}
          {owner.bio && <p className="owner-bio">{owner.bio}</p>}
          {owner.interests.length > 0 && (
            <div className="chips">
              {owner.interests.map((tag) => <span className="chip static" key={tag}>{tag}</span>)}
            </div>
          )}
          <p className="small"><MapPin size={14} /> {owner.city || "Zimbabwe"}</p>
          {owner.whatsapp && <p className="small">WhatsApp: {owner.whatsapp}</p>}
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <div>
            <span className="eyebrow">Wardrobe</span>
            <h2 className="display">Items from {owner.name}</h2>
          </div>
          <span className="small muted">{active.length} live</span>
        </div>
        {active.length === 0 ? (
          <Empty title="No live items yet" text="This owner has not listed anything available right now." />
        ) : (
          <div className="grid">
            {active.map((listing) => <ListingCard key={listing.id} listing={listing} />)}
          </div>
        )}
      </section>

      <section className="section">
        <div className="section-head">
          <div>
            <span className="eyebrow">Trust</span>
            <h2 className="display">Reviews</h2>
          </div>
        </div>
        {owner.reviews > 0 ? (
          <div className="reviews">
            <p><b>{owner.rating.toFixed(1)}</b> out of 5 · {owner.reviews} review{owner.reviews === 1 ? "" : "s"}</p>
          </div>
        ) : (
          <p className="muted small">No reviews yet for this owner.</p>
        )}
      </section>

      <p className="tiny muted center">ZimShop AI does not take online payments. Agree rent and deposit directly with the owner. Never send money before you are sure the item and the owner are real.</p>
    </div>
  );
}
