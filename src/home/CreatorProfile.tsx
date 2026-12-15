import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Clapperboard, Heart, Link2, Loader2, Pencil, Play, Settings, Sparkles, UserRound,
} from "lucide-react";
import { WorkspaceShell } from "../workspace/Shell";
import { AccountButton } from "../workspace/Account";
import { ProfileSettings } from "./Profile";
import { absolute, updateAccount, type Account } from "../workspace/api";
import { loadReels, type Reel } from "./reelsApi";
import { whenAgo } from "./demo";
import "./profile.css";

const FOLLOW_KEY = "zimshop.following.v1";

function followingCount(): number {
  try {
    return (JSON.parse(localStorage.getItem(FOLLOW_KEY) ?? "[]") as string[]).length;
  } catch {
    return 0;
  }
}

/** A creator account, built like a short video profile. */
export function CreatorProfile({ account }: { account: Account }) {
  const [reels, setReels] = useState<Reel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"videos" | "about">("videos");
  const [settings, setSettings] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(account.name);

  useEffect(() => {
    let live = true;
    void loadReels()
      .then((body) => live && setReels(body.reels.filter((reel) => reel.mine)))
      .catch((problem: Error) => live && setError(problem.message))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, []);

  const handle = "@" + (account.name || "zimshop").toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 20);
  const likes = reels.reduce((total, reel) => total + reel.likes, 0);

  async function saveName() {
    try {
      await updateAccount({ name: name.trim() });
      window.dispatchEvent(new Event("zimshop:account"));
      setEditing(false);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not save the name.");
    }
  }

  async function share() {
    const text = `${account.name} on ZimShop AI`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "ZimShop AI", text, url: `${window.location.origin}/#/profile` });
        return;
      } catch { /* the user closed the sheet */ }
    }
    try {
      await navigator.clipboard.writeText(`${text} ${window.location.origin}/#/profile`);
    } catch { /* clipboard can be blocked */ }
  }

  return (
    <WorkspaceShell navKey="profile" title="Profile" subtitle="Your videos and your account.">
      <div className="ws-body">
        {error && <p className="ws-error">{error}</p>}

        <section className="creator-head">
          <div className="creator-photo">
            {account.avatar_url ? <img src={absolute(account.avatar_url)} alt="" /> : <span>{account.name.slice(0, 1).toUpperCase() || "Z"}</span>}
            <span className="creator-ring" aria-hidden="true" />
          </div>
          <div className="creator-id">
            <h2>{account.name}</h2>
            <p>{handle} <span className="biz-chip creator">Creator</span></p>
          </div>
          <button className="icon-button" type="button" aria-label="Settings" onClick={() => setSettings(true)}>
            <Settings size={19} />
          </button>
        </section>

        <section className="creator-stats">
          <div><b>{followingCount()}</b><small>Following</small></div>
          <div><b>{likes}</b><small>Likes</small></div>
          <div><b>{reels.length}</b><small>Videos</small></div>
        </section>

        <div className="creator-actions">
          <button className="ws-button ghost small" type="button" onClick={() => setEditing(true)}>
            <Pencil size={14} /> Edit profile
          </button>
          <button className="ws-button ghost small" type="button" onClick={() => void share()}>
            <Link2 size={14} /> Share profile
          </button>
          <AccountButton />
        </div>

        <div className="creator-tabs">
          <button type="button" className={tab === "videos" ? "on" : ""} onClick={() => setTab("videos")}>
            <Clapperboard size={15} /> Videos
          </button>
          <button type="button" className={tab === "about" ? "on" : ""} onClick={() => setTab("about")}>
            <UserRound size={15} /> About
          </button>
        </div>

        {tab === "videos" ? (
          loading ? (
            <p className="ws-loading"><Loader2 className="spin" size={16} /> Loading your videos…</p>
          ) : reels.length === 0 ? (
            <div className="ws-empty">
              <Clapperboard size={24} />
              <h3>No videos yet</h3>
              <p>Post your first reel. Add a product to it and buyers can open WhatsApp from the reel.</p>
              <a className="ws-button" href="#/reels"><Sparkles size={15} /> Post a reel</a>
            </div>
          ) : (
            <div className="creator-grid">
              {reels.map((reel) => (
                <a key={reel.id} className="creator-cell" href="#/reels">
                  <div className="creator-media">
                    {reel.poster_url
                      ? <img src={absolute(reel.poster_url)} alt="" loading="lazy" />
                      : <span className="creator-cell-art"><Play size={20} /></span>}
                  </div>
                  <span className="creator-likes"><Heart size={12} /> {reel.likes}</span>
                  <span className="creator-when">{whenAgo(reel.at)}</span>
                </a>
              ))}
            </div>
          )
        ) : (
          <section className="ws-card">
            <header><h3>About this account</h3></header>
            <p className="ws-meta">{account.phone}</p>
            <p className="ws-muted">
              A creator account posts reels and videos. You can tag a business product in a reel, and a buyer
              opens WhatsApp from it. Switch to a business account in settings to list your own products.
            </p>
          </section>
        )}
      </div>

      {settings && createPortal(
        <ProfileSettings account={account}
          onClose={() => setSettings(false)} />,
        document.body,
      )}

      {editing && createPortal(
        <div className="sheet-scrim" role="dialog" aria-modal="true" aria-label="Edit profile"
          onClick={(event) => { if (event.target === event.currentTarget) setEditing(false); }}>
          <div className="sheet auth-sheet">
            <header className="sheet-head">
              <h2>Edit profile</h2>
              <button className="icon-button" type="button" aria-label="Close" onClick={() => setEditing(false)}>✕</button>
            </header>
            <div className="sheet-body ws">
              <label>Your name
                <input value={name} onChange={(event) => setName(event.target.value)} maxLength={40} />
              </label>
              <p className="ws-muted">Your handle is {handle}. It follows your name. Your name and photo show on every reel, post and product.</p>
              <label>Short bio
                <input value={account.bio || ""} readOnly placeholder="Add your bio in Settings" />
              </label>
              <button className="ws-button" type="button" disabled={!name.trim()} onClick={() => void saveName()}>
                Save
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </WorkspaceShell>
  );
}
