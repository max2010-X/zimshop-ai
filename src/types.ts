export type Profile = { kind: string; city: string; suburb: string; whatsapp: string; bio: string; interests: string[] };

export type VerificationInfo = { status: string; note: string; id_type?: string; id_last4?: string };
export type StandingInfo = { status: string; reason: string; until?: string };
export type Account = {
  key: string;
  name: string;
  phone: string;
  account_type: string;
  avatar_url: string | null;
  bio: string;
  profile?: Profile;
  email?: string;
  residential_address?: string;
  verification?: VerificationInfo;
  standing?: StandingInfo;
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
  listing_type?: string;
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
  booking_status?: string;
  booking_dates?: string;
  last_message: string;
  last_at: string;
  unread: number;
  updated_at: string;
};

export type ChatMessage = {
  id: string; sender_key: string; body: string; image_url: string | null; created_at: string;
  read_at?: string | null; mine?: boolean; pending?: boolean; failed?: boolean;
};


export type AvailabilityDay = { date: string; available: boolean; status: string };
export type Availability = {
  listing_id?: string; today: string; next_available: string; days: AvailabilityDay[];
  bookings: { start_date: string; end_date: string; status: string }[]; queue_waiting: number;
};

export type QueueEntry = {
  id: string; listing_id: string; listing_title: string; listing_photo: string | null;
  start_date: string; end_date: string; days: number; status: string; status_label: string;
  position: number | null; notified_at: string; created_at: string;
  renter?: { key: string; name: string; avatar_url: string | null };
};

export type RentalActions = {
  approve: boolean; decline: boolean; cancel: boolean; handover: boolean; return: boolean;
  confirm_return: boolean; extend: boolean; dispute: boolean;
};

export type Rental = {
  id: string; ref: string; listing_id: string; listing_title: string; listing_photo: string | null;
  renter_key: string; owner_key: string; role: "renter" | "owner" | ""; other: Owner | null;
  owner_whatsapp: string; start_date: string; end_date: string; days: number;
  daily_price: number; subtotal: number; deposit: number; total: number;
  delivery_method: string; delivery_label: string; delivery_address: string; note: string;
  status: string; status_note: string; created_at: string; updated_at: string;
  actions: RentalActions; can_review: boolean; conversation_id?: string | null;
};

export type NotificationItem = {
  id: string; kind: string; title: string; body: string; link: string; read: boolean; created_at: string;
};

export type ReportItem = {
  id: string; category: string; details: string; status: string; decision: string; admin_note: string; created_at: string;
};

export type DashboardData = {
  me: { key: string; name: string };
  standing: StandingInfo;
  verification: VerificationInfo;
  my_rentals: Rental[];
  listed_items: { id: string; title: string; category: string; price_per_day: number; deposit_amount: number; city: string; suburb: string; photos: string[]; is_active: boolean; featured: boolean; created_at: string }[];
  people_borrowing: Rental[];
  borrowing_from: Rental[];
  pending_requests: { incoming: Rental[]; outgoing: Rental[] };
  approved: Rental[];
  active: Rental[];
  completed: Rental[];
  cancelled: Rental[];
  rental_history: Rental[];
  upcoming_returns: Rental[];
  queue: QueueEntry[];
  notifications: NotificationItem[];
  unread_notifications: number;
  unread_messages: number;
  conversations: number;
  reports: ReportItem[];
  counts: {
    pending_incoming: number; pending_outgoing: number; approved: number; active: number;
    completed: number; cancelled: number; listed: number; queue: number;
    unread_notifications: number; unread_messages: number;
  };
};

export type UnreadCounts = { unread_messages: number; unread_chats: number; unread_notifications: number; total: number };
