export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const done = document.execCommand("copy");
      document.body.removeChild(area);
      return done;
    } catch {
      return false;
    }
  }
}

export function whatsappShare(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function tiktokShare(text: string): string {
  return `https://www.tiktok.com/upload?lang=en&caption=${encodeURIComponent(text)}`;
}

export function openShare(url: string) {
  window.open(url, "_blank", "noopener,noreferrer");
}

export function shareOrCopy(title: string, text: string, url: string): void {
  if (navigator.share) {
    void navigator.share({ title, text, url }).catch(() => undefined);
    return;
  }
  void copyText(`${text} ${url}`);
}
