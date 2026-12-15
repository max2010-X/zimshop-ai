import { useEffect, useRef, useState } from "react";
import { BadgeCheck, Heart, MessageCircle, Share2, Sparkles, Volume2, VolumeX, X } from "lucide-react";
import { absolute } from "../workspace/api";

export type ReelArt = { emoji: string; from: string; to: string };

export function ReelCard({ poster, video, audioUrl, audioTitle, avatarUrl, art, shop, town, verified, at, caption, price, productName, productLink, businessUrl,
  likes, liked, demo, onLike, onDelete, ask }: {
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

  useEffect(() => {
    const media = audioRef.current ?? videoRef.current;
    if (!media) return;
    media.muted = muted;
    void media.play().catch(() => {
      if (!muted) setMuted(true);
    });
  }, [muted, video, audioUrl]);

  function toggleSound() {
    setMuted((value) => !value);
  }

  const isExternal = /^https?:\/\//.test(productLink || "");
  const orderHref = productLink || `/?ask=${encodeURIComponent(ask)}`;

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
    <section className={`reel ${demo ? "demo" : ""}`} aria-label={`${shop} reel`}>
      {video ? (
        <video ref={videoRef} className="reel-media" src={absolute(video)} poster={poster ? absolute(poster) : undefined}
          autoPlay loop muted={musicOnly || muted} playsInline preload="auto" />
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
        <audio ref={audioRef} className="reel-audio" src={absolute(audioUrl)} autoPlay loop playsInline />
      )}
      <div className="reel-shade" />

      <div className="reel-side">
        <button type="button" className={liked ? "on" : ""} onClick={onLike} aria-label="Like this reel">
          <Heart size={25} fill={liked ? "currentColor" : "none"} />
          <span>{likes}</span>
        </button>
        <a href="#/chat" aria-label="Ask about this reel">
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
              <a className="reel-cta whatsapp" href={orderHref}
                {...(isExternal ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
                View product · Place order
              </a>
            ) : (
              <a className="reel-cta" href={`/?ask=${encodeURIComponent(ask)}`}>Ask ZimShop AI</a>
            )}
          </div>
        ) : (
          <a className="reel-cta" href={`/?ask=${encodeURIComponent(ask)}`}>
            <Sparkles size={15} /> Ask ZimShop AI to find this
          </a>
        )}
      </div>
    </section>
  );
}
