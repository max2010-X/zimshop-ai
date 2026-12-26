import { useCallback, useEffect, useState } from "react";
import { Calendar, MapPin, MessageCircle } from "lucide-react";
import { api, photoUrl } from "../api";
import { useAuth } from "../auth";
import { Empty, Spinner, StatusPill, money } from "../ui";
import type { Booking, Meta } from "../types";

export function BookingCard({ booking, meta, onChanged }: { booking: Booking; meta: Meta | null; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [payKind, setPayKind] = useState<"" | "rental" | "deposit">("");
  const [method, setMethod] = useState("ecocash");
  const [reference, setReference] = useState("");
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");

  const role = booking.role;
  const status = booking.status;
  const rentalPaid = booking.payments.some((p) => p.kind === "rental" && ["pending", "verified"].includes(p.status));
  const depositPaid = booking.payments.some((p) => p.kind === "deposit" && ["pending", "verified", "refunded"].includes(p.status));

  async function act(action: string, note = "") {
    setBusy(true);
    setError("");
    try {
      await api(`/api/bookings/${booking.id}/action`, { body: { action, note } });
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That action failed.");
    } finally {
      setBusy(false);
    }
  }

  async function pay(event: React.FormEvent) {
    event.preventDefault();
    if (!payKind) return;
    setBusy(true);
    setError("");
    try {
      await api(`/api/bookings/${booking.id}/payments`, { body: { kind: payKind, method, reference } });
      setPayKind("");
      setReference("");
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Payment could not be sent.");
    } finally {
      setBusy(false);
    }
  }

  async function review(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(`/api/bookings/${booking.id}/review`, { body: { rating, comment } });
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Review did not send.");
    } finally {
      setBusy(false);
    }
  }

  async function message() {
    try {
      const data = await api<{ conversation: { id: string } }>("/api/conversations", { body: { booking_id: booking.id } });
      window.location.hash = `#/inbox/${data.conversation.id}`;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open the chat.");
    }
  }

  const payAmount = payKind === "rental" ? booking.subtotal : booking.deposit;

  return (
    <article className="booking-card">
      <div className="booking-head">
        <a className="booking-photo" href={`#/listing/${booking.listing_id}`}>
          {booking.listing_photo ? <img src={photoUrl(booking.listing_photo)} alt="" /> : <span className="photo-fallback">Item</span>}
        </a>
        <div className="booking-main">
          <div className="row between">
            <b className="booking-title">{booking.listing_title}</b>
            <StatusPill status={status} />
          </div>
          <p className="small muted">
            <Calendar size={14} /> {booking.start_date} → {booking.end_date} · {booking.days} day{booking.days === 1 ? "" : "s"}
          </p>
          <p className="small muted"><MapPin size={14} /> {booking.delivery_label}</p>
          {booking.other && <p className="small">With <a href={`#/owner/${booking.other.key}`}>{booking.other.name}</a></p>}
          <p className="price-line">Rent {money(booking.subtotal)} {booking.deposit > 0 ? `+ deposit ${money(booking.deposit)}` : ""} = <b>{money(booking.total)}</b></p>
          {booking.status_note && <p className="small note">{booking.status_note}</p>}
          {booking.note && <p className="small muted">Your note: {booking.note}</p>}
        </div>
      </div>

      {booking.payments.length > 0 && (
        <div className="payments">
          {booking.payments.map((payment) => (
            <div className="payment-row" key={payment.id}>
              <span>{payment.kind === "rental" ? "Rent" : "Deposit"} {money(payment.amount)} · {payment.method} · ref {payment.reference}</span>
              <span className={`pay pay-${payment.status}`}>{payment.status}</span>
              {payment.note && <span className="small muted full">{payment.note}</span>}
            </div>
          ))}
        </div>
      )}

      {status === "approved" && role === "renter" && (
        <div className="actions">
          {!rentalPaid && <button className="btn btn-dark btn-sm" onClick={() => { setPayKind(payKind === "rental" ? "" : "rental"); setReference(""); }}>Pay rent {money(booking.subtotal)}</button>}
          {booking.deposit > 0 && !depositPaid && <button className="btn btn-dark btn-sm" onClick={() => { setPayKind(payKind === "deposit" ? "" : "deposit"); setReference(""); }}>Pay deposit {money(booking.deposit)}</button>}
          {rentalPaid && (booking.deposit <= 0 || depositPaid) && <span className="small muted">Payments sent. Waiting for a person to verify them.</span>}
          {payKind && (
            <form className="pay-form" onSubmit={pay}>
              <div className="notice">
                <b>Pay {money(payAmount)} by {payKind === "rental" ? "rent" : "deposit"}</b>
                <p className="small">
                  {meta?.ecocash_number
                    ? <>Send {money(payAmount)} to the ZimShop {method === "ecocash" ? "EcoCash" : "payment"} number <b>{meta.ecocash_number}</b> ({meta.cash_name}), then type the transaction reference below.</>
                    : <>The payment number is not set on the server yet. The ZimShop team will share it before you pay. You can still submit your reference.</>}
                </p>
              </div>
              <div className="two">
                <label className="field">
                  <span className="label">Method</span>
                  <select className="select" value={method} onChange={(event) => setMethod(event.target.value)}>
                    {(meta?.payment_methods || [{ value: "ecocash", label: "EcoCash" }]).map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                  </select>
                </label>
                <label className="field">
                  <span className="label">Payment reference</span>
                  <input className="input" value={reference} onChange={(event) => setReference(event.target.value)} minLength={3} maxLength={80} required placeholder="e.g. MP250101.1234" />
                </label>
              </div>
              <button className="btn btn-accent btn-sm" disabled={busy}>{busy ? "Sending..." : "Submit payment for checking"}</button>
              <p className="tiny muted">ZimShop AI never marks a payment by itself. A person checks the money first.</p>
            </form>
          )}
        </div>
      )}

      <div className="actions">
        {status === "requested" && role === "owner" && (
          <>
            <button className="btn btn-dark btn-sm" onClick={() => void act("approve")} disabled={busy}>Approve request</button>
            <button className="btn btn-ghost btn-sm" onClick={() => void act("decline")} disabled={busy}>Decline</button>
          </>
        )}
        {status === "paid" && role === "owner" && (
          <button className="btn btn-dark btn-sm" onClick={() => void act("dispatch")} disabled={busy}>Mark handed over / dispatched</button>
        )}
        {status === "dispatched" && role === "renter" && (
          <button className="btn btn-dark btn-sm" onClick={() => void act("receive")} disabled={busy}>I received the item</button>
        )}
        {status === "received" && role === "renter" && (
          <button className="btn btn-dark btn-sm" onClick={() => void act("request_return")} disabled={busy}>Request return</button>
        )}
        {status === "return_pending" && role === "owner" && (
          <button className="btn btn-dark btn-sm" onClick={() => void act("confirm_return")} disabled={busy}>Confirm return is good</button>
        )}
        {(status === "requested" || status === "approved") && (
          <button className="btn btn-ghost btn-sm" onClick={() => void act("cancel")} disabled={busy}>Cancel booking</button>
        )}
        {["paid", "dispatched", "received", "return_pending"].includes(status) && (
          <button className="btn btn-ghost btn-sm" onClick={() => void act("dispute", "Please review this booking.")} disabled={busy}>Open a dispute</button>
        )}
        <button className="btn btn-ghost btn-sm" onClick={() => void message()}><MessageCircle size={15} /> Message</button>
      </div>

      {booking.can_review && (
        <form className="review-form" onSubmit={review}>
          <b>Leave a review</b>
          <div className="row">
            <select className="select" value={rating} onChange={(event) => setRating(Number(event.target.value))} aria-label="Rating">
              {[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{"★".repeat(value)} {value}</option>)}
            </select>
            <input className="input" value={comment} onChange={(event) => setComment(event.target.value)} placeholder="How was the item and the owner?" maxLength={600} />
            <button className="btn btn-dark btn-sm" disabled={busy}>Send review</button>
          </div>
        </form>
      )}
      {booking.my_review && <p className="small muted">Your review: {"★".repeat(booking.my_review.rating)} {booking.my_review.comment}</p>}
      {booking.reviews && booking.reviews.length > 0 && (
        <div className="small muted">
          {booking.reviews.map((item) => <p key={item.id}>“{item.comment || "No comment"}” — {item.author_name} {"★".repeat(item.rating)}</p>)}
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </article>
  );
}

export function Bookings() {
  const { account, openAuth } = useAuth();
  const [tab, setTab] = useState<"renter" | "owner">("renter");
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!account) return;
    setLoading(true);
    setError("");
    try {
      const data = await api<{ bookings: Booking[] }>(`/api/bookings?role=${tab}`);
      setBookings(data.bookings);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load bookings.");
    } finally {
      setLoading(false);
    }
  }, [account, tab]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    api<Meta>("/api/meta").then(setMeta).catch(() => undefined);
  }, []);

  if (!account) {
    return (
      <div className="wrap">
        <Empty title="Sign in to see your rentals" text="Track requests, payments, handovers and returns in one place.">
          <button className="btn btn-dark" onClick={() => openAuth("login")}>Sign in</button>
        </Empty>
      </div>
    );
  }

  return (
    <div className="wrap">
      <div className="page-head">
        <span className="eyebrow">Rentals</span>
        <h1 className="display">Your bookings</h1>
        <p className="muted">Every request, payment, handover and return. Real status only.</p>
      </div>
      <div className="tabs">
        <button className={tab === "renter" ? "tab active" : "tab"} onClick={() => setTab("renter")}>Things I am renting</button>
        <button className={tab === "owner" ? "tab active" : "tab"} onClick={() => setTab("owner")}>Requests for my items</button>
      </div>
      {loading ? <Spinner /> : error ? (
        <Empty title="Could not load bookings" text={error}><button className="btn btn-dark" onClick={() => void load()}>Try again</button></Empty>
      ) : bookings.length === 0 ? (
        <Empty
          title={tab === "renter" ? "No rentals yet" : "No requests yet"}
          text={tab === "renter" ? "Find something you love and send a rental request." : "Share your listings so renters can find them."}
        >
          {tab === "renter" ? <a className="btn btn-dark" href="#/discover">Discover outfits</a> : <a className="btn btn-dark" href="#/studio">Open Studio</a>}
        </Empty>
      ) : (
        <div className="booking-list">
          {bookings.map((booking) => <BookingCard key={booking.id} booking={booking} meta={meta} onChanged={() => void load()} />)}
        </div>
      )}
    </div>
  );
}
