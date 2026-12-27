import { useCallback, useEffect, useState } from "react";
import { api, photoUrl } from "../api";
import { Empty, Spinner } from "../ui";

type Overview = {
  accounts: number; verified_accounts: number; verifications_waiting: number; listings: number;
  active_listings: number; pending_requests: number; active_rentals: number; completed_rentals: number;
  queue_waiting: number; reports_open: number; flagged_duplicates: number; appeals_open: number;
  restricted: number; suspended: number; banned: number;
};
type AdminVerification = {
  owner_key: string; name: string; status: string; full_name: string; id_last4: string;
  id_photo_url: string; selfie_url: string; note: string; created_at: string; id_type?: string; email?: string;
};
type AdminUser = {
  key: string; name: string; phone: string; email: string; residential_address: string; account_type: string;
  avatar_url: string | null; verification_status: string; id_type: string; standing: string;
  standing_reason: string; standing_until: string; listings: number; created_at: string;
};
type AdminListing = {
  id: string; title: string; owner_key: string; owner_name: string; category: string; price_per_day: number;
  deposit_amount: number; city: string; suburb: string; photos: string[]; is_active: boolean; created_at: string;
};
type AdminFlagged = {
  id: string; owner_key: string; owner_name: string; title: string; category: string; photo: string | null;
  matched_listing_id: string | null; matched_title: string; reasons: string[]; similarity: Record<string, unknown>;
  payload: Record<string, unknown>; status: string; admin_note: string; created_at: string;
};
type AdminRental = {
  id: string; listing_title: string; renter: string; owner: string; start_date: string; end_date: string;
  days: number; total: number; deposit: number; status: string; status_note: string; delivery_method: string; note: string;
};
type AdminQueue = {
  id: string; listing_id: string; listing_title: string; renter: string; start_date: string; end_date: string;
  status: string; created_at: string;
};
type AdminReport = {
  id: string; reporter_name: string; reported_key: string; reported_name: string; listing_title: string;
  category: string; category_label: string; details: string; evidence_url: string | null; status: string;
  decision: string; admin_note: string; created_at: string;
};
type AdminAppeal = {
  id: string; account_key: string; name: string; message: string; status: string; admin_note: string; standing: string; created_at: string;
};
type AdminActivity = { id: string; actor_key: string; action: string; subject: string; detail: string; created_at: string };

const KEY_STORE = "zimshop.admin.key";

const TABS: [string, string][] = [
  ["overview", "Overview"], ["users", "Users"], ["ids", "Identity checks"], ["listings", "Listings"],
  ["duplicates", "Duplicate review"], ["rentals", "Rentals"], ["queue", "Waitlist"],
  ["reports", "Reports"], ["appeals", "Appeals"], ["activity", "Activity"],
];

