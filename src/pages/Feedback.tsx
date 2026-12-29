import { useState } from "react";
import { Star } from "lucide-react";
import { api } from "../api";


export function Feedback() {
  const [rating, setRating] = useState(5);
  const [needText, setNeedText] = useState("");
  const [dislikeText, setDislikeText] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await api("/api/feedback", { method: "POST", body: { rating, need_text: needText.trim(), dislike_text: dislikeText.trim() } });
      setMessage("Thank you for your feedback.");
      setNeedText("");
      setDislikeText("");
      setRating(5);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send feedback.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="wrap">
      <div className="page-head">
        <span className="eyebrow">Feedback</span>
        <h1 className="display">Help us improve ZimShop AI</h1>
        <p className="muted">Rate your experience and tell us what you need and what you do not need.</p>
      </div>

      <section className="panel">
        <form className="stack" onSubmit={submit}>
          <div className="field">
            <span className="label">Your rating</span>
            <div className="row" style={{ gap: 6 }}>
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  type="button"
                  className="icon-btn"
                  aria-label={`${value} star${value === 1 ? "" : "s"}`}
                  onClick={() => setRating(value)}
                  style={{ color: value <= rating ? "var(--accent, #ff5a36)" : "var(--muted)" }}
                >
                  <Star size={22} fill={value <= rating ? "currentColor" : "none"} />
                </button>
              ))}
            </div>
          </div>

          <label className="field">
            <span className="label">What do you need in the system?</span>
            <textarea
              className="textarea"
              value={needText}
              onChange={(event) => setNeedText(event.target.value)}
              rows={4}
              maxLength={1500}
              placeholder="Features, changes or help you would like to see."
            />
          </label>

          <label className="field">
            <span className="label">What do you not need in the system?</span>
            <textarea
              className="textarea"
              value={dislikeText}
              onChange={(event) => setDislikeText(event.target.value)}
              rows={4}
              maxLength={1500}
              placeholder="Things that feel unnecessary, confusing or should be removed."
            />
          </label>

          {error && <p className="error">{error}</p>}
          {message && <p className="success-text">{message}</p>}

          <div className="row">
            <button className="btn btn-dark" disabled={saving}>{saving ? "Sending..." : "Send feedback"}</button>
          </div>
        </form>
      </section>

      <p className="tiny muted center">Your feedback helps us make ZimShop AI better for everyone.</p>
    </div>
  );
}
