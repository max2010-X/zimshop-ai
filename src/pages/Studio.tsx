import { useCallback, useEffect, useState } from "react";
import { Plus, Sparkles, Trash2 } from "lucide-react";
import { api, photoUrl, uploadPhoto } from "../api";
import { useAuth } from "../auth";
import { Empty, Spinner, money } from "../ui";
import type { Listing, Meta } from "../types";

type Summary = {
  listings_total: number; listings_active: number; requests_waiting?: number; active_rentals?: number;
};

type Payload = {
  title: string; description: string; category: string; size: string; colour: string; brand: string;
  condition: string; listing_type: string; price_per_day: number; deposit_amount: number; retail_value: number;
  city: string; suburb: string; delivery: string; photos: string[]; is_active: boolean;
};

function toPayload(listing: Listing): Payload {
  return {
    title: listing.title, description: listing.description, category: listing.category, size: listing.size,
    colour: listing.colour, brand: listing.brand, condition: listing.condition,
    listing_type: (listing as any).listing_type || "rent",
    price_per_day: listing.price_per_day, deposit_amount: listing.deposit_amount,
    retail_value: listing.retail_value, city: listing.city, suburb: listing.suburb,
    delivery: listing.delivery, photos: listing.photos, is_active: listing.is_active,
  };
}

