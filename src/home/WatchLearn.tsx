import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Download, PlayCircle, UserRound, X } from "lucide-react";
import { readToken } from "../workspace/api";
import "./watch.css";

const VIDEO_URL = "/tutorial.mp4";

/**
 * A pop-up card for visitors who are not signed in. It shows the short
 * "Watch and learn" tutorial video made from the real site screens, and lets
 * the visitor download the video.
 */
export function WatchLearn() {
  const [signedIn, setSignedIn] = useState(() => Boolean(readToken()));
  const [open, setOpen] = useState(() => !readToken());

  useEffect(() => {
    const onAccount = () => {
      const nowSignedIn = Boolean(readToken());
      setSignedIn(nowSignedIn);
      if (nowSignedIn) setOpen(false);
    };
    window.addEventListener("zimshop:account", onAccount);
    window.addEventListener("storage", onAccount);
    return () => {
      window.removeEventListener("zimshop:account", onAccount);
      window.removeEventListener("storage", onAccount);
    };
  }, []);

  if (!open || signedIn) return null;

  return createPortal(
    <div className="watch-scrim" role="dialog" aria-modal="true" aria-label="Watch and learn"
      onClick={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
      <div className="watch-card">
        <button className="watch-close" type="button" aria-label="Close the video card"
          onClick={() => setOpen(false)}>
          <X size={18} />
        </button>

        <p className="watch-eye"><PlayCircle size={15} /> Watch and learn</p>
        <h2>See how ZimShop AI works</h2>
        <p className="watch-lead">
          One short video shows the home feed, Reels, the AI chat and the Store.
          Learn how to find a product and order it on WhatsApp.
        </p>

        <div className="watch-video">
          <video controls playsInline preload="metadata" poster="/tutorial-poster.jpg" aria-label="ZimShop AI tutorial video">
            <source src={VIDEO_URL} type="video/mp4" />
            Your browser cannot play this video. Use the download button below.
          </video>
        </div>

        <div className="watch-actions">
          <a className="watch-download" href={VIDEO_URL} download="zimshop-tutorial.mp4">
            <Download size={16} /> Download video
          </a>
          <a className="watch-signin" href="#/profile" onClick={() => setOpen(false)}>
            <UserRound size={16} /> Sign in or create account
          </a>
        </div>

        <button className="watch-later" type="button" onClick={() => setOpen(false)}>
          Continue without signing in
        </button>
      </div>
    </div>,
    document.body,
  );
}
