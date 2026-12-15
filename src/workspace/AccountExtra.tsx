import { useState } from "react";
import { Camera, Check, Loader2, Send } from "lucide-react";
import { absolute, inviteText, sendInvite, updateAccount, uploadAvatar, waLink, type Account } from "./api";
import "../home/post.css";

/** The profile picture picker. The photo then shows on every post, reel and product. */
export function ProfilePic({ account, large = false }: { account: Account; large?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const url = await uploadAvatar(file);
      await updateAccount({ avatar_url: url });
      window.dispatchEvent(new Event("zimshop:account"));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "The photo did not save.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="profile-pic-row">
      <span className="post-avatar" style={{ width: large ? 72 : 52, height: large ? 72 : 52, borderRadius: "50%" }} aria-hidden="true">
        {account.avatar_url
          ? <img src={absolute(account.avatar_url)} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "50%" }} />
          : (account.name.slice(0, 1).toUpperCase() || "Z")}
      </span>
      <label className="ws-button ghost small">
        {busy ? <Loader2 className="spin" size={14} /> : <Camera size={14} />}
        {account.avatar_url ? "Change photo" : "Add profile photo"}
        <input type="file" accept="image/png,image/jpeg,image/webp" hidden
          onChange={(event) => { void pick(event.target.files?.[0]); event.target.value = ""; }} />
      </label>
      {error && <p className="ws-error">{error}</p>}
    </div>
  );
}

/** Send the invite link to 3 friends on WhatsApp. The account opens when this is done. */
export function InviteSteps() {
  const [sent, setSent] = useState(0);
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const need = Math.max(0, 3 - sent);

  async function sendTo(number: string) {
    setBusy(true);
    setError("");
    try {
      const body = await sendInvite(number.trim());
      setSent(body.account.invites_sent ?? sent + 1);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not save the invite.");
    } finally {
      setBusy(false);
    }
  }

  const text = inviteText();
  return (
    <section className="invite-box">
      <h3>Invite 3 friends on WhatsApp</h3>
      <p className="ws-muted">
        {sent >= 3
          ? "Done. You sent the invite link to 3 friends."
          : `Send the ZimShop link to ${need} more ${need === 1 ? "friend" : "friends"}. Your account opens when 3 are sent.`}
      </p>
      <div className="invite-bar" aria-hidden="true">
        {[0, 1, 2].map((index) => (
          <span key={index} className={index < sent ? "on" : ""}>{index < sent ? "✓" : index + 1}</span>
        ))}
      </div>
      <label>Friend phone (optional)
        <input value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="0771 234 567" inputMode="tel" />
      </label>
      <div className="ws-actions wrap">
        <a className="ws-button small" href={waLink(phone, text) || `https://wa.me/?text=${encodeURIComponent(text)}`}
          target="_blank" rel="noopener noreferrer"
          onClick={() => { void sendTo(phone); }}>
          <Send size={14} /> Send invite on WhatsApp
        </a>
        <button className="ws-button ghost small" type="button" disabled={busy || sent >= 3}
          onClick={() => { void sendTo(phone); }}>
          {busy ? <Loader2 className="spin" size={14} /> : <Check size={14} />} I sent it
        </button>
      </div>
      <p className="ws-muted">Tap Send invite, send the message, then come back. If you typed a friend number, one invite counts for that friend.</p>
      {error && <p className="ws-error">{error}</p>}
    </section>
  );
}
