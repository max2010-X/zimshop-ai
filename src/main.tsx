import React, { useEffect, useRef, useState } from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import ProductLinkPage from "./ProductLinkPage";
import { SellerShareEnhancer } from "./SellerShareEnhancer";
import "./styles.css";

function Root() {
  const match = window.location.pathname.match(/^\/product\/([^/]+)\/?$/);
  if (match) return <ProductLinkPage productId={decodeURIComponent(match[1])} />;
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

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode><Root /></React.StrictMode>,
);
