import { useEffect, useState } from "react";
import { BellRing, Check, Loader2, Package, ShieldCheck } from "lucide-react";
import {
  absolute, loadSaved, money, saveProduct, unsaveProduct, type SavedItem,
} from "./api";
import "./account.css";

/** Saved products and price alerts, used by buyers in My Orders. */
export function SavedPanel() {
  const [items, setItems] = useState<SavedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [alertFor, setAlertFor] = useState<string>("");
  const [alertPrice, setAlertPrice] = useState("");

  useEffect(() => {
    let live = true;
    void loadSaved()
      .then((body) => live && setItems(body.saved))
      .catch((problem: Error) => live && setError(problem.message))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, []);

  async function setAlert(item: SavedItem) {
    const price = Number(alertPrice);
    if (!Number.isFinite(price) || price <= 0) {
      setError("Type the price you want to pay.");
      return;
    }
    try {
      const next = await saveProduct(item.product_id, price);
      setItems((current) => current.map((row) => (row.product_id === item.product_id ? next : row)));
      setAlertFor("");
      setAlertPrice("");
      setNotice(`We will show it here when ${item.name} drops to ${money(price)} or less.`);
      window.setTimeout(() => setNotice(""), 2600);
      setError("");
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not save the alert.");
    }
  }

  async function remove(item: SavedItem) {
    try {
      await unsaveProduct(item.product_id);
      setItems((current) => current.filter((row) => row.product_id !== item.product_id));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not remove it.");
    }
  }

  if (loading) return <p className="ws-loading"><Loader2 className="spin" size={18} /> Loading saved products…</p>;

  return (
    <div className="ws-stack">
      {error && <p className="ws-error">{error}</p>}
      {notice && <p className="ws-ok">{notice}</p>}
      {items.length === 0 ? (
        <div className="ws-empty">
          <BellRing size={26} />
          <h3>Nothing saved yet</h3>
          <p>Tap Save on a product to keep it here and to watch the price.</p>
          <a className="ws-button" href="#/">Search products</a>
        </div>
      ) : (
        <div className="product-list">
          {items.map((item) => (
            <article key={item.id} className="ws-product">
              <div className="ws-product-photo">
                {item.photo ? <img src={absolute(item.photo)} alt="" loading="lazy" /> : <span aria-hidden="true">🛍️</span>}
              </div>
              <div className="ws-product-info">
                <div className="ws-product-top">
                  <h3>{item.name}</h3>
                  {item.price_dropped && <span className="boost-pill"><BellRing size={11} /> Price dropped</span>}
                </div>
                <p className="ws-price">{money(item.price)}</p>
                <p className="ws-meta">{[item.shop_name, item.town].filter(Boolean).join(" · ")}</p>
                <p className="ws-mini">
                  <ShieldCheck size={13} />
                  {item.alert_price ? `Alert at ${money(item.alert_price)}` : "No price alert yet"}
                </p>
                <div className="ws-actions wrap">
                  {alertFor === item.product_id ? (
                    <>
                      <input className="search" value={alertPrice} inputMode="decimal" placeholder="Price you want"
                        onChange={(event) => setAlertPrice(event.target.value)} />
                      <button className="ws-button small" type="button" onClick={() => void setAlert(item)}>
                        <Check size={13} /> Save alert
                      </button>
                    </>
                  ) : (
                    <button className="ws-button ghost small" type="button"
                      onClick={() => { setAlertFor(item.product_id); setAlertPrice(String(item.alert_price ?? "")); }}>
                      <BellRing size={13} /> Price alert
                    </button>
                  )}
                  {item.product_link && (
                    <a className="ws-button ghost small" href={item.product_link}>
                      <Package size={13} /> View product
                    </a>
                  )}
                  <button className="ws-button ghost small danger" type="button" onClick={() => void remove(item)}>
                    Remove
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
