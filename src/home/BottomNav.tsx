import { Clapperboard, Home, ShoppingBag, Sparkles, UserRound } from "lucide-react";
import "./nav.css";

export type NavKey = "home" | "reels" | "shop" | "profile";

const LEFT: { key: NavKey; label: string; href: string; Icon: typeof Home }[] = [
  { key: "home", href: "#/", label: "Home", Icon: Home },
  { key: "reels", href: "#/reels", label: "Reels", Icon: Clapperboard },
];

const RIGHT: { key: NavKey; label: string; href: string; Icon: typeof Home }[] = [
  { key: "shop", href: "#/shop", label: "Store", Icon: ShoppingBag },
  { key: "profile", href: "#/profile", label: "Profile", Icon: UserRound },
];

/** Home, Reels, AI in the middle, Store and Profile. The AI button opens the chat. */
export function BottomNav({ active }: { active: NavKey }) {
  const link = ({ key, href, label, Icon }: (typeof LEFT)[number]) => (
    <a key={key} className={`nav-item ${active === key ? "active" : ""}`} href={href}
      aria-current={active === key ? "page" : undefined}>
      <Icon size={21} strokeWidth={active === key ? 2.4 : 1.9} />
      <span>{label}</span>
    </a>
  );

  return (
    <nav className="bottom-nav" aria-label="Main">
      {LEFT.map(link)}
      <a className="nav-item nav-ai" href="#/chat" aria-label="Ask ZimShop AI">
        <span className="nav-ai-dot"><Sparkles size={22} strokeWidth={2.2} /></span>
        <span className="nav-ai-label">AI</span>
      </a>
      {RIGHT.map(link)}
    </nav>
  );
}
