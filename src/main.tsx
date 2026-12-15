import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { Home } from "./home/Home";
import { Profile } from "./home/Profile";
import { Reels } from "./home/Reels";
import { BusinessPage } from "./store/BusinessPage";
import { Store } from "./store/Store";
import { WatchLearn } from "./home/WatchLearn";
import { DEMO_PHOTOS } from "./home/demo";
import { DEMO_PRODUCT_PHOTOS } from "./store/demoProducts";
import "./styles.css";
import "./products.css";
import "./pills.css";

const readView = (): string => window.location.hash.replace(/^#\/?/, "").replace(/\/$/, "");
const asked = (): boolean => new URLSearchParams(window.location.search).has("ask");

function BusinessRoute({ raw }: { raw: string }) {
  const [path, query] = raw.split("?");
  const id = decodeURIComponent(path.replace(/^business\/?/, "").split("/")[0] || "");
  const productId = new URLSearchParams(query || "").get("product") || undefined;
  return <BusinessPage id={id} productId={productId} />;
}

/**
 * The home page is the first screen. Reels, Store, Profile and a public
 * business page are hash routes, and every other route opens the chat.
 */
function Router() {
  const [view, setView] = useState<string>(readView);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [view]);

  useEffect(() => {
    const onHash = () => setView(readView());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  if (asked() || view === "chat") return <App />;
  if (view === "reels") return <Reels />;
  if (view === "store") return <Store />;
  if (view === "profile") return <Profile />;
  if (view.startsWith("business/")) return <BusinessRoute raw={view} />;
  if (view === "") return <Home />;
  return <App />;
}

// Start loading every demo photo from the internet as soon as the site opens.
for (const url of [...new Set([...DEMO_PHOTOS, ...DEMO_PRODUCT_PHOTOS])]) {
  const image = new Image();
  image.decoding = "async";
  image.src = url;
}

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Application root is missing.");

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <Router />
    <WatchLearn />
  </React.StrictMode>,
);
