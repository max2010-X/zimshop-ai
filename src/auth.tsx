import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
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

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (options: { client_id: string; callback: (response: { credential?: string }) => void }) => void;
          renderButton: (parent: HTMLElement, options: Record<string, unknown>) => void;
        };
      };
    };
  }
}

let googleScriptPromise: Promise<void> | null = null;

function loadGoogleScript(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!googleScriptPromise) {
    googleScriptPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>("script[data-google-gsi]");
      const onError = () => {
        googleScriptPromise = null;
        reject(new Error("Google sign-in could not load. Check your internet and try again."));
      };
      if (existing) {
        if (window.google?.accounts?.id) {
          resolve();
          return;
        }
        existing.addEventListener("load", () => resolve(), { once: true });
        existing.addEventListener("error", onError, { once: true });
        return;
      }
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      script.dataset.googleGsi = "1";
      script.addEventListener("load", () => resolve(), { once: true });
      script.addEventListener("error", onError, { once: true });
      document.head.appendChild(script);
    });
  }
  return googleScriptPromise;
}

type SheetMode = AuthMode | "appeal";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<Account | null>(null);
  const [loading, setLoading] = useState<boolean>(() => Boolean(getToken()));
  const [modal, setModal] = useState<SheetMode | null>(null);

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
  mode: SheetMode;
  onMode: (mode: SheetMode) => void;
  onClose: () => void;
  onDone: (token: string, account: Account) => void;
}) {
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [appealText, setAppealText] = useState("");
  const [appealNotice, setAppealNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [googleClientId, setGoogleClientId] = useState("");
  const [googleCredential, setGoogleCredential] = useState("");
  const [googlePhone, setGooglePhone] = useState("");
  const [googleNotice, setGoogleNotice] = useState("");
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let live = true;
    api<{ google_client_id: string }>("/api/auth/config")
      .then((data) => {
        if (live) setGoogleClientId((data.google_client_id || "").trim());
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  async function googleDone(credential: string) {
    setError("");
    setBusy(true);
    try {
      const data = await api<{ token: string; account: Account }>("/api/auth/google", {
        body: { credential, phone: googlePhone },
      });
      onDone(data.token, data.account);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Google sign-in failed. Please try again.";
      if (/phone number/i.test(message) && /add|finish/i.test(message)) {
        setGoogleCredential(credential);
        setGoogleNotice(message);
      } else {
        setError(message);
      }
    } finally {
      setBusy(false);
    }
  }
  const googleDoneRef = useRef(googleDone);
  googleDoneRef.current = googleDone;

  useEffect(() => {
    if (!googleClientId || googleCredential || mode === "appeal") return;
    let cancelled = false;
    void loadGoogleScript()
      .then(() => {
        if (cancelled || !googleBtnRef.current) return;
        const g = window.google?.accounts?.id;
        if (!g) return;
        g.initialize({
          client_id: googleClientId,
          callback: (response) => {
            if (response?.credential) {
              setError("");
              setGoogleCredential("");
              void googleDoneRef.current(response.credential);
            }
          },
        });
        googleBtnRef.current.innerHTML = "";
        g.renderButton(googleBtnRef.current, {
          theme: "outline",
          size: "large",
          shape: "pill",
          width: Math.min(400, Math.max(200, (window.innerWidth || 400) - 92)),
          text: "continue_with",
          logo_alignment: "left",
        });
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Google sign-in could not load.");
      });
    return () => {
      cancelled = true;
    };
  }, [googleClientId, googleCredential, mode]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (mode === "appeal") {
        const data = await api<{ message: string }>("/api/appeals", { body: { phone, password, message: appealText } });
        setAppealNotice(data.message);
        return;
      }
      if (mode === "register") {
        const data = await api<{ token: string; account: Account }>("/api/auth/register", {
          body: { email: email.trim(), phone, password },
        });
        onDone(data.token, data.account);
      } else {
        const data = await api<{ token: string; account: Account }>("/api/auth/login", {
          body: { phone: identifier.trim(), password },
        });
        onDone(data.token, data.account);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not sign you in.";
      setError(message);
      if (mode === "login" && /banned|suspended/i.test(message)) {
        setAppealText("");
      }
    } finally {
      setBusy(false);
    }
  }

  function switchMode(next: SheetMode) {
    setError("");
    setAppealNotice("");
    onMode(next);
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className={mode === "register" ? "sheet auth-sheet" : "sheet auth-sheet"} onClick={(event) => event.stopPropagation()}>
        <button className="icon-btn sheet-close" onClick={onClose} aria-label="Close"><X size={18} /></button>
        <div className="brand-mark">ZimShop <em>AI</em></div>
        <h2 className="display">{mode === "register" ? "Create your account" : mode === "appeal" ? "Send an appeal" : "Welcome back"}</h2>
        <p className="muted small">
          {mode === "register"
            ? "Use your email address and phone number. You can also join with Google and your phone number."
            : mode === "appeal"
              ? "Tell staff why your account should be reopened. Use the phone number and password of the account."
              : "Sign in with your email address or phone number. Or continue with Google and your phone number."}
        </p>
        {mode !== "appeal" && (
          <div className="tabs small-tabs">
            <button type="button" className={mode === "login" ? "tab active" : "tab"} onClick={() => switchMode("login")}>Sign in</button>
            <button type="button" className={mode === "register" ? "tab active" : "tab"} onClick={() => switchMode("register")}>Create account</button>
          </div>
        )}
        <form onSubmit={submit} className="stack">
          {mode === "register" && (
            <>
              <label className="field">
                <span className="label">Email address</span>
                <input className="input" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required maxLength={200} placeholder="you@gmail.com" autoComplete="email" />
              </label>
              <div className="two">
                <label className="field">
                  <span className="label">Phone number</span>
                  <input className="input" value={phone} onChange={(event) => setPhone(event.target.value)} required minLength={9} maxLength={20} inputMode="tel" placeholder="0771 234 567" autoComplete="tel" />
                </label>
                <label className="field">
                  <span className="label">Password</span>
                  <input className="input" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={6} maxLength={128} placeholder="At least 6 characters" autoComplete="new-password" />
                </label>
              </div>
              <p className="tiny muted">One account to rent and to lend. Add your name, photo and town later in Profile.</p>
            </>
          )}
          {mode === "login" && (
            <>
              <label className="field">
                <span className="label">Email address or phone number</span>
                <input className="input" value={identifier} onChange={(event) => setIdentifier(event.target.value)} required minLength={3} maxLength={200} placeholder="you@gmail.com or 0771 234 567" autoComplete="username" />
              </label>
              <label className="field">
                <span className="label">Password</span>
                <input className="input" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required maxLength={128} placeholder="Your password" autoComplete="current-password" />
              </label>
            </>
          )}
          {mode === "appeal" && (
            <>
              <label className="field">
                <span className="label">Phone number</span>
                <input className="input" value={phone} onChange={(event) => setPhone(event.target.value)} required minLength={9} maxLength={20} inputMode="tel" placeholder="0771 234 567" />
              </label>
              <label className="field">
                <span className="label">Password</span>
                <input className="input" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required maxLength={128} placeholder="Your password" />
              </label>
              <label className="field">
                <span className="label">Your appeal</span>
                <textarea className="textarea" rows={4} value={appealText} onChange={(event) => setAppealText(event.target.value)} required minLength={10} maxLength={1500} placeholder="Explain what happened and why your account should be reopened." />
              </label>
            </>
          )}
          {appealNotice && <p className="success-text">{appealNotice}</p>}
          {error && <p className="error">{error}</p>}
          {mode === "login" && error && /banned|suspended/i.test(error) && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setError(""); setAppealNotice(""); onMode("appeal"); }}>Send an appeal</button>
          )}
          <button className="btn btn-dark full" disabled={busy}>
            {busy ? "Please wait..." : mode === "register" ? "Create my account" : mode === "appeal" ? "Send appeal" : "Sign in"}
          </button>
          {mode === "appeal" && (
            <button type="button" className="btn btn-ghost full" onClick={() => switchMode("login")}>Back to sign in</button>
          )}
        </form>

        {mode !== "appeal" && (
          <>
            <div className="auth-divider"><span>or</span></div>
            {googleCredential ? (
              <div className="stack">
                <div className="notice">
                  <b>Google is connected</b>
                  <p className="small">{googleNotice || "Add your phone number to finish creating your account."}</p>
                </div>
                <label className="field">
                  <span className="label">Phone number</span>
                  <input className="input" value={googlePhone} onChange={(event) => setGooglePhone(event.target.value)} inputMode="tel" maxLength={20} placeholder="0771 234 567" autoComplete="tel" />
                </label>
                <button type="button" className="btn btn-dark full" disabled={busy} onClick={() => void googleDone(googleCredential)}>
                  {busy ? "Please wait..." : "Finish with Google"}
                </button>
                <button type="button" className="btn btn-ghost full" onClick={() => { setGoogleCredential(""); setGooglePhone(""); setGoogleNotice(""); setError(""); }}>
                  Use another Google account
                </button>
              </div>
            ) : googleClientId ? (
              <div className="google-slot" ref={googleBtnRef} />
            ) : (
              <p className="tiny muted">Google sign-in is not switched on yet. Add GOOGLE_CLIENT_ID on the server to turn it on.</p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
