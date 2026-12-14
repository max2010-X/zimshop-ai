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
  from: string;
  to: string;
  ask: string;
};

export const DEMO_CATEGORIES = ["For you", "Phones", "Fashion", "Home", "Beauty", "Sports", "Auto"];

export const DEMO_PRODUCTS: DemoProduct[] = [
  {
    id: "d1", name: "Wireless Earbuds Pro", price: 25, was: 35, shop: "TechZone", town: "Harare",
    category: "Phones", stock: 40, rating: 4.8, sold: 320, emoji: "🎧",
    from: "#1b3b2f", to: "#0c1410", ask: "wireless earbuds under $30 in Harare",
  },
  {
    id: "d2", name: "Air Max Sneakers", price: 45, was: 60, shop: "Sneaker Plug", town: "Mutare",
    category: "Fashion", stock: 18, rating: 4.7, sold: 156, emoji: "👟",
    from: "#5b3fa8", to: "#241341", ask: "sneakers size 42 in Mutare",
  },
  {
    id: "d3", name: "Denim Jacket", price: 18, was: null, shop: "Fashion Hub", town: "Bulawayo",
    category: "Fashion", stock: 26, rating: 4.6, sold: 98, emoji: "🧥",
    from: "#1f3a56", to: "#0b1620", ask: "denim jacket in Bulawayo",
  },
  {
    id: "d4", name: "Solar Power Bank", price: 32, was: 40, shop: "TechZone", town: "Harare",
    category: "Phones", stock: 12, rating: 4.9, sold: 210, emoji: "🔋",
    from: "#3d4a18", to: "#141806", ask: "solar power bank for load shedding",
  },
  {
    id: "d5", name: "Two Plate Stove", price: 55, was: null, shop: "Home & Living", town: "Harare",
    category: "Home", stock: 8, rating: 4.5, sold: 64, emoji: "🍳",
    from: "#5a3320", to: "#1a0f08", ask: "two plate stove in Harare",
  },
  {
    id: "d6", name: "Shea Body Butter", price: 9, was: 12, shop: "Glow Beauty", town: "Gweru",
    category: "Beauty", stock: 50, rating: 4.8, sold: 412, emoji: "🧴",
    from: "#4a1f3a", to: "#180a13", ask: "shea body butter in Gweru",
  },
  {
    id: "d7", name: "Football Boots", price: 38, was: 48, shop: "Sport Zone", town: "Bulawayo",
    category: "Sports", stock: 15, rating: 4.6, sold: 87, emoji: "⚽",
    from: "#1c4a3a", to: "#08170f", ask: "football boots size 9",
  },
  {
    id: "d8", name: "Car Phone Holder", price: 6, was: null, shop: "Auto Parts ZW", town: "Harare",
    category: "Auto", stock: 60, rating: 4.4, sold: 233, emoji: "🚗",
    from: "#2b2b3d", to: "#0c0c14", ask: "car phone holder in Harare",
  },
];
