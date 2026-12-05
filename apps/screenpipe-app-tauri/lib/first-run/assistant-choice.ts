// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import type { ActivitySnapshot } from "./learning-window";

export type AssistantChoice = "grokbot" | "dots" | "duet" | "muse" | "instinct";

export type CloudAssistantChoice = Extract<AssistantChoice, "dots" | "duet">;

export function cloudAssistantForUrl(browserUrl: string): CloudAssistantChoice | null {
  try {
    const url = new URL(browserUrl);
    if (url.origin === "https://chatgpt.com" && /^\/dots(?:\/|$)/.test(url.pathname)) return "dots";
    if (url.origin === "https://claude.ai" && /^\/duet(?:\/|$)/.test(url.pathname)) return "duet";
  } catch {
    // Use only confirmed browser URLs.
  }
  return null;
}

export function activeCloudAssistant(activity: ActivitySnapshot): CloudAssistantChoice | null {
  const minutes = { dots: 0, duet: 0 };
  for (const window of activity.windows ?? []) {
    const provider = cloudAssistantForUrl(window.browser_url ?? "");
    const duration = window.minutes ?? 0;
    if (provider && Number.isFinite(duration) && duration > 0) {
      minutes[provider] += duration;
    }
  }
  if (Math.max(minutes.dots, minutes.duet) < 2) return null;
  return minutes.dots >= minutes.duet ? "dots" : "duet";
}
