import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { api, getToken, setToken } from "./api";
import type { Account } from "./types";

type AuthMode = "login" | "register";

type AuthValue = {
  account: Account | null;
  loading: boolean;
  openAuth: (mode?: AuthMode) => void;
  signIn: (token: string, account: Account) => void;
  signOut: () => void;
  refresh: () => Promise<void>;
};

const AuthContext = createContext<AuthValue | null>(null);

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}

const KINDS: { value: string; label: string; hint: string }[] = [
  { value: "individual", label: "Individual", hint: "Rent out my own clothes" },
  { value: "boutique", label: "Boutique", hint: "My shop's collection" },
  { value: "retailer", label: "Retailer", hint: "Shop stock for rent" },
];

export function AuthProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<Account | null>(null);
  const [loading, setLoading] = useState<boolean>(() => Boolean(getToken()));
  const [modal, setModal] = useState<AuthMode | null>(null);

  const refresh = useCallback(async () => {
    if (!getToken()) {
      setAccount(null);
      setLoading(false);
      return;
    }
    try {
      const data = await api<{ account: Account | null }>("/api/auth/me");
      if (data.account) {
        setAccount(data.account);
      } else {
        setToken("");
        setAccount(null);
      }
    } catch {
      /* keep the current state when offline */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const signIn = useCallback((token: string, next: Account) => {
    setToken(token);
    setAccount(next);
    setLoading(false);
    setModal(null);
  }, []);

  const signOut = useCallback(() => {
    void api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    setToken("");
    setAccount(null);
  }, []);

  const value = useMemo<AuthValue>(
    () => ({ account, loading, openAuth: (mode = "login") => setModal(mode), signIn, signOut, refresh }),
    [account, loading, signIn, signOut, refresh],
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
      {modal && <AuthSheet mode={modal} onMode={setModal} onClose={() => setModal(null)} onDone={signIn} />}
    </AuthContext.Provider>
  );
}

function AuthSheet({ mode, onMode, onClose, onDone }: {
  mode: AuthMode;
  onMode: (mode: AuthMode) => void;
  onClose: () => void;
  onDone: (token: string, account: Account) => void;
}) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [kind, setKind] = useState("individual");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (mode === "register") {
        const data = await api<{ token: string; account: Account }>("/api/auth/register", {
          body: { name: name.trim(), phone, password, account_type: kind },
        });
        onDone(data.token, data.account);
      } else {
        const data = await api<{ token: string; account: Account }>("/api/auth/login", { body: { phone, password } });
        onDone(data.token, data.account);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign you in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="sheet auth-sheet" onClick={(event) => event.stopPropagation()}>
        <button className="icon-btn sheet-close" onClick={onClose} aria-label="Close"><X size={18} /></button>
        <div className="brand-mark">ZimShop <em>AI</em></div>
        <h2 className="display">{mode === "register" ? "Join the wardrobe" : "Welcome back"}</h2>
        <p className="muted small">
          {mode === "register" ? "One free account to rent clothes and to lend your own." : "Sign in with your phone number."}
        </p>
        <div className="tabs small-tabs">
          <button type="button" className={mode === "login" ? "tab active" : "tab"} onClick={() => onMode("login")}>Sign in</button>
          <button type="button" className={mode === "register" ? "tab active" : "tab"} onClick={() => onMode("register")}>Create account</button>
        </div>
        <form onSubmit={submit} className="stack">
          {mode === "register" && (
            <label className="field">
              <span className="label">Your name or shop name</span>
              <input className="input" value={name} onChange={(event) => setName(event.target.value)} required minLength={2} maxLength={120} placeholder="e.g. Rudo Moyo or Tari Boutique" />
            </label>
          )}
          <label className="field">
            <span className="label">Phone number</span>
            <input className="input" value={phone} onChange={(event) => setPhone(event.target.value)} required minLength={9} maxLength={20} inputMode="tel" placeholder="0771 234 567" />
          </label>
          <label className="field">
            <span className="label">Password</span>
            <input className="input" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={mode === "register" ? 6 : 1} maxLength={128} placeholder={mode === "register" ? "At least 6 characters" : "Your password"} />
          </label>
          {mode === "register" && (
            <div className="field">
              <span className="label">You are joining as</span>
              <div className="kind-row">
                {KINDS.map((item) => (
                  <button type="button" key={item.value} className={kind === item.value ? "kind active" : "kind"} onClick={() => setKind(item.value)}>
                    <b>{item.label}</b>
                    <span>{item.hint}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {error && <p className="error">{error}</p>}
          <button className="btn btn-dark full" disabled={busy}>{busy ? "Please wait..." : mode === "register" ? "Create my account" : "Sign in"}</button>
        </form>
      </div>
    </div>
  );
}
