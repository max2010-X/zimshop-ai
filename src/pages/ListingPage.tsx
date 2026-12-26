import { useCallback, useEffect, useMemo, useState } from "react";
import { Calendar, Heart, MapPin, MessageCircle, Phone, Share2, ShieldCheck, Truck } from "lucide-react";
import { api, photoUrl } from "../api";
import { useAuth } from "../auth";
import { shareItemWithPicture, telLink, waLink } from "../wa";
import { Empty, ListingCard, Spinner, Stars, money } from "../ui";
import type { Listing, Meta } from "../types";

function iso(date: Date): string {
  return date.toISOString().slice(0, 10);
}
function addDays(base: Date, days: number): string {
  const copy = new Date(base);
  copy.setDate(copy.getDate() + days);
  return iso(copy);
}
function absoluteUrl(url: string): string {
  try {
    return new URL(url, window.location.origin).href;
  } catch {
    return url;
  }
}

export function ListingPage({ id }: { id: string }) {
  const { account, openAuth } = useAuth();
  const [listing, setListing] = useState<Listing | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [related, setRelated] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [photoIndex, setPhotoIndex] = useState(0);
  const [wished, setWished] = useState(false);
  const [following, setFollowing] = useState(false);
  const [start, setStart] = useState(() => addDays(new Date(), 1));
  const [end, setEnd] = useState(() => addDays(new Date(), 4));
  const [busy, setBusy] = useState(false);
  const [shared, setShared] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [data, metaRes] = await Promise.all([
        api<{ listing: Listing }>(`/api/listings/${id}`),
        api<Meta>("/api/meta").catch(() => null),
      ]);
      setListing(data.listing);
      setWished(data.listing.wishlisted);
      setFollowing(data.listing.following);
      if (metaRes) setMeta(metaRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load that item.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  // "Complete the look": more items from the same category. Like other rental apps.
  useEffect(() => {
    if (!listing) return;
    let live = true;
    (async () => {
      try {
        const data = await api<{ listings: Listing[] }>(`/api/listings?category=${encodeURIComponent(listing.category)}&limit=10`);
        if (!live) return;
        setRelated(data.listings.filter((item) => item.id !== listing.id).slice(0, 4));
      } catch {
        /* the section stays hidden when this fails */
      }
    })();
    return () => {
      live = false;
    };
  }, [listing]);

  const days = useMemo(() => {
    if (!start || !end) return 0;
    const diff = Math.round((new Date(end).getTime() - new Date(start).getTime()) / 86400000);
    return Number.isFinite(diff) ? diff : 0;
  }, [start, end]);
  const subtotal = listing ? listing.price_per_day * Math.max(days, 0) : 0;
  const total = listing ? subtotal + listing.deposit_amount : 0;

  const advertLink = listing ? `${window.location.origin}${window.location.pathname}#/listing/${listing.id}` : "";
  const photoLink = listing && listing.photos[0] ? absoluteUrl(photoUrl(listing.photos[0])) : "";
  const ownerPhone = (listing?.owner.whatsapp || meta?.whatsapp_number || "").trim();
  const callHref = telLink(ownerPhone);

  const waText = useMemo(() => {
    if (!listing) return "";
    const parts = [
      `Hi ${listing.owner.name}, I want to rent "${listing.title}" from ZimShop AI.`,
      `${money(listing.price_per_day)} per day${listing.deposit_amount > 0 ? ` plus ${money(listing.deposit_amount)} refundable deposit` : ""}.`,
      listing.size ? `Size: ${listing.size}` : "",
      listing.colour ? `Colour: ${listing.colour}` : "",
      `${listing.city}${listing.suburb ? `, ${listing.suburb}` : ""}`,
      days > 0 ? `Dates: ${start} to ${end} (${days} day${days === 1 ? "" : "s"})` : "",
      days > 0 ? `Estimate: ${money(total)}` : "",
      days > 0 && days < 3 ? "I know the minimum rental is 3 days." : "",
      `Advert link: ${advertLink}`,
      photoLink ? `Photo: ${photoLink}` : "",
    ];
    return parts.filter(Boolean).join("\n");
  }, [listing, days, start, end, total, advertLink, photoLink]);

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

  async function shareAdvert() {
    if (!listing) return;
    setShared("");
    const text = `Rent "${listing.title}" for ${money(listing.price_per_day)} a day on ZimShop AI.`;
    const done = await shareItemWithPicture({ title: listing.title, text, url: advertLink, imageUrl: photoLink });
    if (!done) {
      const fallbackText = `${text}\n${advertLink}${photoLink ? `\nPhoto: ${photoLink}` : ""}`;
      window.open(`https://wa.me/?text=${encodeURIComponent(fallbackText)}`, "_blank", "noreferrer");
    } else {
      setShared("Advert ready to share with its picture.");
    }
  }

  if (loading) return <div className="wrap"><Spinner /></div>;
  if (error || !listing) {
    return <div className="wrap"><Empty title="Item not found" text={error || "This listing may have been removed."}><a className="btn btn-dark" href="#/browse">Browse rentals</a></Empty></div>;
  }

  const photos = listing.photos;
  const shareText = `${listing.title} — ${money(listing.price_per_day)}/day to rent on ZimShop AI. ${advertLink}${photoLink ? ` Photo: ${photoLink}` : ""}`;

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
              <button className="icon-btn" onClick={() => void shareAdvert()} aria-label="Share advert with picture"><Share2 size={18} /></button>
              <a className="icon-btn" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer" aria-label="Share on WhatsApp"><MessageCircle size={18} /></a>
            </div>
          </div>
          <h1 className="display listing-heading">{listing.title}</h1>
          <p className="listing-price">{money(listing.price_per_day)} <span>/ day</span></p>
          <p className="small muted">
            <ShieldCheck size={15} /> Refundable deposit {money(listing.deposit_amount)} · Minimum 3 days
          </p>
          {listing.retail_value > 0 && (
            <p className="small retail-note">Retail price {money(listing.retail_value)}. Rent it for {money(listing.price_per_day)} a day instead of buying it.</p>
          )}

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
              <button className="btn btn-ghost btn-sm" onClick={() => void messageOwner()} disabled={busy}><MessageCircle size={15} /> Inbox message</button>
            </div>
          )}

          {listing.is_owner ? (
            <div className="notice">This is your listing. Manage it in <a href="#/studio">Studio</a>.</div>
          ) : (
            <div className="booking-box wa-box">
              <h3 className="display">Book on WhatsApp or phone</h3>
              <div className="wa-product">
                {photos[0] ? <img src={photoUrl(photos[0])} alt={listing.title} /> : <span className="photo-fallback">Item</span>}
                <div className="wa-product-info">
                  <b>{listing.title}</b>
                  <span className="small">{money(listing.price_per_day)}/day{listing.deposit_amount > 0 ? ` · deposit ${money(listing.deposit_amount)}` : ""}</span>
                  <span className="tiny muted">The advert link and this picture go into your message.</span>
                </div>
              </div>
              <div className="two">
                <label className="field">
                  <span className="label"><Calendar size={14} /> From</span>
                  <input className="input" type="date" value={start} min={iso(new Date())} onChange={(event) => setStart(event.target.value)} />
                </label>
                <label className="field">
                  <span className="label"><Calendar size={14} /> Return</span>
                  <input className="input" type="date" value={end} min={addDays(new Date(start || iso(new Date())), 1)} onChange={(event) => setEnd(event.target.value)} />
                </label>
              </div>
              {days > 0 && (
                <div className="price-box">
                  <div><span>{money(listing.price_per_day)} × {days} day{days === 1 ? "" : "s"}</span><b>{money(subtotal)}</b></div>
                  <div><span>Refundable deposit</span><b>{money(listing.deposit_amount)}</b></div>
                  <div className="total"><span>Estimate to agree with owner</span><b>{money(total)}</b></div>
                  {days < 3 && <p className="error small">Minimum rental is 3 days. Agree a longer stay with the owner.</p>}
                </div>
              )}
              <div className="wa-actions">
                <a className="btn btn-wa full" href={waLink(ownerPhone, waText)} target="_blank" rel="noreferrer">
                  <MessageCircle size={17} /> Book on WhatsApp
                </a>
                {callHref && (
                  <a className="btn btn-ghost full" href={callHref}>
                    <Phone size={16} /> Call {listing.owner.name}
                  </a>
                )}
                <button type="button" className="btn btn-ghost full" onClick={() => void shareAdvert()}>
                  <Share2 size={16} /> Share advert with picture
                </button>
              </div>
              {shared && <p className="success-text">{shared}</p>}
              {!ownerPhone && (
                <p className="tiny muted">This owner has not added a WhatsApp number yet. The WhatsApp button opens WhatsApp so you can choose a contact, or send them an Inbox message.</p>
              )}
              <p className="tiny muted">
                Bookings and payments are agreed directly with the owner on WhatsApp or by phone. Do not send money before you are sure the item and the owner are real. ZimShop AI does not take payments.
              </p>
            </div>
          )}
        </div>
      </div>

      {related.length > 0 && (
        <section className="section">
          <div className="section-head">
            <div>
              <span className="eyebrow">Complete the look</span>
              <h2 className="display">You may also like</h2>
            </div>
            <a className="link-more" href={`#/browse?category=${encodeURIComponent(listing.category)}`}>More {listing.category.toLowerCase()}</a>
          </div>
          <div className="grid">
            {related.map((item) => <ListingCard key={item.id} listing={item} />)}
          </div>
        </section>
      )}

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
