export type Listing = {
  id: string;
  title: string;
  description: string;
  category: string;
  size: string;
  colour: string;
  brand: string;
  condition: string;
  listing_type: "rent" | "sale";
  price_per_day: number;
  deposit_amount: number;
  retail_value: number;
  city: string;
  suburb: string;
  delivery: "collection" | "postal" | "both";
  photos: string[];
  is_active: boolean;
  featured: boolean;
  owner: Owner;
  wishlisted: boolean;
  following: boolean;
  is_owner: boolean;
  listing_reviews?: ListingReview[];
};

export type Owner = {
  key: string;
  name: string;
  kind: string;
  kind_label: string;
  city: string;
  avatar_url: string;
  verified: boolean;
  rating: number;
  reviews: number;
  whatsapp?: string;
};

export type Meta = {
  categories: string[];
  sizes: string[];
  colours: string[];
  conditions: string[];
  cities: string[];
  deliveries: { value: string; label: string }[];
  max_photos: number;
  whatsapp_number: string;
};

export type Availability = {
  days: { date: string; available: boolean; reserved_by?: string }[];
  next_available: string;
  queue_waiting: number;
};

export type QueueEntry = {
  id: string;
  position: number;
  renter: { name: string; key?: string };
  start_date: string;
  end_date: string;
  status: string;
  status_label: string;
};

export type Rental = {
  id: string;
  ref: string;
  status: string;
  start_date: string;
  end_date: string;
  delivery_method: string;
  delivery_address: string;
  note: string;
  listing: Listing;
  renter: { name: string; key: string };
  owner: Owner;
  total: number;
  deposit: number;
  days: number;
};

export type UnreadCounts = {
  unread_messages: number;
  unread_chats: number;
  unread_notifications: number;
  total: number;
};

export type ListingReview = { id: string; rating: number; comment: string; author_name: string };
