import { useState } from "react";
import { api } from "./api";

const CATEGORIES: { value: string; label: string }[] = [
  { value: "item_not_returned", label: "Item not returned" },
  { value: "damaged_item", label: "Damaged item" },
  { value: "fraudulent", label: "Fraudulent behaviour" },
  { value: "harassment", label: "Harassment" },
  { value: "false_information", label: "False information" },
  { value: "inappropriate", label: "Inappropriate behaviour" },
  { value: "other", label: "Other" },
];

export function ReportBox({ listingId, bookingId, messageId, reportedKey, title = "Report a problem", onDone, onCancel }: {
  listingId?: string;
  bookingId?: string;
  messageId?: string;
  reportedKey?: string;
  title?: string;
  onDone?: () => void;
  onCancel?: () => void;
}) {
  const [category, setCategory] = useState("other");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (messageId) {
        await api(`/api/messages/${messageId}/report`, { body: { category, details } });
      } else {
        await api("/api/reports", { body: { category, details, listing_id: listingId || null, booking_id: bookingId || null, reported_key: reportedKey || null } });
      }
      setSent("Report sent. ZimShop AI staff will review it.");
      setDetails("");
      onDone?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the report.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="report-box" onSubmit={submit}>
      <div className="row between">
        <b>{title}</b>
        {onCancel && <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>Close</button>}
      </div>
      {sent ? <p className="success-text">{sent}</p> : (
        <>
          <label className="field">
            <span className="label">Reason</span>
            <select className="select" value={category} onChange={(event) => setCategory(event.target.value)}>
              {CATEGORIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </label>
          <label className="field">
            <span className="label">What happened?</span>
            <textarea className="textarea" rows={3} value={details} onChange={(event) => setDetails(event.target.value)} maxLength={1500} placeholder="Tell staff what happened. Add dates and details." required minLength={5} />
          </label>
          {error && <p className="error">{error}</p>}
          <button className="btn btn-dark btn-sm" disabled={busy}>{busy ? "Sending..." : "Send report"}</button>
        </>
      )}
      {sent && onCancel && <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>Close</button>}
    </form>
  );
}
