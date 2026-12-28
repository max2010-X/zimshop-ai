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

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path fill="#FFC107" d="M43.611,20.083H42V20H24v8h11.303c-1.649,4.657-6.08,8-11.303,8c-6.627,0-12-5.373-12-12c0-6.627,5.373-12,12-12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C12.955,4,4,12.955,4,24c0,11.045,8.955,20,20,20c11.045,0,20-8.955,20-20C44,22.659,43.862,21.35,43.611,20.083z" />
      <path fill="#FF3D00" d="M6.306,14.691l6.571,4.819C14.655,15.108,18.961,12,24,12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C16.318,4,9.656,8.337,6.306,14.691z" />
      <path fill="#4CAF50" d="M24,44c5.166,0,9.86-1.977,13.409-5.192l-6.19-5.238C29.211,35.091,26.715,36,24,36c-5.202,0-9.619-3.317-11.283-7.946l-6.522,5.025C9.505,39.556,16.227,44,24,44z" />
      <path fill="#1976D2" d="M43.611,20.083H42V20H24v8h11.303c-0.792,2.237-2.231,4.166-4.087,5.571c0.001-0.001,0.002-0.001,0.003-0.002l6.19,5.238C36.971,39.205,44,34,44,24C44,22.659,43.862,21.35,43.611,20.083z" />
    </svg>
  );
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
    let observer: ResizeObserver | null = null;
    let lastWidth = 0;

    const mount = () => {
      const host = googleBtnRef.current;
      const g = window.google?.accounts?.id;
      if (cancelled || !host || !g) return;
      const width = Math.max(200, Math.round(host.getBoundingClientRect().width || 320));
      if (width === lastWidth && host.childElementCount > 0) return;
      lastWidth = width;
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
      host.innerHTML = "";
      g.renderButton(host, {
        theme: "outline",
        size: "large",
        shape: "pill",
        width,
        text: "continue_with",
        logo_alignment: "left",
      });
    };

    void loadGoogleScript()
      .then(() => {
        mount();
        if (typeof ResizeObserver !== "undefined" && googleBtnRef.current) {
          observer = new ResizeObserver(() => mount());
          observer.observe(googleBtnRef.current);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Google sign-in could not load.");
      });
    return () => {
      cancelled = true;
      observer?.disconnect();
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

  const title = mode === "appeal" ? "Send an appeal" : "Log in or sign up";
  const subtitle = mode === "appeal"
    ? "Tell staff why your account should be reopened."
    : "Continue to ZimShop AI";

  return (
    <div className="modal-backdrop auth-backdrop" onClick={onClose}>
      <div className="sheet auth-sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(event) => event.stopPropagation()}>
        <button type="button" className="auth-close" onClick={onClose} aria-label="Close"><X size={18} /></button>

        <div className="auth-brand">
          <img className="brand-logo" src="/favicon-192.png" alt="" />
          <span>ZimShop <em>AI</em></span>
        </div>
        <h2 className="auth-title">{title}</h2>
        <p className="auth-sub">{subtitle}</p>

        <form onSubmit={submit} className="auth-form">
          {mode === "login" && (
            <>
              <input
                className="auth-input"
                value={identifier}
                onChange={(event) => setIdentifier(event.target.value)}
                required
                minLength={3}
                maxLength={200}
                placeholder="Email address or phone number"
                aria-label="Email address or phone number"
                autoComplete="username"
              />
              <input
                className="auth-input"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                maxLength={128}
                placeholder="Password"
                aria-label="Password"
                autoComplete="current-password"
              />
            </>
          )}

          {mode === "register" && (
            <>
              <input
                className="auth-input"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                maxLength={200}
                placeholder="Email address"
                aria-label="Email address"
                autoComplete="email"
                inputMode="email"
              />
              <input
                className="auth-input"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                required
                minLength={9}
                maxLength={20}
                placeholder="Phone number"
                aria-label="Phone number"
                inputMode="tel"
                autoComplete="tel"
              />
              <input
                className="auth-input"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                minLength={6}
                maxLength={128}
                placeholder="Password (6 or more characters)"
                aria-label="Password"
                autoComplete="new-password"
              />
            </>
          )}

          {mode === "appeal" && (
            <>
              <input
                className="auth-input"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                required
                minLength={9}
                maxLength={20}
                placeholder="Phone number of the account"
                aria-label="Phone number"
                inputMode="tel"
                autoComplete="tel"
              />
              <input
                className="auth-input"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                maxLength={128}
                placeholder="Password"
                aria-label="Password"
                autoComplete="current-password"
              />
              <textarea
                className="auth-input auth-textarea"
                rows={3}
                value={appealText}
                onChange={(event) => setAppealText(event.target.value)}
                required
                minLength={10}
                maxLength={1500}
                placeholder="Explain what happened and why your account should be reopened."
                aria-label="Your appeal"
              />
            </>
          )}

          {appealNotice && <p className="auth-notice" role="status">{appealNotice}</p>}
          {error && <p className="auth-error" role="alert">{error}</p>}
          {mode === "login" && error && /banned|suspended/i.test(error) && (
            <button type="button" className="auth-link" onClick={() => { setError(""); setAppealNotice(""); onMode("appeal"); }}>Send an appeal</button>
          )}

          <button type="submit" className="auth-primary" disabled={busy}>
            {busy ? "Please wait..." : mode === "appeal" ? "Send appeal" : mode === "register" ? "Create account" : "Continue"}
          </button>
        </form>

        {mode === "appeal" && (
          <button type="button" className="auth-link auth-back" onClick={() => switchMode("login")}>Back to log in</button>
        )}

        {mode !== "appeal" && (
          <>
            <div className="auth-or">OR</div>
            {googleCredential ? (
              <div className="auth-google-step">
                <p className="auth-notice"><b>Google is connected.</b> {googleNotice || "Add your phone number to finish creating your account."}</p>
                <input
                  className="auth-input"
                  value={googlePhone}
                  onChange={(event) => setGooglePhone(event.target.value)}
                  inputMode="tel"
                  maxLength={20}
                  placeholder="Phone number"
                  aria-label="Phone number"
                  autoComplete="tel"
                />
                <button type="button" className="auth-primary" disabled={busy} onClick={() => void googleDone(googleCredential)}>
                  {busy ? "Please wait..." : "Finish with Google"}
                </button>
                <button
                  type="button"
                  className="auth-link"
                  onClick={() => { setGoogleCredential(""); setGooglePhone(""); setGoogleNotice(""); setError(""); }}
                >
                  Use another Google account
                </button>
              </div>
            ) : googleClientId ? (
              <div className="auth-google">
                <div className="auth-google-face" aria-hidden="true"><GoogleMark />Continue with Google</div>
                <div className="auth-google-hit" ref={googleBtnRef} />
              </div>
            ) : (
              <button
                type="button"
                className="auth-google-face"
                onClick={() => setError("Google sign-in is not available yet. Use your email or phone and password.")}
              >
                <GoogleMark />Continue with Google
              </button>
            )}

            <p className="auth-switch">
              {mode === "register" ? (
                <>Already have an account? <button type="button" className="auth-link" onClick={() => switchMode("login")}>Log in</button></>
              ) : (
                <>New to ZimShop AI? <button type="button" className="auth-link" onClick={() => switchMode("register")}>Create an account</button></>
              )}
            </p>
          </>
        )}

        <p className="auth-foot">ZimShop AI does not take online payments. Agree rent and deposit directly with the owner.</p>
      </div>
    </div>
  );
}
