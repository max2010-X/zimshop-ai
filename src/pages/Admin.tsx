import { useCallback, useEffect, useState } from "react";
import { api, photoUrl } from "../api";
import { Empty, Spinner, StatusPill, money } from "../ui";

type Summary = {
  accounts: number; listings: number; bookings_by_status: Record<string, number>; payments_waiting: number;
  rent_verified: number; deposits_held: number; deposits_refunded: number; verifications_waiting: number; disputes_open: number;
};
type AdminPayment = {
  id: string; booking_id: string; kind: string; method: string; reference: string; amount: number;
  status: string; note: string; created_at: string; listing_title: string; booking_status: string; renter: string; owner: string;
};
type AdminVerification = {
  owner_key: string; name: string; status: string; full_name: string; id_last4: string;
  id_photo_url: string; selfie_url: string; note: string; created_at: string;
};
type AdminBooking = {
  id: string; listing_title: string; status: string; renter: string; owner: string;
  start_date: string; end_date: string; total: number; deposit: number; status_note: string;
};

const KEY_STORE = "zimshop.admin.key";

export function Admin() {
  const [key, setKey] = useState(() => localStorage.getItem(KEY_STORE) || "");
  const [input, setInput] = useState(key);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [payments, setPayments] = useState<AdminPayment[]>([]);
  const [verifications, setVerifications] = useState<AdminVerification[]>([]);
  const [bookings, setBookings] = useState<AdminBooking[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    if (!key) return;
    setLoading(true);
    setError("");
    try {
      const [s, p, v, b] = await Promise.all([
        api<Summary>("/api/admin/summary", { adminKey: key }),
        api<{ payments: AdminPayment[] }>("/api/admin/payments", { adminKey: key }),
        api<{ verifications: AdminVerification[] }>("/api/admin/verifications", { adminKey: key }),
        api<{ bookings: AdminBooking[] }>("/api/admin/bookings", { adminKey: key }),
      ]);
      setSummary(s);
      setPayments(p.payments);
      setVerifications(v.verifications);
      setBookings(b.bookings);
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
          <p className="muted">Verify payments and ID checks. Needs the ADMIN_KEY set on the server.</p>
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
          <p className="muted">A person verifies every payment before a booking is marked paid.</p>
        </div>
        <button className="btn btn-ghost" onClick={() => { localStorage.removeItem(KEY_STORE); setKey(""); setInput(""); }}>Lock</button>
      </div>

      {loading && <Spinner />}
      {error && <p className="error">{error}</p>}

      {summary && (
        <div className="stat-grid">
          <div className="stat"><span>Accounts</span><b>{summary.accounts}</b></div>
          <div className="stat"><span>Listings</span><b>{summary.listings}</b></div>
          <div className="stat accent"><span>Rent verified</span><b>{money(summary.rent_verified)}</b></div>
          <div className="stat"><span>Deposits held</span><b>{money(summary.deposits_held)}</b></div>
          <div className="stat"><span>Deposits refunded</span><b>{money(summary.deposits_refunded)}</b></div>
          <div className="stat"><span>Payments waiting</span><b>{summary.payments_waiting}</b></div>
          <div className="stat"><span>IDs waiting</span><b>{summary.verifications_waiting}</b></div>
          <div className="stat"><span>Open disputes</span><b>{summary.disputes_open}</b></div>
        </div>
      )}

      <section className="section">
        <h2 className="display">Payments</h2>
        <label className="field">
          <span className="label">Note for reject or dispute decisions</span>
          <input className="input" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Optional note" maxLength={300} />
        </label>
        {payments.length === 0 ? <Empty title="No payments yet" /> : (
          <div className="admin-list">
            {payments.map((payment) => (
              <div className="admin-row" key={payment.id}>
                <div>
                  <b>{payment.kind === "rental" ? "Rent" : "Deposit"} {money(payment.amount)}</b> · {payment.listing_title}
                  <div className="small muted">{payment.renter} → {payment.owner} · {payment.method} · ref {payment.reference} · booking {payment.booking_status}</div>
                </div>
                <span className={`pay pay-${payment.status}`}>{payment.status}</span>
                <div className="row">
                  {payment.status === "pending" && (
                    <>
                      <button className="btn btn-dark btn-sm" onClick={() => void post(`/api/admin/payments/${payment.id}/verify`, {})}>Verify money in</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => void post(`/api/admin/payments/${payment.id}/reject`, { action: "reject", note })}>Reject</button>
                    </>
                  )}
                  {payment.kind === "deposit" && payment.status === "verified" && payment.booking_status === "completed" && (
                    <button className="btn btn-dark btn-sm" onClick={() => void post(`/api/admin/payments/${payment.id}/refund`, {})}>Refund deposit</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="section">
        <h2 className="display">ID checks</h2>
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

      <section className="section">
        <h2 className="display">Bookings</h2>
        {bookings.length === 0 ? <Empty title="No bookings yet" /> : (
          <div className="admin-list">
            {bookings.map((booking) => (
              <div className="admin-row" key={booking.id}>
                <div>
                  <b>{booking.listing_title}</b> · {booking.renter} → {booking.owner}
                  <div className="small muted">{booking.start_date} → {booking.end_date} · total {money(booking.total)} · deposit {money(booking.deposit)}</div>
                  {booking.status_note && <div className="small muted">{booking.status_note}</div>}
                </div>
                <StatusPill status={booking.status} />
                {booking.status === "disputed" && (
                  <div className="row">
                    <button className="btn btn-dark btn-sm" onClick={() => void post(`/api/admin/bookings/${booking.id}/resolve`, { action: "complete", note: note || "Resolved by staff" })}>Close as completed</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => void post(`/api/admin/bookings/${booking.id}/resolve`, { action: "cancel", note: note || "Resolved by staff" })}>Close as cancelled</button>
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
