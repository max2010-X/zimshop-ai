import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { getProductFromLink } from "./lib/deepLink";
import { SellerShareEnhancer } from "./SellerShareEnhancer";
import "./styles.css";

function Root() {
  const link = getProductFromLink();
  if (link.productId) {
    const destination = new URL("/alba-express/", window.location.origin);
    destination.searchParams.set("p", link.productId);
    destination.searchParams.set("from", link.fromSource);
    if (link.sellerId) destination.searchParams.set("ref", link.sellerId);
    window.location.replace(destination.toString());
    return null;
  }
  return <><App /><SellerShareEnhancer /></>;
}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.getRegistrations().then((registrations) =>
      Promise.all(registrations
        .filter((registration) => registration.active?.scriptURL.endsWith("/service-worker.js"))
        .map((registration) => registration.unregister())),
    );
    if ("caches" in window) void caches.delete("zimshop-shell-v1");
  });
}

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Application root is missing.");
ReactDOM.createRoot(rootElement).render(
  <React.StrictMode><Root /></React.StrictMode>,
);
