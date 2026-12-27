import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Upload, X } from "lucide-react";
import { api, getToken, imageToDataUrl, setToken } from "./api";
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

const ID_TYPES: { value: string; label: string }[] = [
  { value: "national_id", label: "National ID" },
  { value: "passport", label: "Passport" },
  { value: "student_id", label: "Student ID" },
  { value: "selfie", label: "Selfie verification" },
];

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
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [password, setPassword] = useState("");
  const [kind, setKind] = useState("individual");
  const [idType, setIdType] = useState("national_id");
  const [idNumber, setIdNumber] = useState("");
  const [profilePhoto, setProfilePhoto] = useState("");
  const [idPhoto, setIdPhoto] = useState("");
  const [selfie, setSelfie] = useState("");
  const [appealText, setAppealText] = useState("");
  const [appealNotice, setAppealNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function pickPhoto(file: File | undefined, setter: (value: string) => void) {
    if (!file) return;
    setError("");
    try {
      setter(await imageToDataUrl(file, 1000));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read that photo.");
    }
  }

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
        if (!profilePhoto) throw new Error("Add a profile photograph.");
        if (idType !== "selfie" && !idPhoto) throw new Error("Add a photo of your ID document.");
        if (!selfie) throw new Error("Add a clear selfie photo.");
        const data = await api<{ token: string; account: Account }>("/api/auth/register", {
          body: {
            name: name.trim(), phone, password, account_type: kind,
            full_name: name.trim(), email: email.trim(), residential_address: address.trim(),
            profile_photo_data: profilePhoto, id_type: idType, id_number: idNumber.trim(),
            id_photo_data: idType === "selfie" ? "" : idPhoto, selfie_data: selfie,
          },
        });
        onDone(data.token, data.account);
      } else {
        const data = await api<{ token: string; account: Account }>("/api/auth/login", { body: { phone, password } });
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

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className={mode === "register" ? "sheet auth-sheet wide" : "sheet auth-sheet"} onClick={(event) => event.stopPropagation()}>
        <button className="icon-btn sheet-close" onClick={onClose} aria-label="Close"><X size={18} /></button>
        <div className="brand-mark">ZimShop <em>AI</em></div>
        <h2 className="display">{mode === "register" ? "Create your account" : mode === "appeal" ? "Send an appeal" : "Welcome back"}</h2>
        <p className="muted small">
          {mode === "register"
            ? "Full name, email, home address, profile photo and an identity check are required. One person, one account."
            : mode === "appeal"
              ? "Tell staff why your account should be reopened. Use the phone and password of the account."
              : "Sign in with your phone number."}
        </p>
        {mode !== "appeal" && (
          <div className="tabs small-tabs">
            <button type="button" className={mode === "login" ? "tab active" : "tab"} onClick={() => { setError(""); onMode("login"); }}>Sign in</button>
            <button type="button" className={mode === "register" ? "tab active" : "tab"} onClick={() => { setError(""); onMode("register"); }}>Create account</button>
          </div>
        )}
        <form onSubmit={submit} className="stack">
          {mode === "register" && (
            <>
              <div className="two">
                <label className="field">
                  <span className="label">Full name (as on your ID)</span>
                  <input className="input" value={name} onChange={(event) => setName(event.target.value)} required minLength={3} maxLength={120} placeholder="e.g. Rudo Moyo" />
                </label>
                <label className="field">
                  <span className="label">Email address</span>
                  <input className="input" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required maxLength={200} placeholder="you@gmail.com" />
                </label>
              </div>
              <div className="two">
                <label className="field">
                  <span className="label">Phone number</span>
                  <input className="input" value={phone} onChange={(event) => setPhone(event.target.value)} required minLength={9} maxLength={20} inputMode="tel" placeholder="0771 234 567" />
                </label>
                <label className="field">
                  <span className="label">Password</span>
                  <input className="input" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={6} maxLength={128} placeholder="At least 6 characters" />
                </label>
              </div>
              <label className="field">
                <span className="label">Current residential address</span>
                <input className="input" value={address} onChange={(event) => setAddress(event.target.value)} required minLength={5} maxLength={300} placeholder="House number, street, suburb, town" />
              </label>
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
              <div className="field">
                <span className="label">Profile photograph</span>
                <label className="upload-inline">
                  {profilePhoto ? <img src={profilePhoto} alt="Profile preview" /> : <><Upload size={16} /><span>Add profile photo</span></>}
                  <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(event) => void pickPhoto(event.target.files?.[0], setProfilePhoto)} />
                </label>
              </div>
              <div className="field">
                <span className="label">Identity verification method</span>
                <div className="seg">
                  {ID_TYPES.map((item) => (
                    <button type="button" key={item.value} className={idType === item.value ? "seg-btn active" : "seg-btn"} onClick={() => setIdType(item.value)}>{item.label}</button>
                  ))}
                </div>
              </div>
              {idType !== "selfie" && (
                <label className="field">
                  <span className="label">ID document number</span>
                  <input className="input" value={idNumber} onChange={(event) => setIdNumber(event.target.value)} required minLength={4} maxLength={40} placeholder="e.g. 63-1234567X70" />
                </label>
              )}
              <div className="two">
                {idType !== "selfie" && (
                  <div className="field">
                    <span className="label">Photo of your ID document</span>
                    <label className="upload-box sm">
                      {idPhoto ? <img src={idPhoto} alt="ID preview" /> : <><Upload size={17} /><span>Add ID photo</span></>}
                      <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(event) => void pickPhoto(event.target.files?.[0], setIdPhoto)} />
                    </label>
                  </div>
                )}
                <div className="field">
                  <span className="label">Clear selfie photo</span>
                  <label className="upload-box sm">
                    {selfie ? <img src={selfie} alt="Selfie preview" /> : <><Upload size={17} /><span>Add selfie</span></>}
                    <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(event) => void pickPhoto(event.target.files?.[0], setSelfie)} />
                  </label>
                </div>
              </div>
              <p className="tiny muted">Only the last 4 characters of your ID number are kept, plus a one-way fingerprint that blocks duplicate accounts. ID photos go to authorised staff only.</p>
            </>
          )}
          {(mode === "login" || mode === "appeal") && (
            <label className="field">
              <span className="label">Phone number</span>
              <input className="input" value={phone} onChange={(event) => setPhone(event.target.value)} required minLength={9} maxLength={20} inputMode="tel" placeholder="0771 234 567" />
            </label>
          )}
          {mode !== "register" && (
            <label className="field">
              <span className="label">Password</span>
              <input className="input" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={mode === "login" ? 1 : 1} maxLength={128} placeholder="Your password" />
            </label>
          )}
          {mode === "appeal" && (
            <label className="field">
              <span className="label">Your appeal</span>
              <textarea className="textarea" rows={4} value={appealText} onChange={(event) => setAppealText(event.target.value)} required minLength={10} maxLength={1500} placeholder="Explain what happened and why your account should be reopened." />
            </label>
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
            <button type="button" className="btn btn-ghost full" onClick={() => { setError(""); setAppealNotice(""); onMode("login"); }}>Back to sign in</button>
          )}
        </form>
      </div>
    </div>
  );
}
