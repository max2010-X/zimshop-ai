import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Bell, CalendarClock, Check, MessageCircle, RotateCcw, X } from "lucide-react";
import { api, photoUrl } from "../api";
import { useAuth } from "../auth";
import { Empty, Spinner, money } from "../ui";
import { ReportBox } from "../report";
import type { DashboardData, Rental } from "../types";

export const RENTAL_STATUS: Record<string, string> = {
  requested: "Request sent",
  approved: "Approved",
  active: "With renter",
  return_pending: "Return pending",
  completed: "Completed",
  declined: "Declined",
  cancelled: "Cancelled",
  disputed: "In dispute",
  paid: "Approved",
  dispatched: "On the way",
  received: "With renter",
};

function Status({ status }: { status: string }) {
  return <span className={`status status-${status}`}>{RENTAL_STATUS[status] || status}</span>;
}

function newEndPrompt(rental: Rental): string | null {
  const value = window.prompt(`New return date for "${rental.listing_title}" (YYYY-MM-DD). Current return: ${rental.end_date}`, rental.end_date);
  if (!value) return null;
  const clean = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    window.alert("Type the date like 2026-07-15.");
    return null;
  }
  return clean;
}

export function Dashboard() {
  const { account, openAuth } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busyId, setBusyId] = useState("");
  const [tab, setTab] = useState(() => {
    const query = window.location.hash.split("?")[1] || "";
    return new URLSearchParams(query).get("tab") || "overview";
  });
  const [reportBooking, setReportBooking] = useState<Rental | null>(null);

  useEffect(() => {
    const onHash = () => {
      const path = window.location.hash.replace(/^#\/?/, "").split("?")[0];
      const query = window.location.hash.split("?")[1] || "";
      const next = new URLSearchParams(query).get("tab");
      if (path === "dashboard" && next) setTab(next);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const load = useCallback(async () => {
    if (!account) return;
    setLoading(true);
    setError("");
    try {
      const res = await api<DashboardData>("/api/dashboard");
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your dashboard.");
    } finally {
      setLoading(false);
    }
  }, [account]);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(rental: Rental, action: string, body?: Record<string, unknown>) {
    setError("");
    setMessage("");
    setBusyId(rental.id);
    try {
      await api(`/api/rentals/${rental.id}/${action}`, { body: body ?? {} });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That action failed.");
    } finally {
      setBusyId("");
    }
  }

  async function openChat(rental: Rental) {
    setError("");
    try {
      const res = await api<{ conversation: { id: string } }>("/api/conversations", { body: { booking_id: rental.id } });
      window.location.hash = `#/inbox/${res.conversation.id}`;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open the chat.");
    }
  }

  async function readAll() {
    try {
      await api("/api/notifications/read-all", { body: {} });
      await load();
    } catch {
      /* ignore */
    }
  }

  async function openNotification(id: string, link: string) {
    try {
      await api(`/api/notifications/${id}/read`, { body: {} });
    } catch {
      /* ignore */
    }
    if (link) window.location.hash = link.startsWith("#") ? link : `#/${link}`;
    else await load();
  }

  if (!account) {
    return (
      <div className="wrap signin-page">
        <Empty title="Sign in to open your dashboard" text="Manage rentals, requests, lending, returns, notifications and reports in one place.">
          <div className="row center">
            <button className="btn btn-dark" onClick={() => openAuth("login")}>Sign in</button>
            <button className="btn btn-ghost" onClick={() => openAuth("register")}>Create account</button>
          </div>
        </Empty>
      </div>
    );
  }

  const status = data?.standing.status || "active";

  const card = (rental: Rental, opts: { owner?: boolean } = {}) => (
    <RentalCard
      key={rental.id}
      rental={rental}
      busy={busyId === rental.id}
      onAction={act}
      onChat={() => void openChat(rental)}
      onReport={() => setReportBooking(rental)}
      showRole={!opts.owner}
    />
  );

  return (
    <div className="wrap dashboard-page">
      <div className="page-head row between wrap-row">
        <div>
          <span className="eyebrow">Dashboard</span>
          <h1 className="display">Hi {account.name.split(" ")[0]}</h1>
          <p className="muted">Rentals, requests, lending, returns, messages and reports in one place.</p>
        </div>
        <div className="row">
          <a className="btn btn-ghost btn-sm" href="#/inbox"><MessageCircle size={15} /> Messages{data && data.unread_messages > 0 ? ` (${data.unread_messages})` : ""}</a>
          <a className="btn btn-ghost btn-sm" href="#/studio">Studio</a>
        </div>
      </div>

      {status !== "active" && (
        <div className={status === "flagged" ? "notice" : "notice danger"}>
          <b><AlertTriangle size={16} /> Account status: {status}</b>
          <p className="small">
            {data?.standing.reason || "Staff are checking your account."}
            {(status === "suspended" || status === "banned") && " You can send an appeal from the sign-in form."}
          </p>
        </div>
      )}
      {error && <p className="error">{error}</p>}
      {message && <p className="success-text">{message}</p>}

      <div className="profile-tabs" role="tablist" aria-label="Dashboard sections">
        {[
          ["overview", "Overview", ""],
          ["requests", "Requests", data ? ` (${data.counts.pending_incoming + data.counts.pending_outgoing})` : ""],
          ["rentals", "My rentals", data ? ` (${data.my_rentals.length})` : ""],
          ["lending", "Lending", data ? ` (${data.people_borrowing.length})` : ""],
          ["history", "History", ""],
          ["notifications", "Notifications", data && data.unread_notifications ? ` (${data.unread_notifications})` : ""],
          ["support", "Reports & support", ""],
        ].map(([key, label, extra]) => (
          <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? "profile-tab active" : "profile-tab"} onClick={() => setTab(key)}>
            {label}{extra}
          </button>
        ))}
      </div>

      {loading && !data ? <Spinner /> : data && (
        <>
          {tab === "overview" && (
            <>
              <div className="stat-grid">
                <div className="stat"><span>Pending requests</span><b>{data.counts.pending_incoming + data.counts.pending_outgoing}</b></div>
                <div className="stat"><span>Approved</span><b>{data.counts.approved}</b></div>
                <div className="stat accent"><span>Active rentals</span><b>{data.counts.active}</b></div>
                <div className="stat"><span>Completed</span><b>{data.counts.completed}</b></div>
              </div>

              <div className="dash-grid">
                <section className="panel">
                  <h2 className="display"><CalendarClock size={20} /> Upcoming returns</h2>
                  {data.upcoming_returns.length === 0 ? <p className="small muted">No returns in the next 7 days.</p> : (
                    <div className="booking-list">{data.upcoming_returns.map((rental) => card(rental))}</div>
                  )}
                </section>
                <section className="panel">
                  <h2 className="display">Waiting queue</h2>
                  {data.queue.length === 0 ? <p className="small muted">You are not waiting for any item.</p> : (
                    <div className="booking-list">
                      {data.queue.map((entry) => (
                        <div className="queue-row" key={entry.id}>
                          <div>
                            <b>{entry.listing_title}</b>
                            <div className="small muted">{entry.start_date} to {entry.end_date} · {entry.days} days</div>
                            <span className={`status status-${entry.status === "notified" ? "approved" : "requested"}`}>{entry.status_label} · #{entry.position}</span>
                          </div>
                          <div className="row">
                            <a className="btn btn-ghost btn-sm" href={`#/listing/${entry.listing_id}`}>Open item</a>
                            <button className="btn btn-ghost btn-sm" onClick={async () => {
                              try { await api(`/api/queue/${entry.id}`, { method: "DELETE" }); await load(); }
                              catch (err) { setError(err instanceof Error ? err.message : "Could not leave the queue."); }
                            }}>Leave queue</button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>

              <div className="dash-grid">
                <section className="panel">
                  <h2 className="display">People borrowing my items</h2>
                  {data.people_borrowing.length === 0 ? <p className="small muted">Nobody is borrowing your items right now.</p> : (
                    <div className="booking-list">{data.people_borrowing.map((rental) => card(rental, { owner: true }))}</div>
                  )}
                </section>
                <section className="panel">
                  <h2 className="display">People I am borrowing from</h2>
                  {data.borrowing_from.length === 0 ? <p className="small muted">You are not borrowing anything right now.</p> : (
                    <div className="booking-list">{data.borrowing_from.map((rental) => card(rental))}</div>
                  )}
                </section>
              </div>

              {data.approved.length > 0 && (
                <section className="panel">
                  <div className="row between">
                    <h2 className="display"><Check size={20} /> Approved requests ({data.approved.length})</h2>
                    <button className="btn btn-ghost btn-sm" onClick={() => setTab("requests")}>Open requests</button>
                  </div>
                  <p className="small muted">These requests are approved. Open the chat to arrange handover and payment.</p>
                  <div className="booking-list">{data.approved.map((rental) => card(rental))}</div>
                </section>
              )}
            </>
          )}

          {tab === "requests" && (
            <div className="dash-grid">
              <section className="panel">
                <h2 className="display">Requests for my items ({data.pending_requests.incoming.length})</h2>
                {data.pending_requests.incoming.length === 0 ? <p className="small muted">No new requests for your items.</p> : (
                  <div className="booking-list">{data.pending_requests.incoming.map((rental) => card(rental, { owner: true }))}</div>
                )}
              </section>
              <section className="panel">
                <h2 className="display">My requests ({data.pending_requests.outgoing.length})</h2>
                {data.pending_requests.outgoing.length === 0 ? <p className="small muted">You have no requests waiting for an owner.</p> : (
                  <div className="booking-list">{data.pending_requests.outgoing.map((rental) => card(rental))}</div>
                )}
              </section>
              <section className="panel dash-span">
                <h2 className="display"><Check size={20} /> Approved rentals ({data.approved.length})</h2>
                {data.approved.length === 0 ? <p className="small muted">No approved rentals yet. When an owner approves a request, it shows here.</p> : (
                  <div className="booking-list">{data.approved.map((rental) => card(rental))}</div>
                )}
              </section>
            </div>
          )}

          {tab === "rentals" && (
            <section className="panel">
              <h2 className="display">My rentals</h2>
              {data.my_rentals.length === 0 ? (
                <Empty title="No rentals yet" text="Pick an item and choose your collection and return dates.">
                  <a className="btn btn-dark" href="#/browse">Browse rentals</a>
                </Empty>
              ) : <div className="booking-list">{data.my_rentals.map((rental) => card(rental))}</div>}
            </section>
          )}

          {tab === "lending" && (
            <div className="dash-grid">
              <section className="panel">
                <h2 className="display">People currently borrowing my items</h2>
                {data.people_borrowing.length === 0 ? <p className="small muted">Nobody is borrowing your items right now.</p> : (
                  <div className="booking-list">{data.people_borrowing.map((rental) => card(rental, { owner: true }))}</div>
                )}
              </section>
              <section className="panel">
                <div className="row between">
                  <h2 className="display">Items I have listed ({data.listed_items.length})</h2>
                  <a className="btn btn-ghost btn-sm" href="#/studio">Open Studio</a>
                </div>
                {data.listed_items.length === 0 ? <p className="small muted">You have not listed any items yet.</p> : (
                  <div className="studio-list">
                    {data.listed_items.map((item) => (
                      <a className="studio-row" key={item.id} href={`#/listing/${item.id}`}>
                        <span className="studio-photo">{item.photos[0] ? <img src={photoUrl(item.photos[0])} alt="" /> : <span className="photo-fallback">No photo</span>}</span>
                        <span className="studio-info">
                          <b>{item.title}</b>
                          <span className="small muted">{item.category} · {money(item.price_per_day)}/day</span>
                          <span className={item.is_active ? "status status-completed" : "status status-declined"}>{item.is_active ? "Live" : "Hidden"}</span>
                        </span>
                      </a>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {tab === "history" && (
            <div className="dash-grid">
              <section className="panel">
                <h2 className="display">Completed ({data.completed.length})</h2>
                {data.completed.length === 0 ? <p className="small muted">No completed rentals yet.</p> : (
                  <div className="booking-list">{data.completed.map((rental) => card(rental))}</div>
                )}
              </section>
              <section className="panel">
                <h2 className="display">Cancelled or declined ({data.cancelled.length})</h2>
                {data.cancelled.length === 0 ? <p className="small muted">Nothing cancelled.</p> : (
                  <div className="booking-list">{data.cancelled.map((rental) => card(rental))}</div>
                )}
              </section>
            </div>
          )}

          {tab === "notifications" && (
            <section className="panel">
              <div className="row between">
                <h2 className="display"><Bell size={20} /> Notifications</h2>
                {data.unread_notifications > 0 && <button className="btn btn-ghost btn-sm" onClick={() => void readAll()}>Mark all read</button>}
              </div>
              {data.notifications.length === 0 ? <p className="small muted">No notifications yet.</p> : (
                <div className="notif-list">
                  {data.notifications.map((item) => (
                    <button key={item.id} className={item.read ? "notif-row" : "notif-row unread"} onClick={() => void openNotification(item.id, item.link)}>
                      <b>{item.title}</b>
                      <span className="small muted">{item.body}</span>
                      <span className="tiny muted">{new Date(item.created_at).toLocaleString()}</span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {tab === "support" && (
            <div className="dash-grid">
              <section className="panel">
                <h2 className="display">My reports</h2>
                <p className="small muted">To report a person, open their listing or your chat with them and tap Report.</p>
                {data.reports.length === 0 ? <p className="small muted">You have not sent any reports.</p> : (
                  <div className="booking-list">
                    {data.reports.map((report) => (
                      <div className="queue-row" key={report.id}>
                        <div>
                          <b>{report.category.replace(/_/g, " ")}</b>
                          <div className="small muted">{report.details}</div>
                          <span className="status status-requested">{report.status}{report.decision ? ` · ${report.decision}` : ""}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
              <section className="panel">
                <h2 className="display">Account support</h2>
                <p className="small muted">Questions about a rental, a deposit, a return or a report? Message the other person in Inbox first. If you cannot agree, open a dispute on the rental and staff will review it.</p>
                <div className="row">
                  <a className="btn btn-ghost btn-sm" href="#/inbox">Open messages{data.unread_messages > 0 ? ` (${data.unread_messages})` : ""}</a>
                  <a className="btn btn-ghost btn-sm" href="#/profile">Profile & identity</a>
                </div>
              </section>
            </div>
          )}

          {reportBooking && (
            <div className="modal-backdrop" onClick={() => setReportBooking(null)}>
              <div className="sheet" onClick={(event) => event.stopPropagation()}>
                <ReportBox
                  bookingId={reportBooking.id}
                  title={`Report about "${reportBooking.listing_title}"`}
                  onCancel={() => setReportBooking(null)}
                />
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function RentalCard({ rental, busy, onAction, onChat, onReport, showRole = true }: {
  rental: Rental;
  busy: boolean;
  onAction: (rental: Rental, action: string, body?: Record<string, unknown>) => Promise<void>;
  onChat: () => void;
  onReport: () => void;
  showRole?: boolean;
}) {
  const [note, setNote] = useState("");
  const a = rental.actions;
  const other = rental.other;

  return (
    <div className="booking-card">
      <div className="booking-head">
        <a className="booking-photo" href={`#/listing/${rental.listing_id}`}>
          {rental.listing_photo ? <img src={photoUrl(rental.listing_photo)} alt="" /> : <span className="photo-fallback">Item</span>}
        </a>
        <div className="booking-main">
          <div className="row between">
            <b className="booking-title"><a href={`#/listing/${rental.listing_id}`}>{rental.listing_title}</a></b>
            <Status status={rental.status} />
          </div>
          <p className="small muted">Ref {rental.ref} · {rental.days} days</p>
          <p className="small"><CalendarClock size={14} /> {rental.start_date} to {rental.end_date}</p>
          <p className="small">{money(rental.daily_price)}/day · rent {money(rental.subtotal)} + deposit {money(rental.deposit)} = <b>{money(rental.total)}</b></p>
          {other && <p className="small muted">{showRole ? (rental.role === "owner" ? "Renter: " : "Owner: ") : ""}{other.name} · {rental.delivery_label}{rental.delivery_address ? ` · ${rental.delivery_address}` : ""}</p>}
          {rental.note && <p className="small note">Instructions: {rental.note}</p>}
          {rental.status_note && <p className="small muted">{rental.status_note}</p>}
        </div>
      </div>
      {(a.approve || a.decline || a.cancel || a.handover || a.return || a.confirm_return || a.extend || a.dispute) && (
        <div className="actions">
          {a.approve && <button className="btn btn-dark btn-sm" disabled={busy} onClick={() => void onAction(rental, "approve", { note })}><Check size={15} /> Approve</button>}
          {a.decline && <button className="btn btn-ghost btn-sm danger" disabled={busy} onClick={() => void onAction(rental, "decline", { note })}><X size={15} /> Decline</button>}
          {a.handover && <button className="btn btn-dark btn-sm" disabled={busy} onClick={() => void onAction(rental, "handover", { note })}>Handed over / dispatched</button>}
          {a.return && <button className="btn btn-dark btn-sm" disabled={busy} onClick={() => void onAction(rental, "return", { note })}><RotateCcw size={15} /> Mark returned</button>}
          {a.confirm_return && <button className="btn btn-dark btn-sm" disabled={busy} onClick={() => void onAction(rental, "confirm-return", { note })}><Check size={15} /> Confirm return received</button>}
          {a.extend && (
            <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => {
              const date = newEndPrompt(rental);
              if (date) void onAction(rental, "extend", { new_end_date: date });
            }}>Extend</button>
          )}
          {a.cancel && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => void onAction(rental, "cancel", { note })}>Cancel</button>}
          {a.dispute && <button className="btn btn-ghost btn-sm danger" disabled={busy} onClick={() => {
            const reason = window.prompt("Tell staff what went wrong with this rental:");
            if (reason !== null) void onAction(rental, "dispute", { note: reason });
          }}><AlertTriangle size={15} /> Open dispute</button>}
          {(a.approve || a.decline) && (
            <input className="input note-input" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Optional note for the renter (decline reason, handover time...)" maxLength={500} />
          )}
        </div>
      )}
      <div className="actions">
        <button className="btn btn-ghost btn-sm" onClick={onChat}><MessageCircle size={15} /> Message</button>
        <a className="btn btn-ghost btn-sm" href={`#/listing/${rental.listing_id}`}>View item</a>
        {other && <button className="btn btn-ghost btn-sm danger" onClick={onReport}><AlertTriangle size={15} /> Report</button>}
      </div>
    </div>
  );
}
