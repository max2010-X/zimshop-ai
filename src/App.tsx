import { useEffect, useRef, useState } from "react";
import { Bell, Home as HomeIcon, Layers, LayoutDashboard, MessageCircle, Search, User as UserIcon } from "lucide-react";
import { api, photoUrl } from "./api";
import { useAuth } from "./auth";
import { Home } from "./pages/Home";
import { Discover } from "./pages/Discover";
import { Browse } from "./pages/Browse";
import { ListingPage } from "./pages/ListingPage";
import { SearchPage } from "./pages/SearchPage";
import { Assistant } from "./pages/Assistant";
import { Inbox } from "./pages/Inbox";
import { Studio } from "./pages/Studio";
import { Profile } from "./pages/Profile";
import { Terms } from "./pages/Terms";
import { Feedback } from "./pages/Feedback";
import { Admin } from "./pages/Admin";
import { OwnerPage } from "./pages/OwnerPage";
import { Dashboard } from "./pages/Dashboard";
import type { UnreadCounts } from "./types";

const readView = (): string => window.location.hash.replace(/^#\/?/, "");

 /** Pages that stay open in the background. Switching tabs never reloads their feed. */
const KEPT_TABS = ["home", "discover", "browse", "studio", "dashboard", "ai", "inbox", "profile"];

function tabName(path: string): string {
  return path === "" || path === "home" ? "home" : path;
}

export default function App() {
  const [view, setView] = useState<string>(readView);
  const { account, openAuth } = useAuth();
  const [unread, setUnread] = useState<UnreadCounts>({ unread_messages: 0, unread_chats: 0, unread_notifications: 0, total: 0 });

  const [path, queryString] = view.split("?");
  const parts = path.split("/");
  const params = new URLSearchParams(queryString || "");
  const first = parts[0] || "home";
  const activeTab = (parts.length === 1 || (parts[0] === "inbox" && parts.length === 2)) && KEPT_TABS.includes(tabName(first)) ? tabName(first) : null;

  const [openTabs, setOpenTabs] = useState<string[]>(() => (activeTab ? [activeTab] : []));
  const scrollMemory = useRef<Record<string, number>>({});
  const lastView = useRef<string>(view);

  useEffect(() => {
    const onHash = () => setView(readView());
    onHash();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    if (activeTab && !openTabs.includes(activeTab)) {
      setOpenTabs((tabs) => [...tabs, activeTab]);
    }
  }, [activeTab, openTabs]);

  useEffect(() => {
    const previous = lastView.current;
    if (previous === view) return;
    const previousPath = previous.split("?")[0];
    scrollMemory.current[previousPath || "home"] = window.scrollY;
    lastView.current = view;
    const nextPath = path || "home";
    const y = activeTab ? scrollMemory.current[nextPath] ?? 0 : 0;
    window.scrollTo({ top: y });
  }, [view, path, activeTab]);

  useEffect(() => {
    if (!account) {
      setUnread({ unread_messages: 0, unread_chats: 0, unread_notifications: 0, total: 0 });
      return;
    }
    let live = true;
    const load = async () => {
      try {
        const data = await api<UnreadCounts>("/api/messages/unread-count");
        if (live) setUnread(data);
      } catch {
        /* keep the last count */
      }
    };
    void load();
    const timer = window.setInterval(load, 12000);
    window.addEventListener("focus", load);
    return () => {
      live = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", load);
    };
  }, [account, view]);

  function renderTab(key: string): React.ReactNode {
    switch (key) {
      case "home": return <Home />;
      case "discover": return <Discover />;
      case "browse": return <Browse initialCategory={params.get("category") || ""} initialQuery={params.get("q") || ""} />;
      case "studio": return <Studio />;
      case "dashboard": return <Dashboard />;
      case "ai": return <Assistant />;
      case "inbox": return <Inbox conversationId={parts[1] || ""} />;
      case "profile": return <Profile />;
      default: return null;
    }
  }

  let page: React.ReactNode;
  if (activeTab) page = null;
  else if (parts[0] === "listing") page = <ListingPage id={parts[1] || ""} />;
  else if (parts[0] === "search") page = <SearchPage />;
  else if (parts[0] === "admin") page = <Admin />;
  else if (parts[0] === "owner") page = <OwnerPage ownerKey={parts[1] || ""} />;
  else if (parts[0] === "terms") page = <Terms />;
  else if (parts[0] === "feedback") page = <Feedback />;
  else page = <Home />;

  const bellBadge = unread.unread_messages + unread.unread_notifications;

  const tab = path === "" ? "home" : parts[0];

  return (
    <div className={account ? "app" : "app has-guest-bar"}>
      <header className="topbar">
        <div className="topbar-inner">
          <div className="top-left">
            <a className="icon-btn" href="#/dashboard" aria-label="Dashboard"><LayoutDashboard size={20} /></a>
            <a className="icon-btn has-badge" href="#/inbox" aria-label="Messages">
              <Bell size={20} />
              {bellBadge > 0 && <span className="badge-count">{bellBadge > 99 ? "99+" : bellBadge}</span>}
            </a>
          </div>
          <a href="#/" className="brand-mark"><img className="brand-logo" src="/favicon-192.png" alt="" />ZimShop <em>AI</em><span className="brand-tag">rental</span></a>
          <nav className="nav-links" aria-label="Main">
            <a href="#/discover" className={tab === "discover" ? "active" : ""}>Discover</a>
            <a href="#/browse" className={tab === "browse" ? "active" : ""}>Browse</a>
            <a href="#/studio" className={tab === "studio" ? "active" : ""}>Studio</a>
            <a href="#/dashboard" className={tab === "dashboard" ? "active" : ""}>Dashboard</a>
            <a href="#/ai" className={tab === "ai" ? "nav-ai active" : "nav-ai"}><img className="nav-ai-logo" src="/favicon-192.png" alt="" />Coral AI</a>
          </nav>
          <form className="top-search" role="search" onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const q = String(form.get("q") || "").trim();
            window.location.hash = `browse${q ? `?q=${encodeURIComponent(q)}` : ""}`;
          }}>
            <Search size={17} />
            <input name="q" placeholder="Search dresses, suits, towns..." aria-label="Search clothing" />
            <button type="submit" aria-label="Search"><Search size={16} /></button>
          </form>
          <div className="top-actions">
            <a className="icon-btn top-search-link" href="#/search" aria-label="Search"><Search size={20} /></a>
            <a className="icon-btn desk-only" href="#/dashboard" aria-label="Dashboard"><LayoutDashboard size={19} /></a>
            <a className="icon-btn desk-only has-badge" href="#/inbox" aria-label="Messages">
              <Bell size={19} />
              {bellBadge > 0 && <span className="badge-count">{bellBadge > 99 ? "99+" : bellBadge}</span>}
            </a>
            <a className="icon-btn" href="#/profile" aria-label="Profile">
              {account ? (
                account.avatar_url ? <img className="avatar sm" src={photoUrl(account.avatar_url)} alt="" /> : <span className="avatar-letter sm">{account.name.slice(0, 1).toUpperCase()}</span>
              ) : (
                <UserIcon size={19} />
              )}
            </a>
            {!account && <button className="btn btn-dark btn-sm join-btn" onClick={() => openAuth("register")}>Join free</button>}
          </div>
        </div>
      </header>

      <main className={tab === "ai" ? "page page-ai" : "page"}>
        {openTabs.map((key) => (
          <div key={key} className="tab-view" hidden={activeTab !== key}>
            {renderTab(key)}
          </div>
        ))}
        {!activeTab && <div key={view}>{page}</div>}
      </main>

      {tab !== "ai" && (
        <footer className="footer">
          <div className="wrap footer-inner">
            <div>
              <div className="brand-mark"><img className="brand-logo" src="/favicon-192.png" alt="" />ZimShop <em>AI</em></div>
              <p className="small">Zimbabwe's wardrobe, shared. Rent the look, return the love.</p>
            </div>
            <div className="foot-links">
              <a href="#/discover">Discover</a>
              <a href="#/browse">Browse</a>
              <a href="#/studio">Lend clothes</a>
              <a href="#/dashboard">Dashboard</a>
              <a href="#/ai">Coral AI</a>
              <a href="#/terms">Terms</a>
              <a href="#/feedback">Feedback</a>
              <a href="#/admin">Staff</a>
            </div>
          </div>
        </footer>
      )}

      {!account && tab !== "ai" && (
        <div className="guest-bar">
          <span>Sign in and enjoy more!</span>
          <button type="button" onClick={() => openAuth("login")}>Sign in</button>
        </div>
      )}

      <nav className="bottom-nav" aria-label="Bottom">
        <a href="#/" aria-label="Home" className={tab === "home" ? "active" : ""}><HomeIcon size={21} /><span>Home</span></a>
        <a href="#/discover" aria-label="Discover" className={tab === "discover" ? "active" : ""}><Layers size={21} /><span>Discover</span></a>
        <a href="#/ai" aria-label="Coral AI" className={tab === "ai" ? "center active" : "center"}><img className="bottom-ai-logo" src="/favicon-192.png" alt="" /><span>Coral</span></a>
        <a href="#/inbox" aria-label="Inbox" className={tab === "inbox" ? "has-badge active" : "has-badge"}>
          <MessageCircle size={21} /><span>Inbox</span>
          {bellBadge > 0 && <span className="badge-count">{bellBadge > 99 ? "99+" : bellBadge}</span>}
        </a>
        <a href="#/profile" aria-label="Profile" className={tab === "profile" ? "active" : ""}><UserIcon size={21} /><span>Profile</span></a>
      </nav>
    </div>
  );
}
