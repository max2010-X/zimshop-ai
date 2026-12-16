import { Home, ShoppingBag, Sparkles, UserRound } from "lucide-react";
import "./nav.css";

export type NavKey = "home" | "reels" | "store" | "shop" | "profile";

/** Instagram-style reels icon. */
function ReelsIcon({ size = 21, strokeWidth = 1.9 }: { size?: number; strokeWidth?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <path d="M8 3 11 8" />
      <path d="M14 3 17 8" />
      <path d="M3 8h18" />
      <path d="m10 12 4 2.5-4 2.5z" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Home, Reels, AI, Store, Profile. Every item is the same size. */
const ITEMS: { key: NavKey; label: string; href: string; Icon: typeof Home | typeof ReelsIcon }[] = [
  { key: "home", href: "#/", label: "Home", Icon: Home },
  { key: "reels", href: "#/reels", label: "Reels", Icon: ReelsIcon },
  { key: "store", href: "#/chat", label: "AI", Icon: Sparkles },
  { key: "store", href: "#/store", label: "Store", Icon: ShoppingBag },
  { key: "profile", href: "#/profile", label: "Profile", Icon: UserRound },
];

export function BottomNav({ active }: { active: NavKey }) {
  return (
    <nav className="bottom-nav" aria-label="Main">
      {ITEMS.map(({ key, href, label, Icon }) => (
        <a key={label} className={`nav-item ${active === key ? "active" : ""}`} href={href}
          aria-current={active === key ? "page" : undefined}
          aria-label={label === "AI" ? "Ask ZimShop AI" : label}>
          <Icon size={21} strokeWidth={active === key ? 2.3 : 1.9} />
          <span>{label}</span>
        </a>
      ))}
    </nav>
  );
}
