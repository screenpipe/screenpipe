// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import { describe, expect, it } from "vitest";
import { activeCloudAssistant, cloudAssistantForUrl } from "./assistant-choice";

describe("cloud assistant activity", () => {
  it.each([
    ["https://chatgpt.com/dots", "dots"],
    ["https://claude.ai/duet/session", "duet"],
    ["https://chatgpt.com/", null],
    ["https://chatgpt.com/dots-help", null],
    ["https://chatgpt.com.example/dots", null],
    ["http://claude.ai/duet", null],
    ["https://muse.ai/", null],
  ])("recognizes only supported cloud connector surfaces for %s", (url, provider) => {
    expect(cloudAssistantForUrl(url)).toBe(provider);
  });

  it("requires two minutes and picks the provider with more recent activity", () => {
    const dots = { browser_url: "https://chatgpt.com/dots/one", minutes: 1 };
    const duet = { browser_url: "https://claude.ai/duet/two", minutes: 3 };
    expect(activeCloudAssistant({ windows: [dots] })).toBeNull();
    expect(activeCloudAssistant({ windows: [dots, { ...dots, browser_url: "https://chatgpt.com/dots/two" }] })).toBe("dots");
    expect(activeCloudAssistant({ windows: [dots, duet] })).toBe("duet");
  });
});
