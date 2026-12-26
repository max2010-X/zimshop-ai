/** WhatsApp and phone helpers. Zimbabwe numbers like 0771 234 567 get 263 added. */

export function intlPhone(phone: string): string {
  let digits = (phone || "").replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  else if (digits.startsWith("0")) digits = "263" + digits.replace(/^0+/, "");
  return digits.length >= 9 ? digits : "";
}

export function waLink(phone: string, text: string): string {
  const digits = intlPhone(phone);
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export function telLink(phone: string): string {
  const digits = (phone || "").replace(/[^\d+]/g, "");
  return digits ? `tel:${digits}` : "";
}

/** Share an advert with its picture on the phone (WhatsApp, and other apps). */
export async function shareItemWithPicture(input: {
  title: string;
  text: string;
  url: string;
  imageUrl: string;
}): Promise<boolean> {
  const nav = navigator as Navigator & { canShare?: (data?: ShareData) => boolean };
  if (!nav.share) return false;
  try {
    if (input.imageUrl) {
      const response = await fetch(input.imageUrl);
      if (response.ok) {
        const blob = await response.blob();
        const extension = blob.type.includes("png") ? "png" : blob.type.includes("webp") ? "webp" : "jpg";
        const file = new File([blob], `zimshop-item.${extension}`, { type: blob.type || "image/jpeg" });
        if (nav.canShare && nav.canShare({ files: [file] })) {
          await nav.share({ files: [file], title: input.title, text: `${input.text}\n${input.url}` });
          return true;
        }
      }
    }
    await nav.share({ title: input.title, text: input.text, url: input.url });
    return true;
  } catch (err) {
    if ((err as Error).name === "AbortError") return true;
    return false;
  }
}
