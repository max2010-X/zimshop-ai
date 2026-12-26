import { useCallback, useEffect, useState } from "react";
import { api, photoUrl } from "../api";
import { Empty, Spinner } from "../ui";

type Summary = {
  accounts: number; listings: number; verifications_waiting: number;
};
type AdminVerification = {
  owner_key: string; name: string; status: string; full_name: string; id_last4: string;
  id_photo_url: string; selfie_url: string; note: string; created_at: string;
};

const KEY_STORE = "zimshop.admin.key";

export function Admin() {
  const [key, setKey] = useState(() => localStorage.getItem(KEY_STORE) || "");
  const [input, setInput] = useState(key);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [verifications, setVerifications] = useState<AdminVerification[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    if (!key) return;
    setLoading(true);
    setError("");
    try {
      const [s, v] = await Promise.all([
        api<Summary>("/api/admin/summary", { adminKey: key }),
        api<{ verifications: AdminVerification[] }>("/api/admin/verifications", { adminKey: key }),
      ]);
      setSummary(s);
      setVerifications(v.verifications);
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

  async function post(path: string, body: unknown) {
    setError("");
    try {
      await api(path, { body, adminKey: key });
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That action failed.");
    }
  }

  if (!key) {
    return (
      <div className="wrap">
        <div className="page-head">
          <span className="eyebrow">Staff only</span>
          <h1 className="display">Admin checks</h1>
          <p className="muted">Check ID documents. Needs the ADMIN_KEY set on the server.</p>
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
          <h1 className="display">Admin checks</h1>
          <p className="muted">Bookings and payments happen on WhatsApp or phone. Staff only check ID documents here.</p>
        </div>
        <button className="btn btn-ghost" onClick={() => { localStorage.removeItem(KEY_STORE); setKey(""); setInput(""); }}>Lock</button>
      </div>

      {loading && <Spinner />}
      {error && <p className="error">{error}</p>}

      {summary && (
        <div className="stat-grid">
          <div className="stat"><span>Accounts</span><b>{summary.accounts}</b></div>
          <div className="stat"><span>Listings</span><b>{summary.listings}</b></div>
          <div className="stat accent"><span>IDs waiting</span><b>{summary.verifications_waiting}</b></div>
        </div>
      )}

      <section className="section">
        <h2 className="display">ID checks</h2>
        <label className="field">
          <span className="label">Note for approve or reject decisions</span>
          <input className="input" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Optional note" maxLength={300} />
        </label>
        {verifications.length === 0 ? <Empty title="No ID checks yet" /> : (
          <div className="admin-list">
            {verifications.map((item) => (
              <div className="admin-row" key={item.owner_key}>
                <div>
                  <b>{item.name}</b> — {item.full_name} · ID ending {item.id_last4}
                  <div className="row">
                    <a className="small" href={photoUrl(item.id_photo_url)} target="_blank" rel="noreferrer">Open ID photo</a>
                    <a className="small" href={photoUrl(item.selfie_url)} target="_blank" rel="noreferrer">Open selfie</a>
                  </div>
                </div>
                <span className={`pay pay-${item.status === "approved" ? "verified" : item.status === "rejected" ? "rejected" : "pending"}`}>{item.status}</span>
                {item.status === "pending" && (
                  <div className="row">
                    <button className="btn btn-dark btn-sm" onClick={() => void post(`/api/admin/verifications/${item.owner_key}`, { action: "approve", note: note || "ID checked." })}>Approve</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => void post(`/api/admin/verifications/${item.owner_key}`, { action: "reject", note: note || "Photos were not clear." })}>Reject</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
