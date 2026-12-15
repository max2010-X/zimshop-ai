import { useEffect, useRef, useState } from "react";
import { BadgeCheck, Heart, MessageCircle, Share2, Sparkles, Volume2, VolumeX, X } from "lucide-react";
import { absolute } from "../workspace/api";
import { askQuestion } from "./ask";

export type ReelArt = { emoji: string; from: string; to: string };
export function ReelCard({ reelId, active, poster, video, audioUrl, audioTitle, avatarUrl, art, shop, town, verified, at, caption, price, productName, productLink, businessUrl,
  likes, liked, demo, onLike, onDelete, ask }: {
  reelId: string;
  active: boolean;
  poster: string | null;
  video: string | null;
  audioUrl?: string | null;
  audioTitle?: string;
  businessUrl?: string | null;
  avatarUrl?: string | null;
  art?: ReelArt;
  shop: string;
  town: string;
  verified: boolean;
  at: string;
  caption: string;
  price: string | null;
  productName: string | null;
  productLink: string | null;
  likes: number;
  liked: boolean;
  demo: boolean;
  onLike: () => void;
  onDelete?: () => void;
  ask: string;
}) {
  const [muted, setMuted] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const musicOnly = Boolean(audioUrl);
  const hasSound = Boolean(video || audioUrl);

  // Only the reel on screen plays. When it leaves the screen it pauses.
  useEffect(() => {
    const videoEl = videoRef.current;
    const audioEl = audioRef.current;
    if (videoEl) {
      videoEl.muted = musicOnly || muted;
      if (active) {
        void videoEl.play().catch(() => { if (!musicOnly && !muted) setMuted(true); });
      } else {
        videoEl.pause();
      }
    }
    if (audioEl) {
      audioEl.muted = muted;
      if (active) {
        void audioEl.play().catch(() => { if (!muted) setMuted(true); });
      } else {
        audioEl.pause();
      }
    }
  }, [active, muted, musicOnly, video, audioUrl]);

  useEffect(() => () => {
    videoRef.current?.pause();
    audioRef.current?.pause();
  }, []);

  function toggleSound() {
    const next = !muted;
    const videoEl = videoRef.current;
    const audioEl = audioRef.current;
    // Change the sound straight inside the tap, so phone browsers allow it.
    if (videoEl) {
      videoEl.muted = musicOnly || next;
      if (!next && active) void videoEl.play().catch(() => undefined);
    }
    if (audioEl) {
      audioEl.muted = next;
      if (!next && active) void audioEl.play().catch(() => undefined);
    }
    setMuted(next);
  }

  const isExternal = /^https?:\/\//.test(productLink || "");

  async function share() {
    const text = `${shop} on ZimShop AI: ${caption}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "ZimShop AI", text, url: `${window.location.origin}/#/reels` });
        return;
      } catch { /* the user closed the share sheet */ }
    }
    try {
      await navigator.clipboard.writeText(text);
    } catch { /* clipboard can be blocked */ }
  }

  return (
    <section className={`reel ${demo ? "demo" : ""}`} data-reel-id={reelId} aria-label={`${shop} reel`}>
      {video ? (
        <video ref={videoRef} className="reel-media" src={absolute(video)} poster={poster ? absolute(poster) : undefined}
          loop muted={musicOnly || muted} playsInline preload="auto" />
      ) : art ? (
        <div className="reel-media reel-art"
          style={{ backgroundImage: `linear-gradient(160deg, ${art.from}, ${art.to})` }}>
          <span className="demo-art-emoji" aria-hidden="true">{art.emoji}</span>
          <span className="demo-art-note">Demo reel</span>
        </div>
      ) : poster ? (
        <>
          <img className="reel-fill" src={absolute(poster)} alt="" aria-hidden="true" />
          <img className="reel-media reel-contain zoom" src={absolute(poster)} alt="" />
        </>
      ) : (
        <div className="reel-media empty"><Sparkles size={30} /></div>
      )}
      {audioUrl && (
        <audio ref={audioRef} className="reel-audio" src={absolute(audioUrl)} loop playsInline preload="auto" />
      )}
      <div className="reel-shade" />

      <div className="reel-side">
        <button type="button" className={liked ? "on" : ""} onClick={onLike} aria-label="Like this reel">
          <Heart size={25} fill={liked ? "currentColor" : "none"} />
          <span>{likes}</span>
        </button>
        <a href="#/chat" aria-label="Ask about this reel"
          onClick={(event) => { event.preventDefault(); askQuestion(ask); }}>
          <MessageCircle size={25} />
          <span>Ask</span>
        </a>
        <button type="button" onClick={() => void share()} aria-label="Share this reel">
          <Share2 size={24} />
          <span>Share</span>
        </button>
        {hasSound && (
          <button type="button" onClick={toggleSound}
            aria-label={muted ? "Turn the sound on" : "Turn the sound off"}>
            {muted ? <VolumeX size={23} /> : <Volume2 size={23} />}
            <span>{muted ? "Sound" : "Mute"}</span>
          </button>
        )}
      </div>

      {onDelete && (
        <button className="reel-delete" type="button" onClick={onDelete} aria-label="Delete your reel">
          <X size={16} />
        </button>
      )}

      <div className="reel-info">
        <div className="reel-shop">
          <span className="post-avatar small">{avatarUrl ? <img src={absolute(avatarUrl)} alt="" /> : shop.slice(0, 1).toUpperCase()}</span>
          <div>
            <strong>{shop}{verified && <BadgeCheck className="tick" size={14} />}</strong>
            <p>{[town, at].filter(Boolean).join(" · ")}{demo ? " · Demo" : ""}</p>
          </div>
          <a className="post-follow" href={businessUrl || "#/store"}>Visit</a>
        </div>

        <p className="reel-caption">{caption}</p>
        {musicOnly && <span className="reel-music">♪ {audioTitle || "Sound"}</span>}

        {price ? (
          <div className="reel-buy">
            <span className="reel-price">
              <span aria-hidden="true">🛍️</span>
              <b>{price}</b>
              {productName && <small>{productName}</small>}
            </span>
            {productLink ? (
              <a className="reel-cta whatsapp" href={productLink}
                {...(isExternal ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
                View product · Place order
              </a>
            ) : (
              <a className="reel-cta" href="#/chat"
                onClick={(event) => { event.preventDefault(); askQuestion(ask); }}>Ask ZimShop AI</a>
            )}
          </div>
        ) : (
          <a className="reel-cta" href="#/chat"
            onClick={(event) => { event.preventDefault(); askQuestion(ask); }}>
            <Sparkles size={15} /> Ask ZimShop AI to find this
          </a>
        )}
      </div>
    </section>
  );
}
