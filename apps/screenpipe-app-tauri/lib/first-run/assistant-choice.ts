// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import type { ActivitySnapshot } from "./learning-window";

export type AssistantChoice = "grokbot" | "dots" | "duet" | "muse" | "instinct";

export function suggestAssistant(activity: ActivitySnapshot): AssistantChoice | null {
  // Consume only exact foreground app names or known URL origins and surfaces.
  // Browser URLs and other recording metadata never leave this function.
  for (const window of activity.windows ?? []) {
    try {
      const url = new URL(window.browser_url ?? "");
      if (url.origin === "https://chatgpt.com" && /^\/dots(?:\/|$)/.test(url.pathname)) return "dots";
      if (url.origin === "https://claude.ai" && /^\/duet(?:\/|$)/.test(url.pathname)) return "duet";
      if (url.origin === "https://muse.ai" || url.origin === "https://www.muse.ai") return "muse";
    } catch {
      // Desktop windows may have no URL.
    }
  }
  for (const app of activity.apps ?? []) {
    const name = app.name.trim().toLowerCase();
    if (name === "grok bot" || name === "grokbot") return "grokbot";
    if (name === "muse") return "muse";
  }
  return null;
}
