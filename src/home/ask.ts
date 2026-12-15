/** Sends a question to the chat without reloading the page. */

const ASK_KEY = "zimshop.ask.v1";
export const ASK_EVENT = "zimshop:ask";

function remember(text: string): void {
  try {
    sessionStorage.setItem(ASK_KEY, text);
  } catch { /* storage can be blocked */ }
}

/** Reads and clears the waiting question, if any. */
export function takeAsk(): string {
  try {
    const value = sessionStorage.getItem(ASK_KEY);
    if (value) sessionStorage.removeItem(ASK_KEY);
    return value ?? "";
  } catch {
    return "";
  }
}

/** Opens the chat and asks the question. */
export function askQuestion(text: string): void {
  remember(text);
  if (window.location.hash === "#/chat") {
    window.dispatchEvent(new Event(ASK_EVENT));
  } else {
    window.location.hash = "#/chat";
  }
}
