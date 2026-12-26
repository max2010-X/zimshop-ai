export type Profile = { kind: string; city: string; suburb: string; whatsapp: string; bio: string; interests: string[] };

export type Account = {
  key: string;
  name: string;
  phone: string;
  account_type: string;
  avatar_url: string | null;
  bio: string;
  profile?: Profile;
};

export type Owner = {
  key: string;
  name: string;
  avatar_url: string | null;
  account_type: string;
  kind_label: string;
  city: string;
  suburb: string;
  whatsapp: string;
  bio: string;
  verified: boolean;
  rating: number;
  reviews: number;
};

export type Person = Owner & {
  interests: string[];
  shared_interests: string[];
  shared_categories: string[];
  reasons: string[];
  same_town: boolean;
  same_suburb: boolean;
  following: boolean;
  score: number;
};

export type ListingReview = { id: string; rating: number; comment: string; author_name: string; created_at: string };

export type Listing = {
  id: string;
  title: string;
  description: string;
  category: string;
  size: string;
  colour: string;
  brand: string;
  condition: string;
  price_per_day: number;
  deposit_amount: number;
  retail_value: number;
  city: string;
  suburb: string;
  delivery: string;
  photos: string[];
  is_active: boolean;
  featured: boolean;
  owner: Owner;
  is_owner: boolean;
  wishlisted: boolean;
  following: boolean;
  created_at: string;
  listing_reviews?: ListingReview[];
};

export type Payment = {
  id: string;
  kind: string;
  method: string;
  reference: string;
  amount: number;
  status: string;
  note: string;
  decided_at: string;
};

export type BookingReview = { id: string; rating: number; comment: string; author_name: string; author_key: string; created_at: string };

export type Booking = {
  id: string;
  listing_id: string;
  listing_title: string;
  listing_photo: string | null;
  renter_key: string;
  owner_key: string;
  role: "renter" | "owner" | "";
  other: Owner | null;
  start_date: string;
  end_date: string;
  days: number;
  daily_price: number;
  subtotal: number;
  deposit: number;
  total: number;
  delivery_method: string;
  delivery_label: string;
  delivery_address: string;
  note: string;
  status: string;
  status_note: string;
  created_at: string;
  updated_at: string;
  payments: Payment[];
  my_review: { rating: number; comment: string } | null;
  can_review: boolean;
  reviews?: BookingReview[];
  owner_payment_details?: { verified_rental: number; deposit_held: number; deposit_refunded: number };
};

export type Meta = {
  categories: string[];
  sizes: string[];
  colours: string[];
  cities: string[];
  conditions: string[];
  deliveries: { value: string; label: string }[];
  payment_methods: { value: string; label: string }[];
  min_days: number;
  max_photos: number;
  ecocash_number: string;
  cash_name: string;
  whatsapp_number?: string;
};

export type Conversation = {
  id: string;
  other: Owner;
  listing_id: string | null;
  listing_title: string;
  listing_photo: string | null;
  booking_id: string | null;
  last_message: string;
  last_at: string;
  unread: number;
  updated_at: string;
};

export type ChatMessage = { id: string; sender_key: string; body: string; image_url: string | null; created_at: string };