export function Admin() {
  const [key, setKey] = useState(() => localStorage.getItem(KEY_STORE) || "");
  const [input, setInput] = useState(key);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [note, setNote] = useState("");
  const [tab, setTab] = useState("overview");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [verifications, setVerifications] = useState<AdminVerification[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [listings, setListings] = useState<AdminListing[]>([]);
  const [flagged, setFlagged] = useState<AdminFlagged[]>([]);
  const [rentals, setRentals] = useState<AdminRental[]>([]);
  const [queue, setQueue] = useState<AdminQueue[]>([]);
  const [reports, setReports] = useState<AdminReport[]>([]);
  const [appeals, setAppeals] = useState<AdminAppeal[]>([]);
  const [activity, setActivity] = useState<AdminActivity[]>([]);

  const load = useCallback(async () => {
    if (!key) return;
    setLoading(true);
    setError("");
    try {
      const [o, v, u, l, f, r, q, rep, ap, act] = await Promise.all([
        api<Overview>("/api/admin/overview", { adminKey: key }),
        api<{ verifications: AdminVerification[] }>("/api/admin/verifications", { adminKey: key }),
        api<{ users: AdminUser[] }>("/api/admin/users", { adminKey: key }),
        api<{ listings: AdminListing[] }>("/api/admin/listings", { adminKey: key }),
        api<{ flagged: AdminFlagged[] }>("/api/admin/flagged", { adminKey: key }),
        api<{ rentals: AdminRental[] }>("/api/admin/rentals", { adminKey: key }),
        api<{ queue: AdminQueue[] }>("/api/admin/queue", { adminKey: key }),
        api<{ reports: AdminReport[] }>("/api/admin/reports", { adminKey: key }),
        api<{ appeals: AdminAppeal[] }>("/api/admin/appeals", { adminKey: key }),
        api<{ activity: AdminActivity[] }>("/api/admin/activity", { adminKey: key }),
      ]);
      setOverview(o);
      setVerifications(v.verifications);
      setUsers(u.users);
      setListings(l.listings);
      setFlagged(f.flagged);
      setRentals(r.rentals);
      setQueue(q.queue);
      setReports(rep.reports);
      setAppeals(ap.appeals);
      setActivity(act.activity);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the admin data.");
    } finally {
      setLoading(false);
    }
  }, [key]);

  useEffect(() => {
    if (key) void load();
  }, [key, load]);

  function unlock(event: React.FormEvent) {
    event.preventDefault();
    const clean = input.trim();
    localStorage.setItem(KEY_STORE, clean);
    setKey(clean);
  }

  async function post(path: string, body: unknown, done = "Saved.") {
    setError("");
    setMessage("");
    try {
      await api(path, { body, adminKey: key });
      setMessage(done);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That action failed.");
    }
  }

  async function setStanding(user: AdminUser, action: string) {
    const reason = note.trim() || window.prompt(`Reason for ${action} (shown to staff)${user.standing_reason ? `\nCurrent: ${user.standing_reason}` : ""}`) || "";
    const days = action === "restrict" || action === "suspend" ? Number(window.prompt("How many days?", action === "restrict" ? "7" : "14") || 7) : undefined;
    if (days !== undefined && (!Number.isFinite(days) || days < 1)) return;
    await post(`/api/admin/users/${user.key}/standing`, { action, days, note: reason }, `${user.name}: ${action} applied.`);
  }

  if (!key) {
    return (
      <div className="wrap">
        <div className="page-head">
          <span className="eyebrow">Staff only</span>
          <h1 className="display">Admin dashboard</h1>
          <p className="muted">Manage users, identity checks, listings, duplicates, rentals, waitlists, reports, appeals and bans. Needs the ADMIN_KEY set on the server.</p>
        </div>
        <form className="admin-key" onSubmit={unlock}>
          <input className="input" type="password" value={input} onChange={(event) => setInput(event.target.value)} placeholder="Admin key" required />
          <button className="btn btn-dark">Unlock</button>
        </form>
      </div>
    );
  }

  return (
    <div className="wrap admin-page">
      <div className="page-head row between wrap-row">
        <div>
          <span className="eyebrow">Staff only</span>
          <h1 className="display">Admin dashboard</h1>
          <p className="muted">Investigate reports and disputes, review duplicate detections and enforce platform rules.</p>
        </div>
        <div className="row">
          <button className="btn btn-ghost btn-sm" onClick={() => void load()}>Refresh</button>
          <button className="btn btn-ghost btn-sm" onClick={() => { localStorage.removeItem(KEY_STORE); setKey(""); setInput(""); }}>Lock</button>
        </div>
      </div>

      {loading && <Spinner />}
      {error && <p className="error">{error}</p>}
      {message && <p className="success-text">{message}</p>}

      <label className="field admin-note">
        <span className="label">Decision note (used for approves, rejects, report decisions and warnings)</span>
        <input className="input" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Optional note for the record and the user" maxLength={1000} />
      </label>

      <div className="profile-tabs" role="tablist" aria-label="Admin sections">
        {TABS.map(([value, label]) => (
          <button key={value} role="tab" aria-selected={tab === value} className={tab === value ? "profile-tab active" : "profile-tab"} onClick={() => setTab(value)}>
            {label}
            {value === "reports" && overview && overview.reports_open > 0 ? ` (${overview.reports_open})` : ""}
            {value === "duplicates" && overview && overview.flagged_duplicates > 0 ? ` (${overview.flagged_duplicates})` : ""}
            {value === "appeals" && overview && overview.appeals_open > 0 ? ` (${overview.appeals_open})` : ""}
            {value === "ids" && overview && overview.verifications_waiting > 0 ? ` (${overview.verifications_waiting})` : ""}
          </button>
        ))}
      </div>

      {tab === "overview" && overview && (
        <>
          <div className="stat-grid">
            <div className="stat"><span>Registered users</span><b>{overview.accounts}</b></div>
            <div className="stat"><span>Verified users</span><b>{overview.verified_accounts}</b></div>
            <div className="stat accent"><span>Active rentals</span><b>{overview.active_rentals}</b></div>
            <div className="stat"><span>Pending requests</span><b>{overview.pending_requests}</b></div>
            <div className="stat"><span>Live listings</span><b>{overview.active_listings}<small> / {overview.listings}</small></b></div>
            <div className="stat"><span>Waitlist</span><b>{overview.queue_waiting}</b></div>
            <div className="stat"><span>Open reports</span><b>{overview.reports_open}</b></div>
            <div className="stat"><span>Flagged duplicates</span><b>{overview.flagged_duplicates}</b></div>
            <div className="stat"><span>IDs waiting</span><b>{overview.verifications_waiting}</b></div>
            <div className="stat"><span>Appeals open</span><b>{overview.appeals_open}</b></div>
            <div className="stat"><span>Restricted</span><b>{overview.restricted}</b></div>
            <div className="stat"><span>Suspended / banned</span><b>{overview.suspended} / {overview.banned}</b></div>
          </div>
          <section className="panel">
            <h2 className="display">Latest activity</h2>
            {activity.length === 0 ? <p className="small muted">No activity yet.</p> : (
              <div className="admin-list">
                {activity.slice(0, 12).map((row) => (
                  <div className="admin-row" key={row.id}>
                    <div><b>{row.action.replace(/_/g, " ")}</b> <span className="small muted">{row.detail}</span></div>
                    <span className="tiny muted">{new Date(row.created_at).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {tab === "ids" && (
        <section className="section">
          <h2 className="display">Identity checks</h2>
          {verifications.length === 0 ? <Empty title="No ID checks yet" /> : (
            <div className="admin-list">
              {verifications.map((item) => (
                <div className="admin-row" key={item.owner_key}>
                  <div>
                    <b>{item.name}</b> — {item.full_name} · {item.id_type ? item.id_type.replace(/_/g, " ") : "ID"} {item.id_last4 ? `ending ${item.id_last4}` : ""}
                    {item.email && <span className="small muted"> · {item.email}</span>}
                    <div className="row">
                      {item.id_photo_url && <a className="small" href={photoUrl(item.id_photo_url)} target="_blank" rel="noreferrer">Open ID photo</a>}
                      <a className="small" href={photoUrl(item.selfie_url)} target="_blank" rel="noreferrer">Open selfie</a>
                    </div>
                  </div>
                  <span className={`pay pay-${item.status === "approved" ? "verified" : item.status === "rejected" ? "rejected" : "pending"}`}>{item.status}</span>
                  {item.status === "pending" && (
                    <div className="row">
                      <button className="btn btn-dark btn-sm" onClick={() => void post(`/api/admin/verifications/${item.owner_key}`, { action: "approve", note: note || "ID checked." }, "Identity approved.")}>Approve</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => void post(`/api/admin/verifications/${item.owner_key}`, { action: "reject", note: note || "Photos were not clear." }, "Identity rejected.")}>Reject</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "users" && (
        <section className="section">
          <h2 className="display">Registered users ({users.length})</h2>
          <div className="admin-list">
            {users.map((user) => (
              <div className="admin-row" key={user.key}>
                <div className="row">
                  {user.avatar_url ? <img className="avatar sm" src={photoUrl(user.avatar_url)} alt="" /> : <span className="avatar-letter sm">{user.name.slice(0, 1).toUpperCase()}</span>}
                  <div>
                    <b><a href={`#/owner/${user.key}`}>{user.name}</a></b>
                    <div className="small muted">{user.phone}{user.email ? ` · ${user.email}` : ""} · {user.account_type}</div>
                    <div className="small muted">{user.residential_address || "No address saved"} · Verification: {user.verification_status.replace("_", " ")} · {user.listings} listings</div>
                    <span className={`status ${user.standing === "active" ? "status-completed" : user.standing === "flagged" ? "status-requested" : "status-disputed"}`}>{user.standing}</span>
                    {user.standing_reason && <span className="small muted"> {user.standing_reason}</span>}
                  </div>
                </div>
                <div className="row">
                  {(user.standing === "active" || user.standing === "flagged") && (
                    <>
                      <button className="btn btn-ghost btn-sm" onClick={() => void setStanding(user, "restrict")}>Restrict</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => void setStanding(user, "suspend")}>Suspend</button>
                      <button className="btn btn-ghost btn-sm danger" onClick={() => void setStanding(user, "ban")}>Ban</button>
                    </>
                  )}
                  {user.standing !== "active" && (
                    <button className="btn btn-dark btn-sm" onClick={() => void setStanding(user, "reinstate")}>Reinstate</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {tab === "listings" && (
        <section className="section">
          <h2 className="display">Listed items ({listings.length})</h2>
          <div className="studio-list">
            {listings.map((item) => (
              <div className="studio-row" key={item.id}>
                <a className="studio-photo" href={`#/listing/${item.id}`}>{item.photos[0] ? <img src={photoUrl(item.photos[0])} alt="" /> : <span className="photo-fallback">No photo</span>}</a>
                <div className="studio-info">
                  <b>{item.title}</b>
                  <span className="small muted">{item.category} · ${item.price_per_day}/day · {item.owner_name} · {item.city}{item.suburb ? `, ${item.suburb}` : ""}</span>
                  <span className={item.is_active ? "status status-completed" : "status status-declined"}>{item.is_active ? "Live" : "Hidden"}</span>
                </div>
                <div className="studio-actions">
                  <a className="btn btn-ghost btn-sm" href={`#/listing/${item.id}`}>View</a>
                  <button className="btn btn-ghost btn-sm" onClick={() => void post(`/api/admin/listings/${item.id}/visibility`, { action: item.is_active ? "hide" : "show", note: note }, item.is_active ? "Listing hidden." : "Listing shown.")}>{item.is_active ? "Hide" : "Show"}</button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {tab === "duplicates" && (
        <section className="section">
          <h2 className="display">Duplicate product review</h2>
          <p className="small muted">Products blocked by the AI duplicate check. Approve only if the product is genuinely different from the matched listing.</p>
          {flagged.length === 0 ? <Empty title="No blocked listings" /> : (
            <div className="admin-list">
              {flagged.map((item) => (
                <div className="admin-row flagged-row" key={item.id}>
                  <div className="row">
                    <span className="studio-photo">{item.photo ? <img src={photoUrl(item.photo)} alt="" /> : <span className="photo-fallback">No photo</span>}</span>
                    <div>
                      <b>{item.title}</b> <span className="small muted">by {item.owner_name} · {item.category}</span>
                      <div className="small">Blocked because: {(item.reasons || []).join("; ") || "similar to an existing product"}</div>
                      <div className="small muted">Matches: {item.matched_title || "existing listing"} · score {String(item.similarity?.score ?? "-")} · image distance {String(item.similarity?.image_distance ?? "-")} · text {String(item.similarity?.text_similarity ?? "-")}</div>
                      <div className="small muted">Submitted: {String(item.payload?.description || "").slice(0, 160)}</div>
                      <span className={`status ${item.status === "blocked" ? "status-requested" : item.status === "approved" ? "status-completed" : "status-declined"}`}>{item.status}</span>
                    </div>
                  </div>
                  {item.status === "blocked" && (
                    <div className="row">
                      <button className="btn btn-dark btn-sm" onClick={() => void post(`/api/admin/flagged/${item.id}`, { action: "approve", note: note || "Different product." }, "Listing approved and published.")}>Approve listing</button>
                      <button className="btn btn-ghost btn-sm danger" onClick={() => void post(`/api/admin/flagged/${item.id}`, { action: "reject", note: note || "Confirmed duplicate." }, "Duplicate kept blocked.")}>Keep blocked</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "rentals" && (
        <section className="section">
          <h2 className="display">Rental requests and bookings ({rentals.length})</h2>
          <div className="admin-list">
            {rentals.map((row) => (
              <div className="admin-row" key={row.id}>
                <div>
                  <b>{row.listing_title}</b> <span className="small muted">Ref ZS-{row.id.slice(0, 8).toUpperCase()}</span>
                  <div className="small">{row.renter} rents from {row.owner} · {row.start_date} to {row.end_date} ({row.days} days) · total ${row.total.toFixed(2)} · deposit ${row.deposit.toFixed(2)}</div>
                  <div className="small muted">{row.status_note}{row.note ? ` · Instructions: ${row.note}` : ""}</div>
                </div>
                <span className={`status status-${row.status}`}>{row.status.replace(/_/g, " ")}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {tab === "queue" && (
        <section className="section">
          <h2 className="display">Waiting lists ({queue.length})</h2>
          {queue.length === 0 ? <Empty title="No queue entries" /> : (
            <div className="admin-list">
              {queue.map((row) => (
                <div className="admin-row" key={row.id}>
                  <div>
                    <b>{row.listing_title}</b>
                    <div className="small">{row.renter} · {row.start_date} to {row.end_date} · joined {new Date(row.created_at).toLocaleDateString()}</div>
                  </div>
                  <span className={`status status-${row.status === "notified" ? "approved" : row.status === "paused" ? "requested" : "declined"}`}>{row.status}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "reports" && (
        <section className="section">
          <h2 className="display">Reports ({reports.length})</h2>
          {reports.length === 0 ? <Empty title="No reports" /> : (
            <div className="admin-list">
              {reports.map((row) => (
                <div className="admin-row report-row" key={row.id}>
                  <div>
                    <b>{row.category_label}</b> <span className="small muted">{row.reporter_name} reported {row.reported_name}</span>
                    {row.listing_title && <div className="small">Item: {row.listing_title}</div>}
                    <div className="small">{row.details}</div>
                    {row.evidence_url && <a className="small" href={photoUrl(row.evidence_url)} target="_blank" rel="noreferrer">Open evidence</a>}
                    <span className={`status ${row.status === "open" ? "status-requested" : row.status === "resolved" ? "status-completed" : "status-declined"}`}>{row.status}{row.decision ? ` · ${row.decision}` : ""}</span>
                    {row.admin_note && <span className="small muted"> {row.admin_note}</span>}
                  </div>
                  {row.status === "open" && (
                    <div className="row">
                      <button className="btn btn-ghost btn-sm" onClick={() => void post(`/api/admin/reports/${row.id}/resolve`, { action: "dismiss", note }, "Report dismissed.")}>Dismiss</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => void post(`/api/admin/reports/${row.id}/resolve`, { action: "warn", note: note || "Warning issued." }, "Warning sent.")}>Warn</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => void post(`/api/admin/reports/${row.id}/resolve`, { action: "restrict", days: 7, note: note || "Restricted after report." }, "Account restricted for 7 days.")}>Restrict 7d</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => void post(`/api/admin/reports/${row.id}/resolve`, { action: "suspend", days: 14, note: note || "Suspended after report." }, "Account suspended for 14 days.")}>Suspend 14d</button>
                      <button className="btn btn-ghost btn-sm danger" onClick={() => void post(`/api/admin/reports/${row.id}/resolve`, { action: "ban", note: note || "Permanently banned after report." }, "Account banned.")}>Ban</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "appeals" && (
        <section className="section">
          <h2 className="display">Appeals ({appeals.length})</h2>
          {appeals.length === 0 ? <Empty title="No appeals" /> : (
            <div className="admin-list">
              {appeals.map((row) => (
                <div className="admin-row" key={row.id}>
                  <div>
                    <b>{row.name}</b> <span className="small muted">· standing: {row.standing} · {new Date(row.created_at).toLocaleString()}</span>
                    <div className="small">{row.message}</div>
                    <span className={`status ${row.status === "open" ? "status-requested" : row.status === "accepted" ? "status-completed" : "status-declined"}`}>{row.status}</span>
                  </div>
                  {row.status === "open" && (
                    <div className="row">
                      <button className="btn btn-dark btn-sm" onClick={() => void post(`/api/admin/appeals/${row.id}`, { action: "accept", note: note || "Appeal accepted." }, "Appeal accepted.")}>Accept</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => void post(`/api/admin/appeals/${row.id}`, { action: "reject", note: note || "Appeal rejected." }, "Appeal rejected.")}>Reject</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "activity" && (
        <section className="section">
          <h2 className="display">Platform activity</h2>
          <div className="admin-list">
            {activity.map((row) => (
              <div className="admin-row" key={row.id}>
                <div><b>{row.action.replace(/_/g, " ")}</b> <span className="small muted">{row.detail}</span></div>
                <span className="tiny muted">{new Date(row.created_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
