import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { AuthProvider } from "./auth";
import "./styles.css";
import "./extras.css";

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

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </React.StrictMode>,
);
