export type Shop = {
  shop_name: string;
  town: string;
  phone: string;
  logo_url: string | null;
  rating: number;
  sales: number;
  ecocash: string;
  delivery: string;
  hours: string;
  trust?: Trust;
  verified?: boolean;
};

export type WsProduct = {
  id: string;
  name: string;
  category: string;
  price: number;
  compare_price: number | null;
  cost: number | null;
  stock: number;
  town: string;
  delivery: string;
  delivery_fee: number;
  description: string;
  photos: string[];
  status: "live" | "draft";
  views: number;
  orders: number;
  boosted: boolean;
  share_url: string;
  created_at: string | null;
};

export type OrderStatus =
  | "enquiry_sent"
  | "awaiting_merchant"
  | "confirmed"
  | "preparing"
  | "ready"
  | "completed"
  | "cancelled";

export type OrderEvent = {
  status: OrderStatus;
  actor: "buyer" | "seller";
  note: string;
  at: string | null;
};

export type WsOrder = {
  id: string;
  product_id: string | null;
  product_name: string;
  product_image: string | null;
  price: number;
  quantity: number;
  variant: string;
  total: number;
  payment: string;
  status: OrderStatus;
  product_link: string;
  enquiry_message: string;
  whatsapp_link: string;
  buyer_name: string;
  buyer_phone: string;
  buyer_town: string;
  shop_name: string;
  seller_phone: string;
  rating: number | null;
  created_at: string | null;
  history: OrderEvent[];
};

export type AccountType = "business" | "creator";
export type Account = {
  key: string;
  name: string;
  phone: string;
  role: "seller" | "buyer";
  account_type: AccountType;
  avatar_url?: string | null;
  bio?: string;
  invites_sent?: number;
  invites_needed?: number;
  invites_done?: boolean;
};
export type StoreProduct = {
  id: string;
  name: string;
  price: number;
  compare_price: number | null;
  photo: string | null;
  town: string;
  category: string;
  stock: number;
  shop_name: string;
  shop_id?: string;
  shop_avatar?: string | null;
  verified: boolean;
  boosted: boolean;
  link: string;
};
export type BusinessProduct = {
  id: string;
  name: string;
  price: number;
  compare_price: number | null;
  photo: string | null;
  town: string;
  category: string;
  stock: number;
  description: string;
  link: string;
  place_url: string;
};
export type BusinessPageData = {
  id: string;
  shop_name: string;
  owner_name: string;
  avatar_url: string | null;
  verified: boolean;
  town: string;
  phone: string;
  delivery: string;
  hours: string;
  rating: number;
  sales: number;
  chat_url: string;
  products: BusinessProduct[];
};
export type Trust = {
  score: number;
  label: string;
  stars: number;
  reviews: number;
  completed: number;
  cancelled: number;
};
export type SavedItem = {
  id: string;
  product_id: string;
  name: string;
  price: number;
  photo: string | null;
  town: string;
  shop_name: string;
  status: string;
  product_link: string;
  alert_price: number | null;
  price_dropped: boolean;
  saved_at: string | null;
};
export type Review = { rating: number; comment: string; buyer: string; at: string | null; product: string };

export type FeedProduct = {
  id: string;
  name: string;
  price: number;
  photo: string | null;
  town: string;
  link: string;
  business_id?: string;
  business_url?: string;
};
export type FeedComment = { id: string; author: string; avatar_url?: string | null; body: string; at: string | null; mine: boolean };
export type FeedPost = {
  id: string;
  author: string;
  avatar_url?: string | null;
  audio_url?: string | null;
  audio_title?: string;
  shop_name: string;
  town: string;
  verified: boolean;
  mine: boolean;
  kind: "text" | "photo" | "video";
  body: string;
  media_url: string | null;
  link_url: string | null;
  product: FeedProduct | null;
  likes: number;
  liked: boolean;
  comments: FeedComment[];
  comment_count: number;
  at: string | null;
};
export type FeedMe = { name: string; shop_name: string; town: string; verified: boolean; avatar_url?: string | null };
export type SnapMatch = {
  id: string;
  name: string;
  price: number;
  photo: string | null;
  town: string;
  category: string;
  stock: number;
  shop_name: string;
  verified: boolean;
  look: number;
  link: string;
};
export type TrendRow = { name: string; products: number; views: number; orders: number };
export type TrendDay = { date: string; label: string; enquiries: number; confirmed: number; value: number };
export type Trends = {
  categories: TrendRow[];
  towns: TrendRow[];
  days: TrendDay[];
  top_products: { id: string; name: string; price: number; views: number; orders: number; town: string; link: string }[];
  live_products: number;
  enquiries: number;
};
export type VerificationCheck = { name: string; ok: boolean };
export type Verification = {
  status: "none" | "pending" | "verified" | "rejected";
  note: string;
  requested_at: string | null;
  decided_at: string | null;
  checks: VerificationCheck[];
  ready: boolean;
  moderator: boolean;
};

export type Caption = { kind: string; text: string };
export type Ad = { text: string; headline: string; hashtags: string; budget_note: string; share_url: string };
