// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

export interface PipeFileInput {
  schedule: string;
  enabled: boolean;
  preset?: unknown;
  history?: unknown;
  prompt: string;
}

/**
 * Reject a schedule that cannot be a single YAML value. A line break, or any
 * other control character, would end the `schedule` line early and let one
 * argument add further front-matter keys, which the engine loads as pipe
 * configuration this tool does not expose.
 */
export function assertSingleLineSchedule(schedule: string): void {
  if (/[\p{Cc}\p{Zl}\p{Zp}]/u.test(schedule)) {
    throw new Error(
      "invalid schedule — use one line, e.g. 'every day at 9am' or a cron expression like '0 9 * * *'"
    );
  }
}

/**
 * Serialize a pipe.md: YAML front-matter, a blank line, then the prompt.
 *
 * The engine reads the YAML block as the text up to the first line that starts
 * with `---` and loads the rest as the prompt. `schedule` is written as a JSON
 * string, which is also a YAML double-quoted scalar, so it always loads back
 * as exactly one value.
 */
export function buildPipeMarkdown(input: PipeFileInput): string {
  assertSingleLineSchedule(input.schedule);
  const frontMatter: string[] = [
    "---",
    `schedule: ${JSON.stringify(input.schedule)}`,
    `enabled: ${input.enabled}`,
  ];
  if (Array.isArray(input.preset) && input.preset.length) {
    frontMatter.push(`preset: ${JSON.stringify(input.preset)}`);
  }
  if (input.history === true) frontMatter.push("history: true");
  frontMatter.push("---", "", input.prompt, "");
  return frontMatter.join("\n");
}
