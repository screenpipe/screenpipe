// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

export const SEARCH_BATCH = 24;

// Shared with the standalone Pi extension. Keep this module dependency-free.
export function messageAuthor(query: string) {
  const match = query.match(/\b(?:messages?|dms?|texts?|emails?|chats?)\s+(?:of|from|by|with)\s+@?([\p{L}\p{N}_.-]+(?:\s+[\p{L}\p{N}_.-]+){0,2})/iu);
  return match?.[1].split(/\s+(?:in|on|about|from|last|this|today|yesterday|at|before|after|regarding)\b/i)[0].replace(/\.+$/, "").trim();
}

type Item = { kind: string; actor?: string; body?: string; title?: string };
export function messageText(items: Item[], author?: string) {
  const name = author && namePattern(author);
  return items.filter(item => item.kind === "message" && (item.body || item.title)
    && (!name || name.test(item.actor ?? "")))
    .map(item => [item.actor, item.body || item.title].filter(Boolean).join(": ")).join("\n");
}

function namePattern(name: string) {
  const literal = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}_])${literal}(?![\\p{L}\\p{N}_])`, "iu");
}

// OCR often contains the whole sidebar. Require a conversation title or a
// sender line, not merely a name somewhere on the page.
export function senderEvidence(text: string, title: string, author: string, app = "") {
  const name = namePattern(author);
  const sender = new RegExp(`(?:^|\\s)@?${name.source}(?:[ \\t]+[\\p{L}.-]+){0,2}[ \\t]*(?:[:：]|\\d{1,2}:\\d{2}\\b|<[^>]+@[^>]+>)`, "iu");
  const index = text.search(sender);
  if (index >= 0) return text.slice(index).trim();
  const chatApp = /^(?:Messages|Slack|WhatsApp|Telegram|Messenger|Microsoft Teams|Discord|Signal)$/i.test(app);
  const chatTitle = /\b(?:Slack|WhatsApp|Telegram|Messenger|Microsoft Teams|Discord|Signal|direct message)\b/i.test(title);
  if (name.test(title) && !messageAuthor(title) && (chatApp || chatTitle)) {
    // A matching conversation isn't proof that any specific line is theirs.
    return title;
  }
  return "";
}

export function aroundMatch(text: string, term?: string, length = 480) {
  const at = term ? text.toLowerCase().indexOf(term.toLowerCase()) : -1;
  const start = Math.max(0, at - Math.min(60, Math.floor(length / 4)));
  return (start ? "…" : "") + text.slice(start, start + length).trim();
}
