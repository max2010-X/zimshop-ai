import { useState } from "react";
import { Clapperboard, Store } from "lucide-react";
import { BottomNav } from "./BottomNav";
import { AccountButton, useAccount } from "../workspace/Account";
import { signOut, updateAccount, writeToken, type AccountType } from "../workspace/api";
import { BusinessProfile } from "./BusinessProfile";
import { CreatorProfile } from "./CreatorProfile";
import "./profile.css";

/** The signed-in profile: business dashboard or creator page. */
export function Profile() {
  const { account, ready } = useAccount();
  const [showSettings, setShowSettings] = useState(false);

  if (!ready) {
    return (
      <div className="store">
        <header className="store-top">
          <div className="store-bar">
            <p className="pro-title">Profile</p>
            <span className="grow" />
            <AccountButton />
          </div>
        </header>
        <p className="ws-loading">Loading…</p>
        <BottomNav active="profile" />
      </div>
    );
  }

  if (!account) {
    return (
      <div className="store">
        <header className="store-top">
          <div className="store-bar">
            <p className="pro-title">Profile</p>
            <span className="grow" />
            <AccountButton />
          </div>
        </header>
        <main className="pro-choose">
          <p className="eyebrow">Your account</p>
          <h1>Choose your account</h1>
          <p className="home-sub">One account can switch later. Pick the one you need now.</p>
          <div className="pro-choose-grid">
            <button className="pro-choose-card" type="button" onClick={() => window.dispatchEvent(new CustomEvent("open-account"))}>
              <Store size={26} />
              <b>Business</b>
              <span>List products in My Shop and get orders on WhatsApp. Simple like a shop page.</span>
            </button>
            <button className="pro-choose-card" type="button" onClick={() => window.dispatchEvent(new CustomEvent("open-account"))}>
              <Clapperboard size={26} />
              <b>Creator</b>
              <span>Post reels and grow followers. Simple like a TikTok profile.</span>
            </button>
          </div>
          <p className="ws-muted">Sign in or create an account to set this up.</p>
          <div className="pro-choose-sign"><AccountButton /></div>
        </main>
        <BottomNav active="profile" />
      </div>
    );
  }

  return (
    <>
      {account.account_type === "business"
        ? <BusinessProfile account={account} onOpenSettings={() => setShowSettings(true)} />
        : <CreatorProfile account={account} onOpenSettings={() => setShowSettings(true)} />}
      {showSettings && <ProfileSettings account={account} onClose={() => setShowSettings(false)} />}
    </>
  );
}

/** Simple settings: switch account type and log out. */
function ProfileSettings({ account, onClose }: { account: { name: string; phone: string; account_type: AccountType }; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState(account.name);

  async function switchType(kind: AccountType) {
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

  async function saveName() {
    if (busy || !name.trim()) return;
    setBusy(true);
    setError("");
    try {
      await updateAccount({ name: name.trim() });
      window.dispatchEvent(new Event("zimshop:account"));
      onClose();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not save the name.");
    } finally {
      setBusy(false);
    }
  }

  async function leave() {
    try { await signOut(); } catch { /* the token is cleared either way */ }
    writeToken(null);
    onClose();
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
          <p className="ws-meta">{account.phone}</p>
          <label>Your name
            <input value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <button className="ws-button ghost small" type="button" disabled={busy} onClick={() => void saveName()}>Save name</button>

          <p className="label">Switch account type</p>
          <div className="type-pair">
            <button type="button" className={`type-card ${account.account_type === "business" ? "on" : ""}`}
              disabled={busy} onClick={() => void switchType("business")}>
              <Store size={18} /><b>Business</b><small>Sell products</small>
            </button>
            <button type="button" className={`type-card ${account.account_type === "creator" ? "on" : ""}`}
              disabled={busy} onClick={() => void switchType("creator")}>
              <Clapperboard size={18} /><b>Creator</b><small>Post reels</small>
            </button>
          </div>

          <a className="ws-button ghost" href="#/orders">My orders</a>
          <a className="ws-button ghost" href="#/shop">My shop</a>
          <a className="ws-button ghost" href="#/chat">Chat with AI</a>
          <button className="ws-button ghost danger" type="button" onClick={() => void leave()}>Log out</button>
          {error && <p className="ws-error">{error}</p>}
        </div>
      </div>
    </div>
  );
}
