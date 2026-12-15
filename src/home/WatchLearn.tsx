import { useEffect, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { Download, PlayCircle, UserRound, X } from "lucide-react";
import { apiBase } from "../api";
import { readToken } from "../workspace/api";
import "./watch.css";

// The tutorial video and its poster are made from the real site screens and
// stored as durable uploads on the ZimShop AI server.
const VIDEO_PATH = "/uploads/videos/504b4149bb83b9686734e59f8db07c72.mp4";
const POSTER_PATH = "/uploads/avatars/55dfc983fc40a14d79bbe7dd82ab1991.jpg";
const VIDEO_URL = `${apiBase}${VIDEO_PATH}`;
const POSTER_URL = `${apiBase}${POSTER_PATH}`;
const DOWNLOAD_NAME = "zimshop-tutorial.mp4";

/**
 * A pop-up card for visitors who are not signed in. It shows the short
 * "Watch and learn" tutorial video made from the real site screens, and lets
 * the visitor download the video.
 */
export function WatchLearn() {
  const [signedIn, setSignedIn] = useState(() => Boolean(readToken()));
  const [open, setOpen] = useState(() => !readToken());
  const [downloading, setDownloading] = useState(false);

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

  async function downloadVideo(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    if (downloading) return;
    setDownloading(true);
    try {
      const response = await fetch(VIDEO_URL);
      if (!response.ok) throw new Error("Could not get the video.");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = DOWNLOAD_NAME;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch {
      window.open(VIDEO_URL, "_blank", "noopener");
    } finally {
      setDownloading(false);
    }
  }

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
          <video controls playsInline preload="metadata" poster={POSTER_URL} aria-label="ZimShop AI tutorial video">
            <source src={VIDEO_URL} type="video/mp4" />
            Your browser cannot play this video. Use the download button below.
          </video>
        </div>

        <div className="watch-actions">
          <a className="watch-download" href={VIDEO_URL} download={DOWNLOAD_NAME}
            onClick={(event) => void downloadVideo(event)}>
            <Download size={16} /> {downloading ? "Downloading…" : "Download video"}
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
