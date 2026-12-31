import { useCallback, useEffect, useState } from "react";
import {
  ChevronRight, Heart, LayoutDashboard, LogOut, MessageCircle, Package, Pencil, Plus, Upload, User as UserIcon, Users, X,
} from "lucide-react";
import { api, photoUrl, uploadPhoto } from "../api";
import { useAuth } from "../auth";
import { Empty, ListingCard, Spinner, money } from "../ui";
import type { Listing, Meta, Owner } from "../types";

const INTERESTS = [
  "Wedding guest", "Party and night out", "Workwear", "Church", "Graduation", "Traditional wear",
  "Streetwear", "Sneakers", "Bags and purses", "Vintage", "Designer labels", "Modest fashion",
  "Plus size", "Photoshoots", "Budget finds", "Luxury",
];

const KIND_LABELS: Record<string, string> = {
  individual: "Individual lender",
  boutique: "Boutique",
  retailer: "Retailer",
};

type Tab = "listings" | "about" | "saved" | "following";

export function Profile() {
  const { account, loading, openAuth, refresh, signOut } = useAuth();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [name, setName] = useState("");
  const [kind, setKind] = useState("individual");
  const [bio, setBio] = useState("");
  const [interests, setInterests] = useState<string[]>([]);
  const [avatarUrl, setAvatarUrl] = useState("");
  const [city, setCity] = useState("");
  const [suburb, setSuburb] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [editOpen, setEditOpen] = useState(false);
  const [wishlist, setWishlist] = useState<Listing[]>([]);
  const [following, setFollowing] = useState<Owner[]>([]);
  const [myListings, setMyListings] = useState<Listing[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [tab, setTab] = useState<Tab>("listings");

  useEffect(() => {
    api<Meta>("/api/meta").then(setMeta).catch(() => undefined);
  }, []);

  const fillFromAccount = useCallback(() => {
    if (!account) return;
    setName(account.name);
    setKind(account.profile?.kind || account.account_type);
    setBio(account.bio || "");
    setInterests(account.profile?.interests || []);
    setAvatarUrl(account.avatar_url || "");
    setCity(account.profile?.city || "");
    setSuburb(account.profile?.suburb || "");
    setWhatsapp(account.profile?.whatsapp || "");
    setEmail(account.email || "");
  }, [account]);

  useEffect(() => {
    fillFromAccount();
  }, [fillFromAccount]);

  const loadExtras = useCallback(async () => {
    if (!account) return;
    setListLoading(true);
    try {
      const [wishRes, followRes, mineRes] = await Promise.all([
        api<{ listings: Listing[] }>("/api/wishlist").catch(() => ({ listings: [] })),
        api<{ owners: Owner[] }>("/api/following").catch(() => ({ owners: [] })),
        api<{ listings: Listing[] }>("/api/studio/listings").catch(() => ({ listings: [] })),
      ]);
      setWishlist(wishRes.listings);
      setFollowing(followRes.owners);
      setMyListings(mineRes.listings);
    } finally {
      setListLoading(false);
    }
  }, [account]);

  useEffect(() => {
    void loadExtras();
  }, [loadExtras]);

  function openEdit() {
    fillFromAccount();
    setError("");
    setMessage("");
    setEditOpen(true);
  }

  function closeEdit() {
    setEditOpen(false);
    fillFromAccount();
    setError("");
    setMessage("");
  }

  async function saveProfile(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await api("/api/auth/me", { method: "PATCH", body: { name: name.trim(), account_type: kind, bio, avatar_url: avatarUrl, email: email.trim() } });
      await api("/api/profile", { method: "PUT", body: { kind, city, suburb, whatsapp, bio, interests } });
      await refresh();
      setEditOpen(false);
      setMessage("Profile saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your profile.");
    } finally {
      setSaving(false);
    }
  }

  function toggleInterest(tag: string) {
    setInterests((current) => (
      current.includes(tag) ? current.filter((item) => item !== tag) : current.length >= 12 ? current : [...current, tag]
    ));
  }

  async function uploadAvatar(file: File) {
    setError("");
    try {
      const url = await uploadPhoto(file, "avatar");
      setAvatarUrl(url);
      setMessage("Photo uploaded. Tap Save profile to keep it.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Photo did not upload.");
    }
  }

  if (loading) return <div className="wrap"><Spinner /></div>;

  if (!account) {
    return (
      <div className="wrap me-page">
        <section className="me-signin">
          <span className="me-signin-icon"><UserIcon size={26} /></span>
          <div className="me-signin-text">
            <button type="button" className="me-signin-title" onClick={() => openAuth("login")}>Sign In / Register <ChevronRight size={20} /></button>
            <p className="small muted">One free account to rent outfits and lend your own clothes.</p>
          </div>
          <button type="button" className="btn btn-dark btn-sm" onClick={() => openAuth("login")}>Sign in</button>
        </section>

        <section className="me-services" aria-label="Services">
          <a className="me-tile" href="#/browse"><Package size={22} /><span>Browse<br />rentals</span></a>
          <a className="me-tile" href="#/discover"><Heart size={22} /><span>Discover<br />looks</span></a>
          <a className="me-tile" href="#/studio"><Plus size={22} /><span>Sell &amp;<br />lend</span></a>
          <a className="me-tile" href="#/ai"><MessageCircle size={22} /><span>Coral<br />AI</span></a>
        </section>

        <section className="li-card li-panel">
          <div className="me-empty-note">
            <Heart size={30} />
            <b>Your saved items will show here</b>
            <p>Sign in or create a free account to save outfits, list your clothes and send rental requests.</p>
            <div className="row center" style={{ marginTop: 4 }}>
              <button type="button" className="btn btn-dark" onClick={() => openAuth("register")}>Create account</button>
              <button type="button" className="btn btn-ghost" onClick={() => openAuth("login")}>Sign in</button>
            </div>
          </div>
        </section>
      </div>
    );
  }

  const kindLabel = KIND_LABELS[kind] || KIND_LABELS[account.profile?.kind || account.account_type] || "Individual lender";
  const location = [suburb, city || "Zimbabwe"].filter(Boolean).join(", ");
  const liveCount = myListings.filter((item) => item.is_active).length;

  return (
    <div className="wrap profile-page me-page">
      <section className="me-head">
        <span className="me-avatar">
          {avatarUrl
            ? <img className="me-avatar" src={photoUrl(avatarUrl)} alt="" style={{ width: "100%", height: "100%" }} />
            : account.name.slice(0, 1).toUpperCase()}
        </span>
        <div className="me-head-info">
          <h1 className="me-name">{account.name}</h1>
          <p className="me-sub">{kindLabel} · {location}</p>
          <a className="me-public-link" href={`#/owner/${account.key}`}>View public page <ChevronRight size={14} /></a>
        </div>
        <button type="button" className="me-edit-arrow" onClick={openEdit} aria-label="Edit profile"><Pencil size={17} /></button>
      </section>

      {account.standing && account.standing.status !== "active" && (
        <p className="error">Account status: {account.standing.status}. {account.standing.reason}</p>
      )}

      {message && !editOpen && <p className="me-note" role="status">{message}</p>}

      <section className="me-services" aria-label="My services">
        <button type="button" className="me-tile" onClick={() => setTab("listings")}><Package size={22} /><b>{myListings.length}</b><span>Listings</span></button>
        <button type="button" className="me-tile" onClick={() => setTab("saved")}><Heart size={22} /><b>{wishlist.length}</b><span>Saved</span></button>
        <button type="button" className="me-tile" onClick={() => setTab("following")}><Users size={22} /><b>{following.length}</b><span>Following</span></button>
        <a className="me-tile" href="#/dashboard"><LayoutDashboard size={22} /><span>Dashboard</span></a>
        <a className="me-tile" href="#/studio"><Plus size={22} /><span>Sell</span></a>
        <a className="me-tile" href="#/inbox"><MessageCircle size={22} /><span>Inbox</span></a>
        <button type="button" className="me-tile" onClick={openEdit}><Pencil size={22} /><span>Edit profile</span></button>
        <button type="button" className="me-tile" onClick={signOut}><LogOut size={22} /><span>Sign out</span></button>
      </section>

      <nav className="me-tabs" role="tablist" aria-label="Profile sections">
        {([
          ["listings", `Listings (${myListings.length})`],
          ["saved", `Saved (${wishlist.length})`],
          ["following", `Following (${following.length})`],
          ["about", "About"],
        ] as [Tab, string][]).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            className={tab === value ? "me-tab active" : "me-tab"}
            onClick={() => setTab(value)}
          >
            {label}
          </button>
        ))}
      </nav>

      {tab === "listings" && (
        <section className="li-card li-panel">
          <div className="li-panel-head">
            <div>
              <h2>My listings</h2>
              <p className="small muted">{liveCount} live of {myListings.length} total</p>
            </div>
            <div className="li-panel-actions">
              <a className="li-btn li-btn-outline" href="#/studio"><Plus size={15} /> Add listing</a>
              <a className="li-btn li-btn-neutral" href="#/studio"><Package size={15} /> Open Studio</a>
            </div>
          </div>
          {listLoading ? <Spinner /> : myListings.length === 0 ? (
            <Empty title="No listings yet" text="List your first piece in Studio. Add photos, set your daily price, and renters can send requests.">
              <a className="btn btn-dark" href="#/studio"><Plus size={16} /> List an item</a>
            </Empty>
          ) : (
            <div className="grid">
              {myListings.map((listing) => (
                <a className="listing-card sc-card" key={listing.id} href={`#/listing/${listing.id}`}>
                  <div className="listing-photo">
                    {listing.photos[0] ? (
                      <img src={photoUrl(listing.photos[0])} alt={listing.title} loading="lazy" />
                    ) : (
                      <div className="photo-fallback">No photo yet</div>
                    )}
                    {!listing.is_active && <span className="li-hidden-badge">Hidden</span>}
                  </div>
                  <div className="listing-meta">
                    <div className="sc-tags">
                      {listing.size && <span className="sc-tag">Size {listing.size}</span>}
                      <span className={listing.listing_type === "sale" ? "sc-tag sale" : "sc-tag"}>{listing.category}</span>
                    </div>
                    <div className="listing-title">{listing.title}</div>
                    <div className="sc-price">{money(listing.price_per_day)}<small>{listing.listing_type === "sale" ? " · for sale" : "/day"}</small></div>
                    <div className="listing-sub">{listing.city}{listing.suburb ? `, ${listing.suburb}` : ""}</div>
                  </div>
                </a>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "about" && (
        <section className="li-card li-panel">
          <div className="li-panel-head">
            <h2>About</h2>
            <div className="li-panel-actions">
              <button type="button" className="li-btn li-btn-outline" onClick={openEdit}><Pencil size={15} /> Edit details</button>
            </div>
          </div>
          {bio ? <p className="li-about-bio">{bio}</p> : (
            <p className="muted">No bio yet. Tap the pencil button to add a short bio about you or your shop.</p>
          )}

          <h3 className="li-subhead">Your details</h3>
          <div className="li-facts">
            <div className="li-fact"><span>Lends as</span><b>{kindLabel}</b></div>
            <div className="li-fact"><span>Town</span><b>{city || "Not set"}</b></div>
            <div className="li-fact"><span>Suburb / area</span><b>{suburb || "Not set"}</b></div>
            <div className="li-fact"><span>WhatsApp for bookings</span><b>{whatsapp || "Not set"}</b></div>
            <div className="li-fact"><span>Email address</span><b>{email || "Not set"}</b></div>
            <div className="li-fact"><span>Phone number</span><b>{account.phone}</b></div>
          </div>

          <h3 className="li-subhead">Interests ({interests.length}/12)</h3>
          {interests.length > 0 ? (
            <div className="chips">
              {interests.map((tag) => <span className="chip static" key={tag}>{tag}</span>)}
            </div>
          ) : (
            <p className="muted small">No interests picked yet. Tap the pencil button to choose what you like to wear or rent.</p>
          )}
        </section>
      )}

      {tab === "saved" && (
        <section className="li-card li-panel">
          <div className="li-panel-head">
            <div>
              <h2>Saved items</h2>
              <p className="small muted">Items you liked or saved to your rotation.</p>
            </div>
            <div className="li-panel-actions">
              <a className="li-btn li-btn-neutral" href="#/browse">Browse rentals</a>
            </div>
          </div>
          {listLoading ? <Spinner /> : wishlist.length === 0 ? (
            <Empty title="Nothing saved yet" text="Tap the heart on any item, or swipe right in Discover.">
              <a className="btn btn-dark" href="#/discover">Start discovering</a>
            </Empty>
          ) : (
            <div className="grid">{wishlist.map((listing) => <ListingCard key={listing.id} listing={listing} />)}</div>
          )}
        </section>
      )}

      {tab === "following" && (
        <section className="li-card li-panel">
          <div className="li-panel-head">
            <div>
              <h2>Owners you follow</h2>
              <p className="small muted">Their new items show up here and in your feed.</p>
            </div>
            <div className="li-panel-actions">
              <a className="li-btn li-btn-neutral" href="#/browse">Browse rentals</a>
            </div>
          </div>
          {listLoading ? <Spinner /> : following.length === 0 ? (
            <Empty title="You do not follow anyone yet" text="Open an owner's page and tap Follow to see their new items here.">
              <a className="btn btn-dark" href="#/browse">Browse rentals</a>
            </Empty>
          ) : (
            <div className="chips">
              {following.map((owner) => (
                <a className="owner-chip" key={owner.key} href={`#/owner/${owner.key}`}>
                  <b>{owner.name}</b>
                  <span className="small muted">{owner.kind_label} · {owner.city || "Zimbabwe"}</span>
                </a>
              ))}
            </div>
          )}
        </section>
      )}

      <p className="tiny muted center me-tip">Your ZimShop AI account is free. Rental requests are sent from the item page. ZimShop AI does not take online payments: agree rent and deposit directly with the owner and never send money before you are sure.</p>

      {editOpen && (
        <div className="modal-backdrop li-edit-backdrop" onClick={closeEdit}>
          <div className="sheet li-edit-sheet" role="dialog" aria-modal="true" aria-label="Edit profile" onClick={(event) => event.stopPropagation()}>
            <div className="li-edit-head">
              <div>
                <h2 className="display">Edit profile</h2>
                <p className="small muted">{location} · {account.phone}</p>
              </div>
              <button type="button" className="icon-btn li-edit-close" onClick={closeEdit} aria-label="Close"><X size={18} /></button>
            </div>

            <form className="stack" onSubmit={saveProfile}>
              <div className="row avatar-row">
                {avatarUrl ? <img className="avatar lg" src={photoUrl(avatarUrl)} alt="" /> : <span className="avatar-letter lg">{account.name.slice(0, 1).toUpperCase()}</span>}
                <label className="btn btn-ghost btn-sm">
                  <Upload size={15} /> Change photo
                  <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadAvatar(file); }} />
                </label>
              </div>
              <label className="field">
                <span className="label">Name or shop name</span>
                <input className="input" value={name} onChange={(event) => setName(event.target.value)} required maxLength={120} />
              </label>
              <div className="two">
                <label className="field">
                  <span className="label">Email address</span>
                  <input className="input" type="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={200} placeholder="you@gmail.com" />
                </label>
                <label className="field">
                  <span className="label">Phone number</span>
                  <input className="input" value={account.phone} readOnly disabled aria-label="Phone number" />
                </label>
              </div>
              <div className="field">
                <span className="label">You lend as</span>
                <div className="seg">
                  {[["individual", "Individual"], ["boutique", "Boutique"], ["retailer", "Retailer"]].map(([value, label]) => (
                    <button type="button" key={value} className={kind === value ? "seg-btn active" : "seg-btn"} onClick={() => setKind(value)}>{label}</button>
                  ))}
                </div>
              </div>
              <div className="two">
                <label className="field">
                  <span className="label">Town</span>
                  <input className="input" value={city} onChange={(event) => setCity(event.target.value)} list="profile-towns" placeholder="e.g. Harare, Bulawayo, Mutare" maxLength={80} />
                  <datalist id="profile-towns">
                    {(meta?.cities || []).map((value) => <option key={value} value={value} />)}
                  </datalist>
                </label>
                <label className="field">
                  <span className="label">Suburb / area</span>
                  <input className="input" value={suburb} onChange={(event) => setSuburb(event.target.value)} maxLength={80} placeholder="e.g. Avondale" />
                </label>
              </div>
              <label className="field">
                <span className="label">WhatsApp / phone number for bookings</span>
                <input className="input" value={whatsapp} onChange={(event) => setWhatsapp(event.target.value)} maxLength={40} inputMode="tel" placeholder="0771 234 567" />
                <span className="tiny muted">Renters will message or call this number on WhatsApp to book your items.</span>
              </label>
              <label className="field">
                <span className="label">Short bio</span>
                <textarea className="textarea" value={bio} onChange={(event) => setBio(event.target.value)} rows={3} maxLength={400} placeholder="Tell renters about your wardrobe or boutique." />
              </label>
              <div className="field">
                <span className="label">Your interests ({interests.length}/12)</span>
                <div className="chips">
                  {INTERESTS.map((tag) => (
                    <button type="button" key={tag} className={interests.includes(tag) ? "chip active" : "chip"} onClick={() => toggleInterest(tag)}>{tag}</button>
                  ))}
                </div>
                <span className="tiny muted">Pick what you like to wear or rent. The system uses these and your town to match you with people who share your taste.</span>
              </div>
              {error && <p className="error">{error}</p>}
              {message && <p className="success-text">{message}</p>}
              <div className="row li-edit-actions">
                <button type="button" className="li-btn li-btn-neutral" onClick={closeEdit}>Cancel</button>
                <button className="btn btn-dark" disabled={saving}>{saving ? "Saving..." : "Save profile"}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
