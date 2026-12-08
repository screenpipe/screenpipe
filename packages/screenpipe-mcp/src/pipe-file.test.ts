// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import { describe, expect, it } from "vitest";
import { assertSingleLineSchedule, buildPipeMarkdown } from "./pipe-file";

/**
 * The YAML block the engine loads, split out the same way the loader does it:
 * the text after the opening `---`, up to the first line that starts with
 * `---`.
 */
function frontMatterLines(markdown: string): string[] {
  const rest = markdown.trim().slice(3);
  return rest.slice(0, rest.indexOf("\n---")).split("\n").filter(line => line !== "");
}

describe("buildPipeMarkdown", () => {
  it("writes the schedule as one quoted value ahead of enabled", () => {
    const markdown = buildPipeMarkdown({
      schedule: "0 9 * * *",
      enabled: true,
      prompt: "Summarize the day",
    });

    expect(frontMatterLines(markdown)).toEqual(['schedule: "0 9 * * *"', "enabled: true"]);
    expect(markdown).toBe('---\nschedule: "0 9 * * *"\nenabled: true\n---\n\nSummarize the day\n');
  });

  it("keeps characters that would otherwise read as YAML structure inside the value", () => {
    const schedule = "every day at 9am # daily: yes";

    const markdown = buildPipeMarkdown({ schedule, enabled: false, prompt: "p" });

    expect(frontMatterLines(markdown)).toEqual([`schedule: ${JSON.stringify(schedule)}`, "enabled: false"]);
  });

  it("writes preset and history only when given", () => {
    expect(
      frontMatterLines(buildPipeMarkdown({ schedule: "manual", enabled: true, prompt: "p" }))
    ).toHaveLength(2);

    const withExtras = buildPipeMarkdown({
      schedule: "manual",
      enabled: true,
      preset: ["claude", "gpt"],
      history: true,
      prompt: "p",
    });

    expect(frontMatterLines(withExtras)).toEqual([
      'schedule: "manual"',
      "enabled: true",
      'preset: ["claude","gpt"]',
      "history: true",
    ]);
  });

  it("keeps a prompt that looks like front-matter in the body", () => {
    const prompt = "---\nschedule: manual\nagent: other\n---\nSummarize the day";

    const markdown = buildPipeMarkdown({ schedule: "0 9 * * *", enabled: true, prompt });

    expect(frontMatterLines(markdown)).toEqual(['schedule: "0 9 * * *"', "enabled: true"]);
    expect(markdown.endsWith(`---\n\n${prompt}\n`)).toBe(true);
  });
});

describe("assertSingleLineSchedule", () => {
  it("accepts every documented schedule form", () => {
    for (const schedule of ["every 30m", "every day at 9am", "every monday at 9am", "0 9 * * *", "manual"]) {
      expect(() => assertSingleLineSchedule(schedule), schedule).not.toThrow();
    }
  });

  it("rejects a line break or any other control character", () => {
    const rejected = [
      "0 9 * * *\nagent: other",
      "0 9 * * *\r\nsubagent: true",
      "0 9 * * *\u2028connections: []",
      "0\t9 * * *",
      "0 9 * * *\u0000",
    ];

    for (const schedule of rejected) {
      expect(() => assertSingleLineSchedule(schedule), JSON.stringify(schedule)).toThrow(/invalid schedule/);
      expect(
        () => buildPipeMarkdown({ schedule, enabled: true, prompt: "p" }),
        JSON.stringify(schedule)
      ).toThrow(/invalid schedule/);
    }
  });
});
