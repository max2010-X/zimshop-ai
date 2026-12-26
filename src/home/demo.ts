/**
 * Demo content for the home page and the Reels screen.
 *
 * Nothing here is a real shop, a real price or a real order. Every card shows a
 * Demo mark. The photos are free stock photos loaded from the internet
 * (Pexels and Unsplash), not photos from a real Zimbabwean shop.
 */

export type DemoComment = { author: string; body: string };

/** `url` is a stock photo on Pexels or Unsplash. `emoji` is only a fallback. */
export type DemoArt = { url: string; emoji: string };

export const PHOTO = {
  sneakers: "https://images.pexels.com/photos/6748242/pexels-photo-6748242.jpeg?auto=compress&cs=tinysrgb&w=900",
  denim: "https://images.unsplash.com/photo-1551537482-f2075a1d41f2?auto=format&fit=crop&w=900&q=75",
  phone: "https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=900&q=75",
  headphones: "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=900&q=75",
  watch: "https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=900&q=75",
  avatar1: "https://images.pexels.com/photos/614810/pexels-photo-614810.jpeg?auto=compress&cs=tinysrgb&w=200",
  avatar2: "https://images.pexels.com/photos/774909/pexels-photo-774909.jpeg?auto=compress&cs=tinysrgb&w=200",
  avatar3: "https://images.pexels.com/photos/415829/pexels-photo-415829.jpeg?auto=compress&cs=tinysrgb&w=200",
};

export type DemoPost = {
  id: string;
  shop: string;
  town: string;
  at: string;
  verified: boolean;
  /** A free stock profile photo (Pexels). */
  avatar: string;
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
    avatar: PHOTO.avatar1,
    art: { url: PHOTO.sneakers, emoji: "👟" },
    price: "$45",
    caption: "Step up your style with these purple and white sneakers. Comfort. Quality. Great price.",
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
    avatar: PHOTO.avatar2,
    art: { url: PHOTO.denim, emoji: "🧥" },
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
    avatar: PHOTO.avatar3,
    art: { url: PHOTO.phone, emoji: "📱" },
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
  avatar: string;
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
    avatar: PHOTO.avatar2,
    art: { url: PHOTO.denim, emoji: "🧥" },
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
    avatar: PHOTO.avatar1,
    art: { url: PHOTO.sneakers, emoji: "👟" },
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
    avatar: PHOTO.avatar3,
    art: { url: PHOTO.phone, emoji: "📱" },
    caption: "Unboxing the phone buyers ask for most. Charger and case included.",
    price: "$120",
    likes: 302,
    ask: "Find a phone with a charger and a case under $150",
  },
];

export type Story = {
  id: "trending" | "fashion" | "tech" | "deals";
  label: string;
  /** A real product photo shown on the category circle. */
  image: string;
};

export const STORIES: Story[] = [
  { id: "trending", label: "Trending", image: PHOTO.sneakers },
  { id: "fashion", label: "Fashion", image: PHOTO.denim },
  { id: "tech", label: "Tech", image: PHOTO.phone },
  { id: "deals", label: "Deals", image: PHOTO.headphones },
];

/** Every demo photo, so the browser can start loading them when the site opens. */
export const DEMO_PHOTOS: string[] = [
  ...new Set([
    ...DEMO_POSTS.flatMap((post) => [post.art.url, post.avatar]),
    ...DEMO_REELS.flatMap((reel) => [reel.art.url, reel.avatar]),
    ...STORIES.map((story) => story.image),
    PHOTO.watch,
  ]),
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
