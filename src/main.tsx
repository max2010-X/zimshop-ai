import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { Home } from "./home/Home";
import { Profile } from "./home/Profile";
import { Reels } from "./home/Reels";
import { Store } from "./store/Store";
import "./styles.css";
import "./products.css";
import "./pills.css";

const readView = (): string => window.location.hash.replace(/^#\/?/, "").replace(/\/$/, "");
const asked = (): boolean => new URLSearchParams(window.location.search).has("ask");

/**
 * The home page is the first screen. Reels and Profile are hash routes, and
 * every other route opens the chat and its workspace screens.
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
  if (view === "") return <Home />;
  return <App />;
}

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Application root is missing.");

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode><Router /></React.StrictMode>,
);
