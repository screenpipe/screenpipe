// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import { describe, expect, it } from "vitest";
import { suggestAssistant } from "./assistant-choice";

describe("assistant suggestions", () => {
  it.each([
    ["https://chatgpt.com/dots", "dots"],
    ["https://claude.ai/duet", "duet"],
    ["https://muse.ai/", "muse"],
    ["https://chatgpt.com/?q=dots", null],
    ["https://chatgpt.com/dots-help", null],
    ["https://chatgpt.com.example/dots", null],
    ["http://claude.ai/duet", null],
  ])("matches only an exact assistant surface for %s", (browser_url, result) => {
    expect(suggestAssistant({ windows: [{ browser_url }] })).toBe(result);
  });

  it("matches dedicated apps and avoids guessing from shared apps", () => {
    expect(suggestAssistant({ apps: [{ name: "Grok Bot" }] })).toBe("grokbot");
    expect(suggestAssistant({ apps: [{ name: "Muse" }] })).toBe("muse");
    expect(suggestAssistant({ apps: ["ChatGPT", "Claude", "Messages", "WhatsApp"].map(name => ({ name })) })).toBeNull();
  });
});
