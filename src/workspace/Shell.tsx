import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { logo } from "../chat";
import "./workspace.css";

type Props = {
  title: string;
  subtitle?: string;
  children: ReactNode;
};

export function WorkspaceShell({ title, subtitle, children }: Props) {
  return (
    <div className="ws">
      <header className="ws-top">
        <a className="ws-back" href="#/" aria-label="Back to chat">
          <ArrowLeft size={18} />
          <span>Back to Chat</span>
        </a>
        <a className="ws-brand" href="#/">
          <img src={logo} alt="" />
          <span>ZimShop <b>AI</b></span>
        </a>
      </header>

      <div className="ws-heading">
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>

      {children}
    </div>
  );
}
