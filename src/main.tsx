import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles.css";
import "./products.css";
import "./pills.css";

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Application root is missing.");

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode><App /></React.StrictMode>,
);