export function Studio() {
  const { account, openAuth } = useAuth();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [listings, setListings] = useState<Listing[]>([]);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Listing | null>(null);

  const load = useCallback(async () => {
    if (!account) return;
    setLoading(true);
    setError("");
    try {
      const [summaryRes, listingsRes, metaRes] = await Promise.all([
        api<Summary>("/api/studio/summary"),
        api<{ listings: Listing[] }>("/api/studio/listings"),
        api<Meta>("/api/meta"),
      ]);
      setSummary(summaryRes);
      setListings(listingsRes.listings);
      setMeta(metaRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load Studio.");
    } finally {
      setLoading(false);
    }
  }, [account]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleActive(listing: Listing) {
    try {
      await api(`/api/listings/${listing.id}`, { method: "PATCH", body: { ...toPayload(listing), is_active: !listing.is_active } });
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the listing.");
    }
  }

  async function remove(listing: Listing) {
    if (!window.confirm(`Delete “${listing.title}”? This cannot be undone.`)) return;
    try {
      await api(`/api/listings/${listing.id}`, { method: "DELETE" });
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete the listing.");
    }
  }

  function openForm(listing: Listing | null) {
    setEditing(listing);
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  if (!account) {
    return (
      <div className="wrap signin-page">
        <Empty title="Sign in to open your Studio" text="Lend clothes from your wardrobe, boutique or shop. List in under two minutes.">
          <button className="btn btn-dark" onClick={() => openAuth("login")}>Sign in</button>
          <button className="btn btn-ghost" onClick={() => openAuth("register")}>Create account</button>
        </Empty>
      </div>
    );
  }

  return (
    <div className="wrap studio-page">
      <div className="page-head row between wrap-row">
        <div>
          <span className="eyebrow">Lender Studio</span>
          <h1 className="display">Your wardrobe business</h1>
          <p className="muted">List items. Renters send rental requests with dates. You approve or decline them in your Dashboard.</p>
        </div>
        <button className="btn btn-dark" onClick={() => openForm(null)}><Plus size={17} /> List an item</button>
      </div>

      {summary && (
        <div className="stat-grid">
          <div className="stat"><span>Live listings</span><b>{summary.listings_active}<small> / {summary.listings_total}</small></b></div>
          <div className="stat accent"><span>All listings</span><b>{summary.listings_total}</b></div>
        </div>
      )}

      <div className="notice studio-notice">
        <b>How rentals work</b>
        <p className="small">
          Renters pick dates on your listing and submit a rental request. The dates are held for the first valid request.
          Approve or decline requests in your <a href="#/dashboard">Dashboard</a>. When you cancel, decline or finish a rental, the next person in the waiting queue is notified automatically.
          Add your WhatsApp / phone number in <a href="#/profile">Profile</a>. Every listing is checked for duplicates before it goes live.
        </p>
      </div>

      {error && <p className="error">{error}</p>}

      {formOpen && meta && (
        <ListingForm
          listing={editing}
          meta={meta}
          onCancel={() => setFormOpen(false)}
          onSaved={() => {
            setFormOpen(false);
            setEditing(null);
            void load();
          }}
        />
      )}

      {loading ? <Spinner /> : (
        listings.length === 0 ? (
          <Empty title="No listings yet" text="Add your first piece with up to 4 photos. You set the price per day and the deposit.">
            <button className="btn btn-dark" onClick={() => openForm(null)}><Plus size={17} /> List an item</button>
          </Empty>
        ) : (
          <div className="studio-list">
            {listings.map((listing) => (
              <div className="studio-row" key={listing.id}>
                <a className="studio-photo" href={`#/listing/${listing.id}`}>
                  {listing.photos[0] ? <img src={photoUrl(listing.photos[0])} alt="" /> : <span className="photo-fallback">No photo</span>}
                </a>
                <div className="studio-info">
                  <b>{listing.title}</b>
                  <span className="small muted">{listing.category} · {listing.size || "Size n/a"} · {listing.city}</span>
                  <span className="price-line">{(listing as any).listing_type === "sale" ? `For sale · ${money(listing.price_per_day)}` : `${money(listing.price_per_day)} / day · deposit ${money(listing.deposit_amount)}`}</span>
                  <span className={listing.is_active ? "status status-completed" : "status status-declined"}>{listing.is_active ? "Live" : "Hidden"}</span>
                  {(listing as any).listing_type === "sale" && <span className="status">For sale</span>}
                </div>
                <div className="studio-actions">
                  <a className="btn btn-ghost btn-sm" href={`#/listing/${listing.id}`}>View</a>
                  <button className="btn btn-ghost btn-sm" onClick={() => openForm(listing)}>Edit</button>
                  <button className="btn btn-ghost btn-sm" onClick={() => void toggleActive(listing)}>{listing.is_active ? "Hide" : "Show"}</button>
                  <button className="btn btn-ghost btn-sm danger" onClick={() => void remove(listing)} aria-label="Delete listing"><Trash2 size={15} /></button>
                </div>
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
}

function ListingForm({ listing, meta, onCancel, onSaved }: {
  listing: Listing | null; meta: Meta; onCancel: () => void; onSaved: () => void;
}) {
  const base = listing ? toPayload(listing) : null;
  const [title, setTitle] = useState(base?.title || "");
  const [description, setDescription] = useState(base?.description || "");
  const [category, setCategory] = useState(base?.category || meta.categories[0]);
  const [size, setSize] = useState(base?.size || "");
  const [colour, setColour] = useState(base?.colour || "");
  const [brand, setBrand] = useState(base?.brand || "");
  const [condition, setCondition] = useState(base?.condition || meta.conditions[2] || "Good");
  const [listingType, setListingType] = useState(base?.listing_type || "rent");
  const [price, setPrice] = useState(base ? String(base.price_per_day) : "");
  const [deposit, setDeposit] = useState(base ? String(base.deposit_amount) : "");
  const [retailValue, setRetailValue] = useState(base ? String(base.retail_value) : "");
  const [city, setCity] = useState(base?.city || meta.cities[0]);
  const [suburb, setSuburb] = useState(base?.suburb || "");
  const [delivery, setDelivery] = useState(base?.delivery || "collection");
  const [photos, setPhotos] = useState<string[]>(base?.photos || []);
  const [uploading, setUploading] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);

  async function addPhotos(files: FileList | null) {
    if (!files || files.length === 0) return;
    const room = meta.max_photos - photos.length;
    if (room <= 0) {
      setError(`You can add up to ${meta.max_photos} photos.`);
      return;
    }
    setUploading(true);
    setError("");
    try {
      const uploaded: string[] = [];
      for (const file of Array.from(files).slice(0, room)) {
        uploaded.push(await uploadPhoto(file, "photo"));
      }
      setPhotos((current) => [...current, ...uploaded].slice(0, meta.max_photos));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Photo did not upload.");
    } finally {
      setUploading(false);
    }
  }

  async function writeWithAi() {
    setAiBusy(true);
    setError("");
    try {
      const data = await api<{ description: string }>("/api/ai/describe", {
        body: { title, category, colour, brand, size, condition, notes: description.slice(0, 300) },
      });
      setDescription(data.description);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not write the description.");
    } finally {
      setAiBusy(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (photos.length === 0) {
      setError("Add at least one photo of the item.");
      return;
    }
    if (!termsAccepted) {
      setError("Please read and accept the Terms and Conditions before saving a listing.");
      return;
    }
    setBusy(true);
    const payload: Payload = {
      title: title.trim(), description: description.trim(), category, size, colour: colour.trim(), brand: brand.trim(),
      condition, listing_type: listingType, price_per_day: Number(price), deposit_amount: listingType === "sale" ? 0 : Number(deposit || 0), retail_value: Number(retailValue || 0),
      city, suburb: suburb.trim(), delivery, photos, is_active: base?.is_active ?? true,
    };
    try {
      if (listing) {
        await api(`/api/listings/${listing.id}`, { method: "PATCH", body: payload });
      } else {
        await api("/api/listings", { body: payload });
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the listing.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="listing-form" onSubmit={submit}>
      <div className="row between">
        <h2 className="display">{listing ? "Edit listing" : "List a new item"}</h2>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>Close</button>
      </div>

      <div className="field">
        <span className="label">Photos ({photos.length}/{meta.max_photos})</span>
        <div className="photo-picker">
          {photos.map((photo, index) => (
            <div className="picker-thumb" key={photo}>
              <img src={photoUrl(photo)} alt="" />
              <button type="button" onClick={() => setPhotos((current) => current.filter((_, i) => i !== index))} aria-label="Remove photo">×</button>
              {index === 0 && <span>Cover</span>}
            </div>
          ))}
          {photos.length < meta.max_photos && (
            <label className="picker-add">
              {uploading ? "Uploading..." : "+ Add photo"}
              <input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(event) => void addPhotos(event.target.files)} disabled={uploading} />
            </label>
          )}
        </div>
      </div>

      <div className="two">
        <label className="field">
          <span className="label">Item name</span>
          <input className="input" value={title} onChange={(event) => setTitle(event.target.value)} required minLength={3} maxLength={140} placeholder="e.g. Red satin wedding dress" />
        </label>
        <label className="field">
          <span className="label">Category</span>
          <select className="select" value={category} onChange={(event) => setCategory(event.target.value)}>
            {meta.categories.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
      </div>

      <div className="field">
        <span className="label">Are you renting this item or selling it?</span>
        <div className="seg">
          <button type="button" className={listingType === "rent" ? "seg-btn active" : "seg-btn"} onClick={() => setListingType("rent")}>For rent</button>
          <button type="button" className={listingType === "sale" ? "seg-btn active" : "seg-btn"} onClick={() => setListingType("sale")}>For sale</button>
        </div>
        <span className="tiny muted">
          {listingType === "sale"
            ? "Buyers will order this item on WhatsApp. No rental requests are sent for sale items."
            : "Renters pick dates and send you a rental request to approve or decline."}
        </span>
      </div>

      <label className="field">
        <span className="label row between">
          <span>Description</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void writeWithAi()} disabled={aiBusy}><Sparkles size={14} /> {aiBusy ? "Writing..." : "Write with AI"}</button>
        </span>
        <textarea className="textarea" value={description} onChange={(event) => setDescription(event.target.value)} rows={4} maxLength={2000} placeholder={listingType === "sale" ? "Tell buyers what makes this piece special." : "Tell renters what makes this piece special."} />
      </label>

      <div className="three">
        <label className="field">
          <span className="label">Size</span>
          <input className="input" value={size} onChange={(event) => setSize(event.target.value)} list="studio-sizes" placeholder="e.g. M, L, XL or 38" maxLength={30} />
          <datalist id="studio-sizes">
            {meta.sizes.map((value) => <option key={value} value={value} />)}
          </datalist>
        </label>
        <label className="field">
          <span className="label">Colour</span>
          <select className="select" value={colour} onChange={(event) => setColour(event.target.value)}>
            <option value="">Choose colour</option>
            {meta.colours.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="label">Condition</span>
          <select className="select" value={condition} onChange={(event) => setCondition(event.target.value)}>
            {meta.conditions.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
      </div>

      <div className="three">
        <label className="field">
          <span className="label">Brand (optional)</span>
          <input className="input" value={brand} onChange={(event) => setBrand(event.target.value)} maxLength={80} placeholder="e.g. Zara" />
        </label>
        <label className="field">
          <span className="label">{listingType === "sale" ? "Selling price (USD)" : "Price per day (USD)"}</span>
          <input className="input" type="number" min={0.5} step={0.5} value={price} onChange={(event) => setPrice(event.target.value)} required placeholder={listingType === "sale" ? "e.g. 45" : "e.g. 12"} />
        </label>
        {listingType === "rent" ? (
          <label className="field">
            <span className="label">Refundable deposit (USD)</span>
            <input className="input" type="number" min={0} step={0.5} value={deposit} onChange={(event) => setDeposit(event.target.value)} placeholder="e.g. 40" />
          </label>
        ) : <span className="field" aria-hidden="true" />}
      </div>

      <div className="three">
        <label className="field">
          <span className="label">Retail value (optional)</span>
          <input className="input" type="number" min={0} step={0.5} value={retailValue} onChange={(event) => setRetailValue(event.target.value)} placeholder="e.g. 120" />
        </label>
        <label className="field">
          <span className="label">Town</span>
          <input className="input" value={city} onChange={(event) => setCity(event.target.value)} list="studio-towns" placeholder="e.g. Harare, Bulawayo, Mutare" maxLength={80} required />
          <datalist id="studio-towns">
            {meta.cities.map((value) => <option key={value} value={value} />)}
          </datalist>
        </label>
        <label className="field">
          <span className="label">Suburb / area</span>
          <input className="input" value={suburb} onChange={(event) => setSuburb(event.target.value)} maxLength={80} placeholder="e.g. Avondale" />
        </label>
      </div>

      <div className="field">
        <span className="label">{listingType === "sale" ? "How buyers get it" : "How renters get it"}</span>
        <div className="seg">
          {meta.deliveries.map((item) => (
            <button type="button" key={item.value} className={delivery === item.value ? "seg-btn active" : "seg-btn"} onClick={() => setDelivery(item.value)}>{item.label}</button>
          ))}
        </div>
      </div>

      {error && <p className="error">{error}</p>}
      <label className="field checkbox-field" style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <input type="checkbox" checked={termsAccepted} onChange={(event) => setTermsAccepted(event.target.checked)} />
        <span className="small">I have read and accept the <a href="#/terms" target="_blank" rel="noreferrer">Terms and Conditions</a>, including the clothing hygiene rule.</span>
      </label>
      <div className="row">
        <button className="btn btn-dark" disabled={busy || uploading}>{busy ? "Saving..." : listing ? "Save changes" : "Publish listing"}</button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
