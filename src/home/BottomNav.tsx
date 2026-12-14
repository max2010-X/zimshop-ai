import { Clapperboard, Home, ShoppingBag, Sparkles, UserRound } from "lucide-react";
import "./nav.css";

export type NavKey = "home" | "reels" | "store" | "shop" | "profile";

/** Home, Reels, AI, Store, Profile. Every item is the same size. */
const ITEMS: { key: NavKey; label: string; href: string; Icon: typeof Home }[] = [
  { key: "home", href: "#/", label: "Home", Icon: Home },
  { key: "reels", href: "#/reels", label: "Reels", Icon: Clapperboard },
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
