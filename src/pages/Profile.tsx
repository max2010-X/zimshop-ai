import { useCallback, useEffect, useState } from "react";
import { BadgeCheck, LogOut, ShieldCheck, Upload } from "lucide-react";
import { api, photoUrl, uploadPhoto } from "../api";
import { useAuth } from "../auth";
import { Empty, ListingCard, Spinner } from "../ui";
import type { Listing, Meta, Owner } from "../types";

type Verification = { status: string; full_name: string; id_last4: string; note: string; id_type?: string } | null;

const INTERESTS = [
  "Wedding guest", "Party and night out", "Workwear", "Church", "Graduation", "Traditional wear",
  "Streetwear", "Sneakers", "Bags and purses", "Vintage", "Designer labels", "Modest fashion",
  "Plus size", "Photoshoots", "Budget finds", "Luxury",
];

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
  const [residentialAddress, setResidentialAddress] = useState("");
  const [idType, setIdType] = useState("national_id");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [verification, setVerification] = useState<Verification>(null);
  const [fullName, setFullName] = useState("");
  const [idNumber, setIdNumber] = useState("");
  const [idPhoto, setIdPhoto] = useState("");
  const [selfie, setSelfie] = useState("");
  const [verBusy, setVerBusy] = useState(false);
  const [verError, setVerError] = useState("");
  const [wishlist, setWishlist] = useState<Listing[]>([]);
  const [following, setFollowing] = useState<Owner[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [tab, setTab] = useState<"details" | "identity" | "saved" | "following">("details");

  useEffect(() => {
    api<Meta>("/api/meta").then(setMeta).catch(() => undefined);
  }, []);

  useEffect(() => {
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
    setResidentialAddress(account.residential_address || "");
    if (account.verification?.id_type) setIdType(account.verification.id_type);
  }, [account]);

  const loadExtras = useCallback(async () => {
    if (!account) return;
    setListLoading(true);
    try {
      const [verRes, wishRes, followRes] = await Promise.all([
        api<{ verification: Verification }>("/api/verification"),
        api<{ listings: Listing[] }>("/api/wishlist"),
        api<{ owners: Owner[] }>("/api/following"),
      ]);
      setVerification(verRes.verification);
      setWishlist(wishRes.listings);
      setFollowing(followRes.owners);
    } catch {
      /* the page still works without these lists */
    } finally {
      setListLoading(false);
    }
  }, [account]);

  useEffect(() => {
    void loadExtras();
  }, [loadExtras]);

  async function saveProfile(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await api("/api/auth/me", { method: "PATCH", body: { name: name.trim(), account_type: kind, bio, avatar_url: avatarUrl, email: email.trim(), residential_address: residentialAddress.trim() } });
      await api("/api/profile", { method: "PUT", body: { kind, city, suburb, whatsapp, bio, interests } });
      await refresh();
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

  async function uploadDoc(file: File, target: "id" | "selfie") {
    setVerError("");
    try {
      const url = await uploadPhoto(file, target === "id" ? "id-document" : "selfie");
      if (target === "id") setIdPhoto(url);
      else setSelfie(url);
    } catch (err) {
      setVerError(err instanceof Error ? err.message : "Photo did not upload.");
    }
  }

  async function submitVerification(event: React.FormEvent) {
    event.preventDefault();
    setVerError("");
    if (!selfie || (idType !== "selfie" && !idPhoto)) {
      setVerError(idType === "selfie" ? "Upload a clear selfie." : "Upload both the ID photo and a selfie.");
      return;
    }
    setVerBusy(true);
    try {
      await api("/api/verification", { body: { full_name: fullName, id_type: idType, id_number: idNumber, id_photo_url: idPhoto, selfie_url: selfie } });
      const data = await api<{ verification: Verification }>("/api/verification");
      setVerification(data.verification);
      setIdNumber("");
    } catch (err) {
      setVerError(err instanceof Error ? err.message : "Could not send your documents.");
    } finally {
      setVerBusy(false);
    }
  }

  if (loading) return <div className="wrap"><Spinner /></div>;

  if (!account) {
    return (
      <div className="wrap">
        <Empty title="Join ZimShop AI" text="One free account to rent outfits and to lend your own clothes. Sign in with your phone number.">
          <div className="row center">
            <button className="btn btn-dark" onClick={() => openAuth("register")}>Create account</button>
            <button className="btn btn-ghost" onClick={() => openAuth("login")}>Sign in</button>
          </div>
        </Empty>
      </div>
    );
  }

  return (
    <div className="wrap profile-page">
      <div className="page-head row between wrap-row">
        <div>
          <span className="eyebrow">Profile</span>
          <h1 className="display">{account.name} {account.verification?.status === "approved" && <span className="verified">✓ Verified</span>}</h1>
          <p className="muted">{account.phone} · {account.profile?.city || "Zimbabwe"}</p>
          {account.standing && account.standing.status !== "active" && (
            <p className="error">Account status: {account.standing.status}. {account.standing.reason}</p>
          )}
        </div>
        <div className="row">
          <a className="btn btn-ghost" href={`#/owner/${account.key}`}>View public page</a>
          <button className="btn btn-ghost" onClick={signOut}><LogOut size={16} /> Sign out</button>
        </div>
      </div>

      <div className="profile-tabs" role="tablist" aria-label="Profile sections">
        <button role="tab" aria-selected={tab === "details"} className={tab === "details" ? "profile-tab active" : "profile-tab"} onClick={() => setTab("details")}>Your details</button>
        <button role="tab" aria-selected={tab === "identity"} className={tab === "identity" ? "profile-tab active" : "profile-tab"} onClick={() => setTab("identity")}>Identity check</button>
        <button role="tab" aria-selected={tab === "saved"} className={tab === "saved" ? "profile-tab active" : "profile-tab"} onClick={() => setTab("saved")}>Saved ({wishlist.length})</button>
        <button role="tab" aria-selected={tab === "following"} className={tab === "following" ? "profile-tab active" : "profile-tab"} onClick={() => setTab("following")}>Following ({following.length})</button>
      </div>

      {tab === "details" && (
        <section className="panel">
          <h2 className="display">Your details</h2>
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
                <span className="label">Current residential address</span>
                <input className="input" value={residentialAddress} onChange={(event) => setResidentialAddress(event.target.value)} maxLength={300} placeholder="House number, street, suburb, town" />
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
                <select className="select" value={city} onChange={(event) => setCity(event.target.value)}>
                  <option value="">Choose town</option>
                  {(meta?.cities || []).map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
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
            <button className="btn btn-dark" disabled={saving}>{saving ? "Saving..." : "Save profile"}</button>
          </form>
        </section>
      )}

      {tab === "identity" && (
        <section className="panel">
          <h2 className="display"><ShieldCheck size={20} /> Identity check</h2>
          {verification?.status === "approved" ? (
            <div className="notice success">
              <b><BadgeCheck size={16} /> You are verified</b>
              <p className="small">Renters and owners can see your verified badge. Your ID is never shown in public.</p>
            </div>
          ) : verification?.status === "pending" ? (
            <div className="notice">
              <b>Your ID is being checked</b>
              <p className="small">A person on the ZimShop team checks your government ID and selfie. You will see the result here.</p>
            </div>
          ) : (
            <>
              <p className="small muted">Verify with your government ID and a selfie before you rent. {verification?.status === "rejected" && verification.note ? `Last check: ${verification.note}` : ""}</p>
              <form className="stack" onSubmit={submitVerification}>
                <div className="field">
                  <span className="label">Verification method</span>
                  <div className="seg">
                    {[["national_id", "National ID"], ["passport", "Passport"], ["student_id", "Student ID"], ["selfie", "Selfie verification"]].map(([value, label]) => (
                      <button type="button" key={value} className={idType === value ? "seg-btn active" : "seg-btn"} onClick={() => setIdType(value)}>{label}</button>
                    ))}
                  </div>
                </div>
                <label className="field">
                  <span className="label">Full name as on your ID</span>
                  <input className="input" value={fullName} onChange={(event) => setFullName(event.target.value)} required minLength={3} maxLength={140} />
                </label>
                {idType !== "selfie" && (
                  <label className="field">
                    <span className="label">ID document number</span>
                    <input className="input" value={idNumber} onChange={(event) => setIdNumber(event.target.value)} required minLength={4} maxLength={40} placeholder="e.g. 63-1234567X70" />
                  </label>
                )}
                <div className="two">
                  {idType !== "selfie" && (
                    <label className="upload-box">
                      {idPhoto ? <img src={photoUrl(idPhoto)} alt="ID preview" /> : <><Upload size={18} /><span>Photo of your government ID</span></>}
                      <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadDoc(file, "id"); }} />
                    </label>
                  )}
                  <label className="upload-box">
                    {selfie ? <img src={photoUrl(selfie)} alt="Selfie preview" /> : <><Upload size={18} /><span>Clear selfie photo</span></>}
                    <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadDoc(file, "selfie"); }} />
                  </label>
                </div>
                <p className="tiny muted">Only the last 4 characters of your ID number are stored. Photos go to the ZimShop team for checking only.</p>
                {verError && <p className="error">{verError}</p>}
                <button className="btn btn-dark" disabled={verBusy}>{verBusy ? "Sending..." : "Send for checking"}</button>
              </form>
            </>
          )}
        </section>
      )}

      {tab === "saved" && (
        <section className="panel">
          <h2 className="display">Your rotation</h2>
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
        <section className="panel">
          <h2 className="display">Owners you follow</h2>
          {following.length === 0 ? (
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

      <p className="tiny muted center">Your ZimShop AI account is free. Rental requests are sent from the item page. ZimShop AI does not take online payments: agree rent and deposit directly with the owner and never send money before you are sure.</p>
    </div>
  );
}
