/**
 * Demo content for the home page and the Reels screen.
 *
 * Nothing here is a real shop, a real price or a real order. Every card shows a
 * Demo mark. The picture is drawn with CSS gradients, so the site needs no
 * image files for the demo.
 */

export type DemoComment = { author: string; body: string };

export type DemoArt = { emoji: string; from: string; to: string };

export type DemoPost = {
  id: string;
  shop: string;
  town: string;
  at: string;
  verified: boolean;
  art: DemoArt;
  price: string;
  caption: string;
  tags: string[];
  likes: number;
  comments: DemoComment[];
  category: "trending" | "fashion" | "tech" | "deals";
  ask: string;
};

export const DEMO_POSTS: DemoPost[] = [
  {
    id: "demo-1",
    shop: "ZimShop AI",
    town: "Harare",
    at: "2h ago",
    verified: true,
    art: { emoji: "👟", from: "#2a1d45", to: "#6c4bd8" },
    price: "$45",
    caption: "Step up your style with these sneakers. Comfort. Quality. Great price.",
    tags: ["#Fashion", "#Sneakers", "#ZimShopAI"],
    likes: 412,
    comments: [
      { author: "Tariro M.", body: "Do you have size 7?" },
      { author: "ZimShop AI", body: "Yes. Send the size on WhatsApp and the shop checks the stock." },
    ],
    category: "fashion",
    ask: "Find white and purple sneakers size 7 in Harare",
  },
  {
    id: "demo-2",
    shop: "Fashion Hub",
    town: "Bulawayo",
    at: "5h ago",
    verified: true,
    art: { emoji: "🧥", from: "#12253a", to: "#2f5d8a" },
    price: "$18",
    caption: "Denim jackets just landed. Strong cloth, real pockets, sizes for men and women.",
    tags: ["#Fashion", "#Bulawayo", "#Jackets"],
    likes: 138,
    comments: [
      { author: "Nomsa K.", body: "Is it heavy for winter?" },
      { author: "Fashion Hub", body: "It is warm. Come and feel it at the shop." },
    ],
    category: "fashion",
    ask: "Find a denim jacket in Bulawayo",
  },
  {
    id: "demo-3",
    shop: "Tech Zone",
    town: "Harare",
    at: "8h ago",
    verified: false,
    art: { emoji: "📱", from: "#101010", to: "#3d5417" },
    price: "$120",
    caption: "New phone, sealed box, charger inside. Test it before you pay.",
    tags: ["#Tech", "#Deals", "#Harare"],
    likes: 96,
    comments: [{ author: "Peter D.", body: "Does it take two SIM cards?" }],
    category: "tech",
    ask: "Find a smartphone under $150 in Harare",
  },
];

export type DemoReel = {
  id: string;
  shop: string;
  town: string;
  verified: boolean;
  art: DemoArt;
  caption: string;
  price: string;
  likes: number;
  ask: string;
};

export const DEMO_REELS: DemoReel[] = [
  {
    id: "demo-reel-1",
    shop: "Fashion Hub",
    town: "Bulawayo",
    verified: true,
    art: { emoji: "🧥", from: "#12253a", to: "#2f5d8a" },
    caption: "Denim jackets in stock today. Sizes for men and women, strong cloth.",
    price: "$18",
    likes: 640,
    ask: "Find a denim jacket in Bulawayo",
  },
  {
    id: "demo-reel-2",
    shop: "ZimShop AI",
    town: "Harare",
    verified: true,
    art: { emoji: "👟", from: "#2a1d45", to: "#6c4bd8" },
    caption: "Purple and white sneakers, fresh stock today. Sizes 6 to 11.",
    price: "$45",
    likes: 1284,
    ask: "Find purple and white sneakers in Harare",
  },
  {
    id: "demo-reel-3",
    shop: "Tech Zone",
    town: "Harare",
    verified: false,
    art: { emoji: "📱", from: "#101010", to: "#3d5417" },
    caption: "Unboxing the phone buyers ask for most. Charger and case included.",
    price: "$120",
    likes: 302,
    ask: "Find a phone with a charger and a case under $150",
  },
];

export type Story = {
  id: "trending" | "fashion" | "tech" | "deals";
  label: string;
};

export const STORIES: Story[] = [
  { id: "trending", label: "Trending" },
  { id: "fashion", label: "Fashion" },
  { id: "tech", label: "Tech" },
  { id: "deals", label: "Deals" },
];

/** "2h ago" for a date, or "" when the date is missing. */
export function whenAgo(value: string | null): string {
  if (!value) return "";
  const at = new Date(value).getTime();
  if (Number.isNaN(at)) return "";
  const minutes = Math.max(0, Math.round((Date.now() - at) / 60_000));
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
