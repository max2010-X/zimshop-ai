import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Clapperboard, Loader2, LogOut, Store, Trash2, UserRound } from "lucide-react";
import {
  absolute, getAccount, readToken, signIn, signOut, signUp,
  updateAccount, writeToken, type Account, type AccountType,
} from "./api";
import { deleteAccount } from "./apiAuth";
import "./account.css";
import { InviteSteps, ProfilePic } from "./AccountExtra";
export { InviteSteps, ProfilePic };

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
        {account?.avatar_url
          ? <img className="account-avatar" src={absolute(account.avatar_url)} alt="" />
          : <UserRound size={14} />}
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
                  <ProfilePic account={account} />
                  <p className="ws-meta">{account.name} · {account.phone}</p>
                  {!account.invites_done && <InviteSteps /> }
                  <p className="ws-ok">
                    {account.account_type === "business"
                      ? "Business account. You list products in My Shop."
                      : "Creator account. You post reels and videos."}
                  </p>
                  <TypeSwitch account={account} />
                  <button className="ws-button ghost" type="button" onClick={() => void leave()}>
                    <LogOut size={15} /> Log out
                  </button>
                  <DeleteAccount />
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

/** Switch a signed-in account between a business account and a creator account. */
function TypeSwitch({ account }: { account: Account }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function choose(kind: AccountType) {
    if (busy || kind === account.account_type) return;
    setBusy(true);
    setError("");
    try {
      await updateAccount({ account_type: kind });
      window.dispatchEvent(new Event("zimshop:account"));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not switch the account type.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="type-switch">
      <p className="label">Account type</p>
      <div className="type-pair">
        <button type="button" className={`type-card ${account.account_type === "business" ? "on" : ""}`}
          disabled={busy} onClick={() => void choose("business")}>
          <Store size={18} />
          <b>Business</b>
          <small>Sell products</small>
        </button>
        <button type="button" className={`type-card ${account.account_type === "creator" ? "on" : ""}`}
          disabled={busy} onClick={() => void choose("creator")}>
          <Clapperboard size={18} />
          <b>Creator</b>
          <small>Post reels</small>
        </button>
      </div>
      {busy && <p className="ws-loading"><Loader2 className="spin" size={14} /> Switching…</p>}
      {error && <p className="ws-error">{error}</p>}
    </div>
  );
}


/** Delete the signed-in account. Asks for the password first. */
function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    if (busy || !password) return;
    setBusy(true);
    setError("");
    try {
      await deleteAccount(password);
      writeToken(null);
      setOpen(false);
      window.dispatchEvent(new Event("zimshop:account"));
      window.location.reload();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not delete the account.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button className="ws-button ghost danger" type="button" onClick={() => setOpen(true)}>
        <Trash2 size={15} /> Delete account
      </button>
    );
  }
  return (
    <div className="ws-stack account-form" style={{ borderTop: "1px solid var(--line-soft)", paddingTop: 10 }}>
      <p className="ws-error">This deletes the account, shop, products and orders. It cannot be undone.</p>
      <label>Password
        <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Your password" />
      </label>
      <div className="ws-actions wrap">
        <button className="ws-button ghost" type="button" onClick={() => { setOpen(false); setPassword(""); setError(""); }} disabled={busy}>
          Cancel
        </button>
        <button className="ws-button ghost danger" type="button" disabled={busy || !password} onClick={() => void remove()}>
          {busy ? <Loader2 className="spin" size={14} /> : <Trash2 size={14} />} Delete forever
        </button>
      </div>
      {error && <p className="ws-error">{error}</p>}
    </div>
  );
}


function AuthForm({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [accountType, setAccountType] = useState<AccountType>("business");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [needInvite, setNeedInvite] = useState(false);

  if (needInvite) {
    return (
      <div className="ws-stack">
        <p className="ws-ok">Account created. One last step.</p>
        <InviteSteps />
        <button className="ws-button" type="button" onClick={() => { onDone(); window.location.reload(); }}>
          Continue to ZimShop
        </button>
      </div>
    );
  }

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = mode === "login"
        ? await signIn(phone.trim(), password)
        : await signUp(phone.trim(), password, name.trim(), accountType);
      writeToken(result.token);
      window.dispatchEvent(new Event("zimshop:account"));
      if (!result.account.invites_done) {
        setNeedInvite(true);
        return;
      }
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
          <p className="label">Account type</p>
          <div className="type-pair">
            <button type="button" className={`type-card ${accountType === "business" ? "on" : ""}`}
              onClick={() => setAccountType("business")}>
              <Store size={18} />
              <b>Business</b>
              <small>List products in My Shop</small>
            </button>
            <button type="button" className={`type-card ${accountType === "creator" ? "on" : ""}`}
              onClick={() => setAccountType("creator")}>
              <Clapperboard size={18} />
              <b>Creator</b>
              <small>Post reels and videos</small>
            </button>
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
          You can switch the account type later in settings.
        </p>
      )}
      {error && <p className="ws-error">{error}</p>}
    </form>
  );
}

