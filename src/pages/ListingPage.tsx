import { useCallback, useEffect, useMemo, useState } from "react";
import { Calendar, Heart, MapPin, MessageCircle, ShieldCheck, Share2, Truck } from "lucide-react";
import { api, photoUrl } from "../api";
import { useAuth } from "../auth";
import { Empty, Spinner, Stars, money } from "../ui";
import type { Listing } from "../types";

function iso(date: Date): string {
  return date.toISOString().slice(0, 10);
}
function addDays(base: Date, days: number): string {
  const copy = new Date(base);
  copy.setDate(copy.getDate() + days);
  return iso(copy);
}

export function ListingPage({ id }: { id: string }) {
  const { account, openAuth } = useAuth();
  const [listing, setListing] = useState<Listing | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [photoIndex, setPhotoIndex] = useState(0);
  const [wished, setWished] = useState(false);
  const [following, setFollowing] = useState(false);
  const [start, setStart] = useState(() => addDays(new Date(), 1));
  const [end, setEnd] = useState(() => addDays(new Date(), 4));
  const [delivery, setDelivery] = useState("collection");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [bookingDone, setBookingDone] = useState(false);
  const [formError, setFormError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await api<{ listing: Listing }>(`/api/listings/${id}`);
      setListing(data.listing);
      setWished(data.listing.wishlisted);
      setFollowing(data.listing.following);
      setDelivery(data.listing.delivery === "postal" ? "postal" : "collection");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load that item.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const days = useMemo(() => {
    if (!start || !end) return 0;
    const diff = Math.round((new Date(end).getTime() - new Date(start).getTime()) / 86400000);
    return Number.isFinite(diff) ? diff : 0;
  }, [start, end]);
  const subtotal = listing ? listing.price_per_day * Math.max(days, 0) : 0;
  const total = listing ? subtotal + listing.deposit_amount : 0;

  async function toggleWish() {
    if (!account) return openAuth();
    try {
      const data = await api<{ wishlisted: boolean }>(`/api/listings/${id}/wishlist`, { method: "POST" });
      setWished(data.wishlisted);
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Could not save.");
    }
  }

  async function toggleFollow() {
    if (!account || !listing) return openAuth();
    try {
      const data = await api<{ following: boolean }>(`/api/owners/${listing.owner.key}/follow`, { method: "POST" });
      setFollowing(data.following);
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Could not follow.");
    }
  }

  async function messageOwner() {
    if (!account || !listing) return openAuth();
    setBusy(true);
    try {
      const data = await api<{ conversation: { id: string } }>("/api/conversations", {
        body: { listing_id: listing.id, message: `Hi, I'm interested in "${listing.title}". Is it free for my dates?` },
      });
      window.location.hash = `#/inbox/${data.conversation.id}`;
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Could not open the chat.");
    } finally {
      setBusy(false);
    }
  }

  async function requestBooking(event: React.FormEvent) {
    event.preventDefault();
    if (!account) return openAuth();
    if (!listing) return;
    setFormError("");
    if (days < 3) {
      setFormError("The minimum rental is 3 days. Pick a later return date.");
      return;
    }
    if (delivery === "postal" && !address.trim()) {
      setFormError("Add your delivery address, town and phone number.");
      return;
    }
    setBusy(true);
    try {
      await api("/api/bookings", {
        body: { listing_id: listing.id, start_date: start, end_date: end, delivery_method: delivery, delivery_address: address, note },
      });
      setBookingDone(true);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not send the request.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="wrap"><Spinner /></div>;
  if (error || !listing) {
    return <div className="wrap"><Empty title="Item not found" text={error || "This listing may have been removed."}><a className="btn btn-dark" href="#/browse">Browse rentals</a></Empty></div>;
  }

  const photos = listing.photos;
  const shareText = `${listing.title} — ${money(listing.price_per_day)}/day to rent on ZimShop AI. ${window.location.href}`;

  return (
    <div className="wrap listing-page">
      <a className="back-link" href="#/browse">← Back to browse</a>
      <div className="listing-layout">
        <div className="gallery">
          <div className="gallery-main">
            {photos[photoIndex] ? (
              <img src={photoUrl(photos[photoIndex])} alt={listing.title} />
            ) : (
              <div className="photo-fallback">No photo yet</div>
            )}
            {listing.featured && <span className="badge-feature">Featured</span>}
          </div>
          {photos.length > 1 && (
            <div className="gallery-thumbs">
              {photos.map((photo, index) => (
                <button key={photo} className={index === photoIndex ? "thumb active" : "thumb"} onClick={() => setPhotoIndex(index)} aria-label={`Photo ${index + 1}`}>
                  <img src={photoUrl(photo)} alt="" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="listing-info">
          <div className="row between">
            <span className="chip static">{listing.category}</span>
            <div className="row">
              <button className="icon-btn" onClick={() => void toggleWish()} aria-label="Wishlist"><Heart size={19} fill={wished ? "currentColor" : "none"} /></button>
              <a className="icon-btn" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer" aria-label="Share on WhatsApp"><Share2 size={18} /></a>
            </div>
          </div>
          <h1 className="display listing-heading">{listing.title}</h1>
          <p className="listing-price">{money(listing.price_per_day)} <span>/ day</span></p>
          <p className="small muted">
            <ShieldCheck size={15} /> Refundable deposit {money(listing.deposit_amount)} · Minimum 3 days
          </p>

          {listing.description && <p className="listing-desc">{listing.description}</p>}

          <div className="detail-grid">
            <div><span>Size</span><b>{listing.size || "—"}</b></div>
            <div><span>Colour</span><b>{listing.colour || "—"}</b></div>
            <div><span>Brand</span><b>{listing.brand || "—"}</b></div>
            <div><span>Condition</span><b>{listing.condition}</b></div>
            <div><span>Category</span><b>{listing.category}</b></div>
            <div><span>Retail value</span><b>{listing.retail_value ? money(listing.retail_value) : "—"}</b></div>
          </div>

          <p className="small"><MapPin size={15} /> {listing.city}{listing.suburb ? `, ${listing.suburb}` : ""}</p>
          <p className="small"><Truck size={15} /> {listing.delivery === "both" ? "Collection in person or courier delivery" : listing.delivery === "postal" ? "Courier delivery" : "Collection in person"}</p>

          <a className="owner-card" href={`#/owner/${listing.owner.key}`}>
            {listing.owner.avatar_url ? (
              <img className="avatar" src={photoUrl(listing.owner.avatar_url)} alt="" />
            ) : (
              <span className="avatar-letter">{listing.owner.name.slice(0, 1).toUpperCase()}</span>
            )}
            <div>
              <b>{listing.owner.name}</b> {listing.owner.verified && <span className="verified">· Verified</span>}
              <div className="small muted">{listing.owner.kind_label} · {listing.owner.city || "Zimbabwe"}</div>
              <div className="small">
                {listing.owner.reviews > 0 ? (<><Stars value={listing.owner.rating} /> <span className="muted">({listing.owner.reviews})</span></>) : (<span className="muted">No reviews yet</span>)}
              </div>
            </div>
          </a>
          {!listing.is_owner && (
            <div className="row">
              <button className="btn btn-ghost btn-sm" onClick={() => void toggleFollow()}>{following ? "Following ✓" : "Follow owner"}</button>
              <button className="btn btn-ghost btn-sm" onClick={() => void messageOwner()} disabled={busy}><MessageCircle size={15} /> Message</button>
            </div>
          )}

          {listing.is_owner ? (
            <div className="notice">This is your listing. Manage it in <a href="#/studio">Studio</a>.</div>
          ) : bookingDone ? (
            <div className="notice success">
              <b>Request sent to {listing.owner.name}.</b>
              <p className="small">You pay only after the owner accepts. Track every step in <a href="#/bookings">Bookings</a>.</p>
            </div>
          ) : (
            <form className="booking-box" onSubmit={requestBooking}>
              <h3 className="display">Rent this item</h3>
              <div className="two">
                <label className="field">
                  <span className="label"><Calendar size={14} /> From</span>
                  <input className="input" type="date" value={start} min={iso(new Date())} onChange={(event) => setStart(event.target.value)} required />
                </label>
                <label className="field">
                  <span className="label"><Calendar size={14} /> Return</span>
                  <input className="input" type="date" value={end} min={addDays(new Date(start || iso(new Date())), 3)} onChange={(event) => setEnd(event.target.value)} required />
                </label>
              </div>
              <div className="field">
                <span className="label">How will you get it?</span>
                <div className="seg">
                  {(listing.delivery === "both" || listing.delivery === "collection") && (
                    <button type="button" className={delivery === "collection" ? "seg-btn active" : "seg-btn"} onClick={() => setDelivery("collection")}>Collect in person</button>
                  )}
                  {(listing.delivery === "both" || listing.delivery === "postal") && (
                    <button type="button" className={delivery === "postal" ? "seg-btn active" : "seg-btn"} onClick={() => setDelivery("postal")}>Courier delivery</button>
                  )}
                </div>
              </div>
              {delivery === "postal" && (
                <label className="field">
                  <span className="label">Delivery address (street, town, phone)</span>
                  <textarea className="textarea" value={address} onChange={(event) => setAddress(event.target.value)} rows={2} maxLength={300} required />
                </label>
              )}
              <label className="field">
                <span className="label">Note for the owner (optional)</span>
                <input className="input" value={note} onChange={(event) => setNote(event.target.value)} maxLength={400} placeholder="e.g. Wedding on Saturday" />
              </label>
              <div className="price-box">
                <div><span>{money(listing.price_per_day)} × {Math.max(days, 0)} day{days === 1 ? "" : "s"}</span><b>{money(subtotal)}</b></div>
                <div><span>Refundable deposit</span><b>{money(listing.deposit_amount)}</b></div>
                <div className="total"><span>Total after approval</span><b>{money(total)}</b></div>
                {days > 0 && days < 3 && <p className="error small">Minimum rental is 3 days.</p>}
              </div>
              {formError && <p className="error">{formError}</p>}
              <button className="btn btn-dark full" disabled={busy}>{busy ? "Sending..." : account ? "Send rental request" : "Sign in to request"}</button>
              <p className="tiny muted">You do not pay now. The owner accepts first, then you pay rent and deposit. A person checks the payment before it is marked paid.</p>
            </form>
          )}
        </div>
      </div>

      {listing.listing_reviews && listing.listing_reviews.length > 0 && (
        <section className="section">
          <h2 className="display">Reviews for this item</h2>
          <div className="reviews">
            {listing.listing_reviews.map((review) => (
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
