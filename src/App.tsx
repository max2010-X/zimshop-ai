import { useEffect, useState } from "react";
import { Bell, Home as HomeIcon, Layers, MessageCircle, Search, Sparkles, User as UserIcon } from "lucide-react";
import { photoUrl } from "./api";
import { useAuth } from "./auth";
import { Home } from "./pages/Home";
import { Discover } from "./pages/Discover";
import { Browse } from "./pages/Browse";
import { ListingPage } from "./pages/ListingPage";
import { SearchPage } from "./pages/SearchPage";
import { Assistant } from "./pages/Assistant";
import { Inbox } from "./pages/Inbox";
import { Bookings } from "./pages/Bookings";
import { Studio } from "./pages/Studio";
import { Profile } from "./pages/Profile";
import { Admin } from "./pages/Admin";
import { OwnerPage } from "./pages/OwnerPage";

const readView = (): string => window.location.hash.replace(/^#\/?/, "");

export default function App() {
  const [view, setView] = useState<string>(readView);
  const { account, openAuth } = useAuth();

  useEffect(() => {
    const onHash = () => setView(readView());
    onHash();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [view]);

  const [path, queryString] = view.split("?");
  const parts = path.split("/");
  const params = new URLSearchParams(queryString || "");

  let page: React.ReactNode;
  if (path === "" || path === "home") page = <Home />;
  else if (parts[0] === "discover") page = <Discover />;
  else if (parts[0] === "browse") page = <Browse initialCategory={params.get("category") || ""} initialQuery={params.get("q") || ""} />;
  else if (parts[0] === "listing") page = <ListingPage id={parts[1] || ""} />;
  else if (parts[0] === "search") page = <SearchPage />;
  else if (parts[0] === "ai") page = <Assistant />;
  else if (parts[0] === "inbox") page = <Inbox conversationId={parts[1] || ""} />;
  else if (parts[0] === "bookings") page = <Bookings />;
  else if (parts[0] === "studio") page = <Studio />;
  else if (parts[0] === "profile") page = <Profile />;
  else if (parts[0] === "admin") page = <Admin />;
  else if (parts[0] === "owner") page = <OwnerPage ownerKey={parts[1] || ""} />;
  else page = <Home />;

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <a href="#/" className="brand-mark"><img className="brand-logo" src="/favicon-192.png" alt="" />ZimShop <em>AI</em><span className="brand-tag">rental</span></a>
          <nav className="nav-links" aria-label="Main">
            <a href="#/discover">Discover</a>
            <a href="#/browse">Browse</a>
            <a href="#/bookings">Rentals</a>
            <a href="#/studio">Studio</a>
            <a href="#/ai">AI</a>
          </nav>
          <div className="top-actions">
            <a className="icon-btn" href="#/search" aria-label="Search"><Search size={19} /></a>
            <a className="icon-btn" href="#/inbox" aria-label="Messages"><Bell size={19} /></a>
            <a className="icon-btn" href="#/profile" aria-label="Profile">
              {account ? (
                account.avatar_url ? <img className="avatar sm" src={photoUrl(account.avatar_url)} alt="" /> : <span className="avatar-letter sm">{account.name.slice(0, 1).toUpperCase()}</span>
              ) : (
                <UserIcon size={19} />
              )}
            </a>
            {!account && <button className="btn btn-dark btn-sm" onClick={() => openAuth("register")}>Join free</button>}
          </div>
        </div>
      </header>

      <main className="page">{page}</main>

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
            <a href="#/ai">AI helper</a>
            <a href="#/admin">Staff</a>
          </div>
        </div>
      </footer>

      <nav className="bottom-nav" aria-label="Bottom">
        <a href="#/" aria-label="Home"><HomeIcon size={21} /><span>Home</span></a>
        <a href="#/discover" aria-label="Discover"><Layers size={21} /><span>Discover</span></a>
        <a href="#/ai" className="center" aria-label="AI helper"><Sparkles size={22} /><span>AI</span></a>
        <a href="#/inbox" aria-label="Inbox"><MessageCircle size={21} /><span>Inbox</span></a>
        <a href="#/profile" aria-label="Profile"><UserIcon size={21} /><span>Profile</span></a>
      </nav>
    </div>
  );
}
