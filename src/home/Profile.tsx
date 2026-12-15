import { useState } from "react";
import { Clapperboard, Loader2, LogOut, Store } from "lucide-react";
import { WorkspaceShell } from "../workspace/Shell";
import { AccountButton, InviteSteps, ProfilePic, useAccount } from "../workspace/Account";
import { signOut, updateAccount, writeToken, type Account, type AccountType } from "../workspace/api";
import { BusinessProfile } from "./BusinessProfile";
import { CreatorProfile } from "./CreatorProfile";
import "./profile.css";

export function Profile() {
  const { account, ready } = useAccount();

  if (!ready) {
    return (
      <WorkspaceShell navKey="profile" title="Profile" subtitle="Your account and your settings.">
        <p className="ws-loading"><Loader2 className="spin" size={16} /> Checking your account…</p>
      </WorkspaceShell>
    );
  }

  if (!account) {
    return <GuestProfile />;
  }

  return account.account_type === "creator" ? <CreatorProfile account={account} /> : <BusinessProfile account={account} />;
}

/** No login yet: pick the account type first, then sign up. */
function GuestProfile() {
  return (
    <WorkspaceShell navKey="profile" title="Join ZimShop" subtitle="One phone number keeps your shop or your videos.">
      <div className="ws-body">
        <section className="profile-hero">
          <h2>Choose the account that fits you</h2>
          <p>A business account lists products. A creator account posts reels. You can switch later.</p>
        </section>
        <div className="type-pair big">
          <div className="type-card on">
            <Store size={22} />
            <b>Business</b>
            <small>List products in My Shop and take orders on WhatsApp.</small>
          </div>
          <div className="type-card on">
            <Clapperboard size={22} />
            <b>Creator</b>
            <small>Post reels, grow a following and tag products.</small>
          </div>
        </div>
        <div className="profile-signin">
          <AccountButton />
          <p className="ws-muted">Tap Sign in, then choose Create account.</p>
        </div>
      </div>
    </WorkspaceShell>
  );
}

/** The settings card on both profiles: rename, switch type, log out. */
export function ProfileSettings({ account, onClose }: { account: Account; onClose: () => void }) {
  const [bio, setBio] = useState(account.bio || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function setType(kind: AccountType) {
    if (busy || kind === account.account_type) return;
    setBusy(true);
    setError("");
    try {
      await updateAccount({ account_type: kind });
      window.dispatchEvent(new Event("zimshop:account"));
      onClose();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not switch the account type.");
    } finally {
      setBusy(false);
    }
  }

  async function leave() {
    try {
      await signOut();
    } catch { /* the token is cleared either way */ }
    writeToken(null);
    onClose();
    window.location.hash = "#/profile";
    window.location.reload();
  }

  return (
    <div className="sheet-scrim" role="dialog" aria-modal="true" aria-label="Settings"
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="sheet auth-sheet">
        <header className="sheet-head">
          <h2>Settings</h2>
          <button className="icon-button" type="button" aria-label="Close" onClick={onClose}>✕</button>
        </header>
        <div className="sheet-body ws">
          <ProfilePic account={account} large />
          <label>Short bio
            <input value={bio} onChange={(event) => setBio(event.target.value)} maxLength={160}
              placeholder="What do you sell or post?" />
          </label>
          <button className="ws-button ghost small" type="button" disabled={busy}
            onClick={() => { setBusy(true); updateAccount({ bio }).then(() => window.dispatchEvent(new Event("zimshop:account"))).catch(() => undefined).finally(() => setBusy(false)); }}>
            Save bio
          </button>
          {!account.invites_done && <InviteSteps />}
          <p className="label">Account type</p>
          <div className="type-pair">
            <button type="button" className={`type-card ${account.account_type === "business" ? "on" : ""}`}
              disabled={busy} onClick={() => void setType("business")}>
              <Store size={18} />
              <b>Business</b>
              <small>Sell products</small>
            </button>
            <button type="button" className={`type-card ${account.account_type === "creator" ? "on" : ""}`}
              disabled={busy} onClick={() => void setType("creator")}>
              <Clapperboard size={18} />
              <b>Creator</b>
              <small>Post reels</small>
            </button>
          </div>
          {busy && <p className="ws-loading"><Loader2 className="spin" size={14} /> Saving…</p>}

          <a className="settings-row" href="#/shop">My Shop<small>Name, town, phone and badge</small></a>
          <a className="settings-row" href="#/products">My Products<small>Add, edit and boost stock</small></a>
          <a className="settings-row" href="#/orders">My Orders<small>Enquiries and sales</small></a>
          <a className="settings-row" href="#/feed">Feed<small>Posts, SnapFind and Trends</small></a>

          <button className="ws-button ghost" type="button" onClick={() => void leave()}>
            <LogOut size={15} /> Log out
          </button>
          {error && <p className="ws-error">{error}</p>}
        </div>
      </div>
    </div>
  );
}
