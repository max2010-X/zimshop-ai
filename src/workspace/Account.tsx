import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { BellRing, Check, Loader2, LogOut, Package, ShieldCheck, UserRound } from "lucide-react";
import {
  absolute, getAccount, loadSaved, money, readToken, saveProduct, signIn, signOut, signUp, unsaveProduct,
  writeToken, type Account, type SavedItem,
} from "./api";
import "./account.css";

/** The signed-in account, or null. Refreshes when someone logs in or out. */
export function useAccount() {
  const [account, setAccount] = useState<Account | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let live = true;
    const load = () => {
      if (!readToken()) {
        setAccount(null);
        setReady(true);
        return;
      }
      void getAccount()
        .then((body) => live && setAccount(body.account))
        .catch(() => live && setAccount(null))
        .finally(() => live && setReady(true));
    };
    load();
    const onChange = () => load();
    window.addEventListener("zimshop:account", onChange);
    return () => { live = false; window.removeEventListener("zimshop:account", onChange); };
  }, []);

  return { account, ready };
}

/** Sign-in button in the workspace header. Opens a small card, no new page. */
export function AccountButton() {
  const { account, ready } = useAccount();
  const [open, setOpen] = useState(false);

  async function leave() {
    try {
      await signOut();
    } catch { /* the token is cleared either way */ }
    writeToken(null);
    setOpen(false);
  }

  return (
    <>
      <button className="ws-button ghost small" type="button" onClick={() => setOpen(true)}>
        <UserRound size={14} />
        {!ready ? "Account" : account ? account.name.split(" ")[0] || "Account" : "Sign in"}
      </button>
      {open && createPortal(
        <div className="sheet-scrim" role="dialog" aria-modal="true" aria-label="Account"
          onClick={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
          <div className="sheet auth-sheet">
            <header className="sheet-head">
              <h2>{account ? "Your account" : "Sign in to ZimShop"}</h2>
              <button className="icon-button" type="button" aria-label="Close" onClick={() => setOpen(false)}>✕</button>
            </header>
            <div className="sheet-body">
              {account ? (
                <section className="ws-stack">
                  <p className="ws-meta">{account.name} · {account.phone}</p>
                  <p className="ws-meta">{account.role === "seller" ? "Seller account. Your shop follows this phone." : "Buyer account. Saved products follow this phone."}</p>
                  <button className="ws-button ghost" type="button" onClick={() => void leave()}>
                    <LogOut size={15} /> Log out
                  </button>
                </section>
              ) : (
                <AuthForm onDone={() => setOpen(false)} />
              )}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

function AuthForm({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<"seller" | "buyer">("seller");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = mode === "login"
        ? await signIn(phone.trim(), password)
        : await signUp(phone.trim(), password, name.trim(), role);
      writeToken(result.token);
      onDone();
      window.location.reload();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="ws-stack" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <div className="role-toggle">
        <button type="button" className={mode === "login" ? "active" : ""} onClick={() => setMode("login")}>Log in</button>
        <button type="button" className={mode === "register" ? "active" : ""} onClick={() => setMode("register")}>Create account</button>
      </div>
      <label>Phone number
        <input value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="0771 234 567" inputMode="tel" />
      </label>
      <label>Password
        <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 6 letters or numbers" />
      </label>
      {mode === "register" && (
        <>
          <label>Your name
            <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Tarisai Moyo" />
          </label>
          <div className="field-row">
            <label>I am a
              <select value={role} onChange={(event) => setRole(event.target.value as "seller" | "buyer")}>
                <option value="seller">Seller</option>
                <option value="buyer">Buyer</option>
              </select>
            </label>
          </div>
        </>
      )}
      <button className="ws-button" type="submit" disabled={busy || !phone.trim() || password.length < 6}>
        {busy ? <Loader2 className="spin" size={16} /> : <Check size={16} />}
        {mode === "login" ? "Log in" : "Create account"}
      </button>
      {mode === "register" && (
        <p className="ws-muted">
          The shop, products and orders you made in this browser move to your account.
        </p>
      )}
      {error && <p className="ws-error">{error}</p>}
    </form>
  );
}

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
