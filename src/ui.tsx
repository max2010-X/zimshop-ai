import { useRef, useState } from "react";
import { Heart } from "lucide-react";
import { api, peekCache, photoUrl, rememberListing } from "./api";
import { useAuth } from "./auth";
import type { Listing } from "./types";

export function money(value: number): string {
  const rounded = Math.round((Number(value) || 0) * 100) / 100;
  return rounded % 1 === 0 ? `$${rounded.toFixed(0)}` : `$${rounded.toFixed(2)}`;
}

export function Spinner() {
  return <div className="spinner" role="status" aria-label="Loading" />;
}

export function Empty({ title, text, children }: { title: string; text?: string; children?: React.ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-mark" aria-hidden="true">✦</div>
      <h3 className="display">{title}</h3>
      {text && <p className="muted">{text}</p>}
      {children}
    </div>
  );
}

export const STATUS_LABELS: Record<string, string> = {
  requested: "Request sent",
  approved: "Approved — pay now",
  declined: "Declined",
  paid: "Paid — ready for handover",
  dispatched: "On the way / collected",
  received: "With renter",
  return_pending: "Return pending",
  completed: "Completed",
  cancelled: "Cancelled",
  disputed: "In dispute",
};

export function StatusPill({ status }: { status: string }) {
  return <span className={`status status-${status}`}>{STATUS_LABELS[status] || status}</span>;
}

export function Stars({ value }: { value: number }) {
  const rounded = Math.round(value || 0);
  return (
    <span className="stars" aria-label={`${value} out of 5`}>
      {"★★★★★".slice(0, rounded)}
      <span className="stars-dim">{"★★★★★".slice(rounded)}</span>
    </span>
  );
}

export function ListingCard({ listing, onChanged }: { listing: Listing; onChanged?: (listing: Listing) => void }) {
  const { account, openAuth } = useAuth();
  const [wished, setWished] = useState(listing.wishlisted);
  const [busy, setBusy] = useState(false);
  const isSale = listing.listing_type === "sale";
  const hoverTimer = useRef<number | null>(null);

  // Warm the listing page before the tap lands, so the item opens with no wait.
  function prefetch() {
    rememberListing(listing);
    const path = `/api/listings/${listing.id}`;
    if (peekCache(path)) return;
    void api(path).catch(() => undefined);
  }
  function hoverStart() {
    rememberListing(listing);
    if (hoverTimer.current) return;
    hoverTimer.current = window.setTimeout(() => {
      hoverTimer.current = null;
      prefetch();
    }, 120);
  }
  function hoverEnd() {
    if (hoverTimer.current) {
      window.clearTimeout(hoverTimer.current);
      hoverTimer.current = null;
    }
  }

  async function toggleWish(event: React.MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (!account) {
      openAuth();
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      const data = await api<{ wishlisted: boolean }>(`/api/listings/${listing.id}/wishlist`, { method: "POST" });
      setWished(data.wishlisted);
      onChanged?.({ ...listing, wishlisted: data.wishlisted });
    } catch {
      /* ignore, the heart stays as it was */
    } finally {
      setBusy(false);
    }
  }

  return (
    <a className="listing-card sc-card" href={`#/listing/${listing.id}`} onPointerDown={prefetch} onMouseEnter={hoverStart} onMouseLeave={hoverEnd}>
      <div className="listing-photo">
        {listing.photos[0] ? (
          <img src={photoUrl(listing.photos[0])} alt={listing.title} loading="lazy" />
        ) : (
          <div className="photo-fallback">No photo yet</div>
        )}
        {listing.featured && <span className="badge-feature">Featured</span>}
        {isSale && <span className="badge-sale">For sale</span>}
        <button className={wished ? "heart on" : "heart"} onClick={toggleWish} aria-label="Save to wishlist" disabled={busy}>
          <Heart size={17} fill={wished ? "currentColor" : "none"} />
        </button>
      </div>
      <div className="listing-meta">
        {(listing.category || listing.size) && (
          <div className="sc-tags">
            {listing.size && <span className="sc-tag">Size {listing.size}</span>}
            {listing.category && <span className={isSale ? "sc-tag sale" : "sc-tag"}>{listing.category}</span>}
          </div>
        )}
        <div className="listing-title">{listing.title}</div>
        <div className="sc-price">{money(listing.price_per_day)}<small>{isSale ? " · for sale" : "/day"}</small></div>
        <div className="listing-sub">
          {listing.city}{listing.suburb ? `, ${listing.suburb}` : ""}
        </div>
        <div className="listing-owner">
          {listing.owner.name}
          {listing.owner.verified && <span className="verified"> ✓ Verified</span>}
        </div>
      </div>
    </a>
  );
}
