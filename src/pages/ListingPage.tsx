import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Calendar, Heart, MapPin, MessageCircle, Phone, Share2, ShieldCheck, Truck } from "lucide-react";
import { api, peekCache, peekListing, photoUrl } from "../api";
import { useAuth } from "../auth";
import { shareItemWithPicture, telLink, waLink } from "../wa";
import { Empty, ListingCard, Spinner, Stars, money } from "../ui";
import { ReportBox } from "../report";
import type { Availability, Listing, Meta, QueueEntry, Rental } from "../types";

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
function weekday(isoDate: string): string {
  return new Date(`${isoDate}T12:00:00`).toLocaleDateString(undefined, { weekday: "short" });
}

type RequestResult = {
  queued: boolean;
  message: string;
  booking?: Rental | null;
  whatsapp_text?: string;
  owner_whatsapp?: string;
  queue_position?: number;
  reserved_until?: string;
};

type QueueInfo = { waiting: number; my_position: number | null; is_owner: boolean; queue: QueueEntry[] };

export function ListingPage({ id }: { id: string }) {
  const { account, openAuth } = useAuth();
  const [listing, setListing] = useState<Listing | null>(() => peekListing(id));
  const [meta, setMeta] = useState<Meta | null>(() => peekCache<Meta>("/api/meta"));
  const [related, setRelated] = useState<Listing[]>(() => {
    const first = peekListing(id);
    if (!first) return [];
    const cached = peekCache<{ listings: Listing[] }>(`/api/listings?category=${encodeURIComponent(first.category)}&limit=10`);
    return cached ? cached.listings.filter((item) => item.id !== first.id).slice(0, 4) : [];
  });
  const [availability, setAvailability] = useState<Availability | null>(() =>
    peekCache<{ availability: Availability }>(`/api/listings/${id}/availability?days=42`)?.availability ?? null,
  );
  const [queueInfo, setQueueInfo] = useState<QueueInfo | null>(null);
  const [loading, setLoading] = useState(() => !peekListing(id));
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [photoIndex, setPhotoIndex] = useState(0);
  const [wished, setWished] = useState(() => peekListing(id)?.wishlisted ?? false);
  const [following, setFollowing] = useState(() => peekListing(id)?.following ?? false);
  const [start, setStart] = useState(() => addDays(new Date(), 1));
  const [end, setEnd] = useState(() => addDays(new Date(), 2));
  const [datesTouched, setDatesTouched] = useState(false);
  const [datesChecked, setDatesChecked] = useState(false);
  const [delivery, setDelivery] = useState(() => (peekListing(id)?.delivery === "postal" ? "postal" : "collection"));
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<RequestResult | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [shared, setShared] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);

  const load = useCallback(async () => {
    if (!peekListing(id)) setLoading(true);
    setError("");
    try {
      const [data, metaRes] = await Promise.all([
        api<{ listing: Listing }>(`/api/listings/${id}`),
        api<Meta>("/api/meta").catch(() => null),
      ]);
      setListing(data.listing);
      setWished(data.listing.wishlisted);
      setFollowing(data.listing.following);
      setDelivery(data.listing.delivery === "postal" ? "postal" : "collection");
      if (metaRes) setMeta(metaRes);
    } catch (err) {
      if (!peekListing(id)) setError(err instanceof Error ? err.message : "Could not load that item.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadAvailability = useCallback(async () => {
    try {
      const res = await api<{ availability: Availability }>(`/api/listings/${id}/availability?days=42`);
      setAvailability(res.availability);
    } catch {
      /* the calendar hides when this fails */
    }
  }, [id]);

  // If the first calendar load lands on reserved days, start from the next free day.
  useEffect(() => {
    if (datesChecked || datesTouched || !availability || availability.days.length === 0) return;
    setDatesChecked(true);
    const days = availability.days;
    const busy = days.some((d) => d.date >= start && d.date < end && !d.available);
    if (busy) {
      const firstDay = days[0].date;
      const free = availability.next_available >= firstDay ? availability.next_available : firstDay;
      setStart(free);
      setEnd(addDays(new Date(`${free}T12:00:00`), 1));
    }
  }, [availability, datesChecked, datesTouched, start, end]);

  const loadQueue = useCallback(async () => {
    if (!account) {
      setQueueInfo(null);
      return;
    }
    try {
      const res = await api<QueueInfo>(`/api/listings/${id}/queue`);
      setQueueInfo(res);
    } catch {
      setQueueInfo(null);
    }
  }, [account, id]);

  useEffect(() => {
    void loadAvailability();
    void loadQueue();
  }, [loadAvailability, loadQueue]);

  // "Complete the look": more items from the same category.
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

  const deliveryOptions = useMemo(() => {
    if (!listing) return [] as { value: string; label: string }[];
    if (listing.delivery === "collection") return [{ value: "collection", label: "Collection in person" }];
    if (listing.delivery === "postal") return [{ value: "postal", label: "Courier delivery" }];
    return [{ value: "collection", label: "Collection in person" }, { value: "postal", label: "Courier delivery" }];
  }, [listing]);

  function pickStart(date: string) {
    setDatesTouched(true);
    setStart(date);
    const minEnd = addDays(new Date(`${date}T12:00:00`), 1);
    if (!end || end <= date || end < minEnd) setEnd(minEnd);
    setResult(null);
  }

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
    const text = listing.listing_type === "sale"
      ? `Buy "${listing.title}" for ${money(listing.price_per_day)} on ZimShop AI.`
      : `Rent "${listing.title}" for ${money(listing.price_per_day)} a day on ZimShop AI.`;
    const done = await shareItemWithPicture({ title: listing.title, text, url: advertLink, imageUrl: photoLink });
    if (!done) {
      const fallbackText = `${text}\n${advertLink}${photoLink ? `\nPhoto: ${photoLink}` : ""}`;
      window.open(`https://wa.me/?text=${encodeURIComponent(fallbackText)}`, "_blank", "noreferrer");
    } else {
      setShared("Advert ready to share with its picture.");
    }
  }

  async function submitRequest(event: React.FormEvent) {
    event.preventDefault();
    if (!listing) return;
    if (!account) return openAuth("login");
    if (!termsAccepted) {
      setFormError("Please read and accept the Terms and Conditions before sending a rental request.");
      return;
    }
    setFormError("");
    setResult(null);
    setSubmitting(true);
    try {
      const res = await api<RequestResult>("/api/rental-requests", {
        body: {
          listing_id: listing.id,
          start_date: start,
          end_date: end,
          delivery_method: delivery,
          delivery_address: delivery === "postal" ? address.trim() : "",
          note: note.trim(),
        },
      });
      setResult(res);
      await Promise.all([loadAvailability(), loadQueue()]);
      if (!res.queued && res.whatsapp_text) {
        const link = waLink(res.owner_whatsapp || ownerPhone, res.whatsapp_text);
        window.open(link, "_blank", "noreferrer");
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not send the rental request.");
      await Promise.all([loadAvailability(), loadQueue()]);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <div className="wrap"><Spinner /></div>;
  if (error || !listing) {
    return <div className="wrap"><Empty title="Item not found" text={error || "This listing may have been removed."}><a className="btn btn-dark" href="#/browse">Browse rentals</a></Empty></div>;
  }

  const photos = listing.photos;
  const isSale = listing.listing_type === "sale";
  const shareText = isSale
    ? `${listing.title} — ${money(listing.price_per_day)} to buy on ZimShop AI. ${advertLink}${photoLink ? ` Photo: ${photoLink}` : ""}`
    : `${listing.title} — ${money(listing.price_per_day)}/day to rent on ZimShop AI. ${advertLink}${photoLink ? ` Photo: ${photoLink}` : ""}`;
  const orderText = isSale ? `Hi, I want to buy "${listing.title}" for ${money(listing.price_per_day)} on ZimShop AI.\nAdvert: ${advertLink}${photoLink ? `\nPhoto: ${photoLink}` : ""}` : "";
  const orderLink = isSale ? waLink(ownerPhone, orderText) : "";
  const calendarDays = availability?.days.slice(0, 35) || [];
  const resultWaLink = result?.whatsapp_text ? waLink(result.owner_whatsapp || ownerPhone, result.whatsapp_text) : "";

  return (
    <div className="wrap listing-page">
      <a className="back-link" href="#/browse">← Back to browse</a>
      <div className="listing-layout">
        <div className="gallery">
          <div className="gallery-main">
            {photos[photoIndex] ? (
              <img src={photoUrl(photos[photoIndex])} alt={listing.title} fetchPriority="high" decoding="async" />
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
          <p className="listing-price">{money(listing.price_per_day)} <span>{isSale ? "to buy" : "/ day"}</span></p>
          {!isSale && (
            <p className="small muted">
              <ShieldCheck size={15} /> Refundable deposit {money(listing.deposit_amount)} · Minimum 1 day
            </p>
          )}
          {!isSale && listing.retail_value > 0 && (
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
              <button className="btn btn-ghost btn-sm danger" onClick={() => setReportOpen((value) => !value)}><AlertTriangle size={15} /> Report</button>
            </div>
          )}
          {reportOpen && account && !listing.is_owner && (
            <ReportBox listingId={listing.id} title={`Report "${listing.title}"`} onCancel={() => setReportOpen(false)} />
          )}

          {/* Availability calendar: only for rentals. Sale items are ordered on WhatsApp. */}
          {!isSale && (
          <div className="booking-box">
            <div className="row between">
              <h3 className="display"><Calendar size={18} /> Availability calendar</h3>
              {availability && <span className="small muted">Next free day: {availability.next_available}{availability.queue_waiting > 0 ? ` · ${availability.queue_waiting} in queue` : ""}</span>}
            </div>
            {calendarDays.length > 0 ? (
              <>
                <div className="cal-legend small muted">
                  <span><i className="cal-dot free" /> Free</span>
                  <span><i className="cal-dot taken" /> Reserved</span>
                </div>
                <div className="calendar-grid" aria-label="Item availability calendar">
                  {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((name) => <span className="cal-head" key={name}>{name}</span>)}
                  {Array.from({ length: (new Date(`${calendarDays[0].date}T12:00:00`).getDay() + 6) % 7 }).map((_, index) => <span key={`pad-${index}`} className="cal-pad" />)}
                  {calendarDays.map((day) => {
                    const selected = day.date === start || (day.date > start && day.date < end);
                    const edge = day.date === start || day.date === end;
                    return (
                      <button
                        type="button"
                        key={day.date}
                        className={`cal-day${day.available ? "" : " taken"}${selected ? " selected" : ""}${edge ? " edge" : ""}`}
                        disabled={!day.available || listing.is_owner}
                        onClick={() => pickStart(day.date)}
                        title={day.available ? `Free on ${day.date}` : `Reserved on ${day.date}`}
                      >
                        <b>{Number(day.date.slice(8))}</b>
                        <span>{weekday(day.date).slice(0, 1)}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : <p className="small muted">Calendar is loading...</p>}
            {queueInfo && queueInfo.waiting > 0 && (
              <p className="small">
                Waiting queue: <b>{queueInfo.waiting}</b> {queueInfo.my_position ? `· You are number ${queueInfo.my_position}` : ""}
              </p>
            )}
            {queueInfo?.is_owner && queueInfo.queue.length > 0 && (
              <div className="queue-mini">
                {queueInfo.queue.map((entry) => (
                  <div key={entry.id} className="small">#{entry.position} {entry.renter?.name || "Renter"} · {entry.start_date} to {entry.end_date} · {entry.status_label}</div>
                ))}
              </div>
            )}
          </div>
          )}

          {listing.is_owner ? (
            <div className="notice">This is your listing. Manage it in <a href="#/studio">Studio</a>, and approve or decline requests in your <a href="#/dashboard">Dashboard</a>.</div>
          ) : isSale ? (
            <div className="booking-box wa-box">
              <h3 className="display">Buy this item on WhatsApp</h3>
              <p className="small muted">This item is for sale. Message the seller on WhatsApp to agree on the price, delivery and payment. ZimShop AI does not take online payments.</p>
              <div className="price-box">
                <div><span>Selling price</span><b>{money(listing.price_per_day)}</b></div>
                {listing.retail_value > 0 && <div><span>Retail price</span><b>{money(listing.retail_value)}</b></div>}
              </div>
              <div className="wa-actions">
                <a className="btn btn-wa full" href={orderLink} target="_blank" rel="noreferrer"><MessageCircle size={17} /> Order on WhatsApp</a>
                {callHref && <a className="btn btn-ghost full" href={callHref}><Phone size={16} /> Call {listing.owner.name}</a>}
                <button type="button" className="btn btn-ghost full" onClick={() => void messageOwner()} disabled={busy}><MessageCircle size={15} /> Inbox message</button>
              </div>
              {!ownerPhone && <p className="tiny muted">The seller has not added a WhatsApp number yet. Use the Inbox message button instead.</p>}
            </div>
          ) : (
            <form className="booking-box wa-box" onSubmit={submitRequest}>
              <h3 className="display">Request this rental</h3>
              <div className="two">
                <label className="field">
                  <span className="label"><Calendar size={14} /> Collection date</span>
                  <input className="input" type="date" value={start} min={iso(new Date())} onChange={(event) => pickStart(event.target.value)} required />
                </label>
                <label className="field">
                  <span className="label"><Calendar size={14} /> Return date</span>
                  <input className="input" type="date" value={end} min={addDays(new Date(`${start || iso(new Date())}T12:00:00`), 1)} onChange={(event) => { setDatesTouched(true); setEnd(event.target.value); setResult(null); }} required />
                </label>
              </div>
              <div className="field">
                <span className="label">Handover</span>
                <div className="seg">
                  {deliveryOptions.map((option) => (
                    <button type="button" key={option.value} className={delivery === option.value ? "seg-btn active" : "seg-btn"} onClick={() => setDelivery(option.value)}>{option.label}</button>
                  ))}
                </div>
              </div>
              {delivery === "postal" && (
                <label className="field">
                  <span className="label">Delivery address (street, suburb, town, phone)</span>
                  <input className="input" value={address} onChange={(event) => setAddress(event.target.value)} required maxLength={300} placeholder="e.g. 14 Samora Machel Ave, Harare, 0771 234 567" />
                </label>
              )}
              <label className="field">
                <span className="label">Additional instructions (optional)</span>
                <textarea className="textarea" rows={2} value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} placeholder="Collection time, fit notes, return plan..." />
              </label>
              {days > 0 && (
                <div className="price-box">
                  <div><span>{money(listing.price_per_day)} × {days} day{days === 1 ? "" : "s"}</span><b>{money(subtotal)}</b></div>
                  <div><span>Refundable deposit</span><b>{money(listing.deposit_amount)}</b></div>
                  <div className="total"><span>Estimated total</span><b>{money(total)}</b></div>
                  {days < 1 && <p className="error small">Minimum rental is 1 day. Choose a later return date.</p>}
                </div>
              )}
              {!account && (
                <div className="notice">
                  <b>Sign in to send a rental request</b>
                  <p className="small">Create an account or sign in to hold dates. <button type="button" className="link-btn" onClick={() => openAuth("login")}>Sign in</button> or <button type="button" className="link-btn" onClick={() => openAuth("register")}>create account</button>.</p>
                </div>
              )}
              {formError && <p className="error">{formError}</p>}
              {result && (
                result.queued ? (
                  <div className="notice warn">
                    <b>Item reserved for those dates</b>
                    <p className="small">{result.message}</p>
                    {result.queue_position && <p className="small">Your queue position: <b>#{result.queue_position}</b>{result.reserved_until ? ` · Item currently reserved until ${result.reserved_until}` : ""}. We will notify you when it is free.</p>}
                    <a className="btn btn-ghost btn-sm" href="#/dashboard">Open Dashboard</a>
                  </div>
                ) : (
                  <div className="notice success">
                    <b>Rental request {result.booking?.ref} submitted</b>
                    <p className="small">{result.message}</p>
                    {result.whatsapp_text && (
                      <>
                        <pre className="wa-preview">{result.whatsapp_text}</pre>
                        <div className="row">
                          <a className="btn btn-wa btn-sm" href={resultWaLink} target="_blank" rel="noreferrer"><MessageCircle size={15} /> Open WhatsApp with request details</a>
                          {callHref && <a className="btn btn-ghost btn-sm" href={callHref}><Phone size={15} /> Call {listing.owner.name}</a>}
                          <a className="btn btn-ghost btn-sm" href="#/dashboard">View in Dashboard</a>
                        </div>
                      </>
                    )}
                  </div>
                )
              )}
              <label className="field" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <input type="checkbox" checked={termsAccepted} onChange={(event) => setTermsAccepted(event.target.checked)} />
                <span className="small">I have read and accept the <a href="#/terms" target="_blank" rel="noreferrer">Terms and Conditions</a>.</span>
              </label>
              <div className="wa-actions">
                <button className="btn btn-dark full" disabled={submitting || days < 1}>
                  <Calendar size={17} /> {submitting ? "Sending request..." : "Submit rental request"}
                </button>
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
              <p className="tiny muted">
                Your request holds the dates while the owner reviews it. The first valid request gets priority. If the dates are taken, you join the waiting queue automatically. ZimShop AI does not take online payments: agree rent and deposit directly with the owner. Never send money before you are sure the item and the owner are real.
              </p>
            </form>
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
