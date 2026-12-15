import { absolute } from "./api";

/** A round profile picture, or the first letter when there is none yet. */
export function Avatar({ url, name, size = 40 }: { url?: string | null; name: string; size?: number }) {
  const label = (name || "?").slice(0, 1).toUpperCase();
  return (
    <span className="post-avatar" style={{ width: size, height: size, fontSize: Math.max(12, size * 0.42) }} aria-hidden="true">
      {url ? <img src={absolute(url)} alt="" /> : label}
    </span>
  );
}
