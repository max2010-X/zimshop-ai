import {
  Moon, Package, PanelLeftClose, Plus, ReceiptText, ShoppingBag, Store, Sun, Trash2,
} from "lucide-react";
import { logo, relativeDay, type Conversation } from "./chat";

type Props = {
  open: boolean;
  conversations: Conversation[];
  activeId: string | null;
  theme: "light" | "dark";
  onClose: () => void;
  onNewChat: () => void;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onToggleTheme: () => void;
  onQuickAsk: (text: string) => void;
};

export function Sidebar({
  open, conversations, activeId, theme, onClose, onNewChat, onSelect, onDelete, onToggleTheme, onQuickAsk,
}: Props) {
  const groups = conversations.reduce<Record<string, Conversation[]>>((result, conversation) => {
    const label = relativeDay(conversation.updatedAt);
    (result[label] ??= []).push(conversation);
    return result;
  }, {});

  return (
    <aside className={`sidebar ${open ? "open" : ""}`} aria-label="Chat history">
      <div className="sidebar-head">
        <a className="brand" href="/" onClick={(event) => { event.preventDefault(); onNewChat(); }}>
          <img src={logo} alt="" className="brand-logo" />
          <span className="brand-name">ZimShop <b>AI</b></span>
        </a>
        <button className="icon-button sidebar-close" type="button" aria-label="Close menu" onClick={onClose}>
          <PanelLeftClose size={18} />
        </button>
      </div>

      <button className="new-chat" type="button" onClick={onNewChat}>
        <Plus size={17} /><span>New chat</span>
      </button>

      <nav className="side-nav" aria-label="Shop">
        <button type="button" onClick={() => onQuickAsk("My shop")}>
          <Store size={16} /><span>My Shop</span>
        </button>
        <button type="button" onClick={() => onQuickAsk("My products")}>
          <Package size={16} /><span>My Products</span>
        </button>
        <button type="button" onClick={() => onQuickAsk("My orders")}>
          <ReceiptText size={16} /><span>My Orders</span>
        </button>
        <a href="/alba-express/">
          <ShoppingBag size={16} /><span>Alba Express</span>
        </a>
      </nav>

      <nav className="history" aria-label="Chat history">
        {conversations.length === 0 && <p className="history-empty">Your chats will appear here.</p>}
        {Object.entries(groups).map(([label, items]) => (
          <div key={label} className="history-group">
            <h2>{label}</h2>
            {items.map((conversation) => (
              <div key={conversation.id} className={`history-row ${conversation.id === activeId ? "active" : ""}`}>
                <button type="button" className="history-open" onClick={() => onSelect(conversation.id)}>
                  {conversation.title}
                </button>
                <button type="button" className="history-delete" aria-label={`Delete ${conversation.title}`}
                  onClick={() => onDelete(conversation.id)}>
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        ))}
      </nav>

      <div className="sidebar-foot">
        <button className="side-link" type="button" onClick={onToggleTheme}>
          {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          <span>{theme === "dark" ? "Light mode" : "Dark mode"}</span>
        </button>
        <p className="sidebar-note">
          <a href="/terms/">Terms</a> · <a href="/privacy/">Privacy</a> · <a href="/contact/">Contact</a>
        </p>
      </div>
    </aside>
  );
}
