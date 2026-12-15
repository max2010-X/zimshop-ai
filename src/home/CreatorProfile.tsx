import { useEffect, useState } from "react";
import { BadgeCheck, Clapperboard, Heart, Loader2, Play, Settings, Share2, UserPlus } from "lucide-react";
import { BottomNav } from "./BottomNav";
import { apiBase, loadReels } from "../workspace/api";
import "./profile.css";

type Reel = {
  id: string;
  url: string;
  title: string;
  mine: boolean;
  likes: number;
  comments: number;
  views: number;
};

type CreatorAccount = { name: string; phone: string; account_type: "business" | "creator" };

const FOLLOWING_KEY = "zimshop.following.v1";

function readFollowing(): string[] {
  try {
    const raw = localStorage.getItem(FOLLOWING_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

/** A TikTok-style creator profile: avatar, counts, your videos. Settings are simple. */
export function CreatorProfile({ account, onOpenSettings }: { account: CreatorAccount; onOpenSettings: () => void }) {
  const [reels, setReels] = useState<Reel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"videos" | "about">("videos");

  useEffect(() => {
    let live = true;
    void loadReels()
      .then((body) => live && setReels(body.reels))
      .catch((problem: Error) => live && setError(problem.message))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, []);

  const mine = reels.filter((reel) => reel.mine);
  const likes = mine.reduce((sum, reel) => sum + reel.likes, 0);
  const following = readFollowing().length;
  const followers = 0;

  const initials = account.name.trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase() || "Z";

  return (
    <div className="store">
      <header className="store-top creator-top">
        <div className="store-bar">
          <p className="pro-title">Profile</p>
          <span className="grow" />
          <button className="icon-button" type="button" aria-label="Settings" onClick={onOpenSettings}><Settings size={20} /></button>
        </div>
      </header>

      <main className="pro-page creator">
        <div className="creator-head">
          <div className="creator-avatar" aria-hidden="true">{initials}</div>
          <h1 className="creator-name">{account.name}<BadgeCheck size={17} className="tick" /></h1>
          <p className="creator-handle">@{account.name.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 20) || "creator"}</p>
          <div className="creator-counts">
            <button className="creator-count" type="button"><b>{following}</b><span>Following</span></button>
            <button className="creator-count" type="button"><b>{followers}</b><span>Followers</span></button>
            <button className="creator-count" type="button"><b>{likes >= 1000 ? `${(likes / 1000).toFixed(1)}K` : likes}</b><span>Likes</span></button>
          </div>
          <div className="creator-actions">
            <a className="creator-post" href="#/reels"><Clapperboard size={16} /> Post a video</a>
            <button className="creator-follow" type="button" aria-label="Share profile"><Share2 size={16} /></button>
          </div>
        </div>

        {tab === "videos" ? (
          <>
            <div className="creator-tabs" role="tablist">
              <button type="button" role="tab" aria-selected="true" className="creator-tab active"><Clapperboard size={15} /> Videos</button>
              <button type="button" role="tab" aria-selected="false" className="creator-tab" onClick={() => setTab("about")}>About</button>
            </div>
            {loading ? (
              <p className="ws-loading"><Loader2 className="spin" size={16} /> Loading your videos…</p>
            ) : error ? (
              <p className="home-error">{error}</p>
            ) : mine.length === 0 ? (
              <div className="creator-empty">
                <Clapperboard size={26} />
                <p>Your videos will show here. Post your first reel.</p>
                <p><UserPlus size={14} /> Follow creators in Reels, then see them here.</p>
                <a className="ws-button" href="#/reels">Open Reels</a>
              </div>
            ) : (
              <ul className="creator-grid">
                {mine.map((reel) => (
                  <li key={reel.id}>
                    <a className="creator-thumb" href="#/reels">
                      <video src={`${apiBase}${reel.url}`} muted playsInline preload="metadata" />
                      <span className="creator-views"><Play size={11} fill="currentColor" /> {reel.views}</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <>
            <div className="creator-tabs" role="tablist">
              <button type="button" role="tab" aria-selected="false" className="creator-tab" onClick={() => setTab("videos")}><Clapperboard size={15} /> Videos</button>
              <button type="button" role="tab" aria-selected="true" className="creator-tab active">About</button>
            </div>
            <div className="creator-about">
              <p><b>Name</b><span>{account.name}</span></p>
              <p><b>Phone</b><span>{account.phone}</span></p>
              <p><b>Account</b><span>Creator account</span></p>
              <p><b>Likes on your videos</b><span><Heart size={13} /> {likes}</span></p>
            </div>
          </>
        )}
      </main>

      <BottomNav active="profile" />
    </div>0889D
  );
}
