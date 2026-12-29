import { Heart } from "lucide-react";
import { photoUrl } from "./api";
import { money } from "./api";
import type { Listing } from "./types";

export function money(value: number): string {
  return `$${Number(value || 0).toFixed(2)}`;
}

export function ListingCard({ listing }: { listing: Listing }) {
  const isSale = listing.listing_type === "sale";
  return (
    <a className="listing-card" href={`#/listing/${listing.id}`}>
      <div className="listing-photo">
        {listing.photos[0] ? (
          <img src={photoUrl(listing.photos[0])} alt={listing.title} loading="lazy" />
        ) : (
          <div className="photo-fallback">No photo yet</div>
        )}
        <span className="price-tag">{money(listing.price_per_day)}<small>{isSale ? " · for sale" : "/day"}</small></span>
        {isSale && <span className="badge-sale">For sale</span>}
      </div>
      <div className="listing-meta">
        <div className="listing-title">{listing.title}</div>
        <div className="listing-sub">
          {listing.size ? `Size ${listing.size} · ` : ""}
          {listing.city}{listing.suburb ? `, ${listing.suburb}` : ""}
        </div>
        <div className="listing-owner">{listing.owner.name}</div>
      </div>
    </a>
  );
}

export function Spinner() {
  return <div className="spinner" aria-label="Loading" />;
}

export function Empty({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      <p className="muted">{text}</p>
      {children}
    </div>
  );
}

export function Stars({ value }: { value: number }) {
  const full = Math.round(value);
  return <span className="stars">{"★".repeat(full)}{"☆".repeat(5 - full)}</span>;
}
