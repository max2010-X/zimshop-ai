import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { AuthProvider } from "./auth";
import "./styles.css";
import "./extras.css";
import "./inbox-live.css";
import "./shein.css";
import "./listing-mobile.css";

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Application root is missing.");

const splash = document.getElementById("splash");
const hideSplash = () => {
  if (splash) {
    splash.classList.add("hide");
    window.setTimeout(() => splash.remove(), 400);
  }
};
// Show the logo briefly, then let the site in.
window.setTimeout(hideSplash, 1200);

// If an old tab is open from before a new deploy, load the fresh build once.
function checkNewBuild() {
  if (!import.meta.env.PROD) return;
  const loaded = Array.from(document.querySelectorAll<HTMLScriptElement>('script[src*="/assets/index-"]'))
    .map((el) => el.getAttribute("src") || "")
    .find((src) => src.includes("/assets/index-"));
  if (!loaded) return;
  const current = loaded.replace(/^.*\/assets\//, "");
  const flagKey = "zimshop.build.reloaded";
  fetch(`/index.html?ts=${Date.now()}`, { cache: "no-store" })
    .then((res) => (res.ok ? res.text() : ""))
    .then((html) => {
      const match = html.match(/\/assets\/index-[A-Za-z0-9_-]+\.js/);
      if (!match) return;
      const fresh = match[0].replace(/^.*\/assets\//, "");
      if (fresh === current) return;
      try {
        if (sessionStorage.getItem(flagKey) === fresh) return;
        sessionStorage.setItem(flagKey, fresh);
      } catch {
        return;
      }
      window.location.replace(`${window.location.pathname}?v=${Date.now()}${window.location.hash}`);
    })
    .catch(() => undefined);
}
window.setTimeout(checkNewBuild, 2500);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") checkNewBuild();
});

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </React.StrictMode>,
);
