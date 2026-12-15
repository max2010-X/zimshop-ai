/** Demo shops and products for the store. They carry a Demo mark and no real phone. */
export type DemoProduct = {
  id: string;
  name: string;
  price: number;
  was: number | null;
  shop: string;
  town: string;
  category: string;
  stock: number;
  rating: number;
  sold: number;
  emoji: string;
  /** A free stock photo from the internet (Pexels or Unsplash). */
  photo: string;
  ask: string;
};

export const DEMO_CATEGORIES = ["For you", "Phones", "Fashion", "Home", "Beauty", "Sports", "Auto"];

const PHOTO = {
  earbuds: "https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=900&q=75",
  sneakers: "https://images.pexels.com/photos/6748242/pexels-photo-6748242.jpeg?auto=compress&cs=tinysrgb&w=900",
  denim: "https://images.unsplash.com/photo-1551537482-f2075a1d41f2?auto=format&fit=crop&w=900&q=75",
  powerbank: "https://images.pexels.com/photos/34338614/pexels-photo-34338614.jpeg?auto=compress&cs=tinysrgb&w=900",
  stove: "https://images.pexels.com/photos/6447387/pexels-photo-6447387.jpeg?auto=compress&cs=tinysrgb&w=900",
  butter: "https://images.unsplash.com/photo-1608248543803-ba4f8c70ae0b?auto=format&fit=crop&w=900&q=75",
  boots: "https://images.unsplash.com/photo-1511886929837-354d827aae26?auto=format&fit=crop&w=900&q=75",
  carholder: "https://images.pexels.com/photos/11334986/pexels-photo-11334986.jpeg?auto=compress&cs=tinysrgb&w=900",
};

export const DEMO_PRODUCTS: DemoProduct[] = [
  {
    id: "d1", name: "Wireless Earbuds Pro", price: 25, was: 35, shop: "TechZone", town: "Harare",
    category: "Phones", stock: 40, rating: 4.8, sold: 320, emoji: "🎧", photo: PHOTO.earbuds,
    ask: "wireless earbuds under $30 in Harare",
  },
  {
    id: "d2", name: "Air Max Sneakers", price: 45, was: 60, shop: "Sneaker Plug", town: "Mutare",
    category: "Fashion", stock: 18, rating: 4.7, sold: 156, emoji: "👟", photo: PHOTO.sneakers,
    ask: "sneakers size 42 in Mutare",
  },
  {
    id: "d3", name: "Denim Jacket", price: 18, was: null, shop: "Fashion Hub", town: "Bulawayo",
    category: "Fashion", stock: 26, rating: 4.6, sold: 98, emoji: "🧥", photo: PHOTO.denim,
    ask: "denim jacket in Bulawayo",
  },
  {
    id: "d4", name: "Solar Power Bank", price: 32, was: 40, shop: "TechZone", town: "Harare",
    category: "Phones", stock: 12, rating: 4.9, sold: 210, emoji: "🔋", photo: PHOTO.powerbank,
    ask: "solar power bank for load shedding",
  },
  {
    id: "d5", name: "Two Plate Stove", price: 55, was: null, shop: "Home & Living", town: "Harare",
    category: "Home", stock: 8, rating: 4.5, sold: 64, emoji: "🍳", photo: PHOTO.stove,
    ask: "two plate stove in Harare",
  },
  {
    id: "d6", name: "Shea Body Butter", price: 9, was: 12, shop: "Glow Beauty", town: "Gweru",
    category: "Beauty", stock: 50, rating: 4.8, sold: 412, emoji: "🧴", photo: PHOTO.butter,
    ask: "shea body butter in Gweru",
  },
  {
    id: "d7", name: "Football Boots", price: 38, was: 48, shop: "Sport Zone", town: "Bulawayo",
    category: "Sports", stock: 15, rating: 4.6, sold: 87, emoji: "⚽", photo: PHOTO.boots,
    ask: "football boots size 9",
  },
  {
    id: "d8", name: "Car Phone Holder", price: 6, was: null, shop: "Auto Parts ZW", town: "Harare",
    category: "Auto", stock: 60, rating: 4.4, sold: 233, emoji: "🚗", photo: PHOTO.carholder,
    ask: "car phone holder in Harare",
  },
];

/** Every demo store photo, so the browser can start loading them when the site opens. */
export const DEMO_PRODUCT_PHOTOS: string[] = [...new Set(DEMO_PRODUCTS.map((item) => item.photo))];
