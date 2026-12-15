import type { ReactNode } from "react";
import { ArrowLeft, Fingerprint } from "lucide-react";
import { BottomNav, type NavKey } from "../home/BottomNav";
import { AccountButton } from "./Account";
import "./workspace.css";
import "./scroll-fix.css";

type Props = {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  navKey?: NavKey;
  children: ReactNode;
};

export function WorkspaceShell({ title, subtitle, eyebrow = "ZimShop AI", navKey = "shop", children }: Props) {
  return (
    <div className="ws">
      <header className="ws-top">
        <a className="ws-back" href="#/" aria-label="Back to the home page">
          <ArrowLeft size={17} />
          <span>Home</span>
        </a>
        <a className="ws-brand" href="#/" aria-label="ZimShop AI home">
          <span className="brand-mark"><Fingerprint size={18} strokeWidth={2.6} /></span>
          <span className="brand-word">ZimShop<i>.</i></span>
        </a>
        <AccountButton />
      </header>

      <div className="ws-heading">
        <p className="eye">{eyebrow}</p>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>

      {children}

      <BottomNav active={navKey} />
    </div>
  );
}
