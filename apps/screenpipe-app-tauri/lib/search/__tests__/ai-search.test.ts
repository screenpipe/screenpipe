// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import { beforeEach, describe, expect, it, vi } from "vitest";
import { findSearchMoments, momentSearchTerms, searchWithScreenpipeAuto } from "../ai-search";

const { localFetch, runAgent } = vi.hoisted(() => ({ localFetch: vi.fn(), runAgent: vi.fn() }));
vi.mock("@/lib/api", () => ({ localFetch }));
vi.mock("@/lib/workflows/agent-runner", () => ({ runWorkflowAgent: runAgent }));

const timestamp = "2026-11-30T18:42:00.000Z";
const scope = { screenOnly: false, app: null, domain: null, date: null };
const screen = { type: "OCR", content: {
  frame_id: 42, timestamp, text: "Export moved to the toolbar.", app_name: "Linear",
  window_name: "Design review", browser_url: "https://linear.app/screenpipe",
} };
const audio = { type: "Audio", content: {
  chunk_id: 15, timestamp, transcription: "Place Export next to Filters.", file_path: "/local/only.mp4",
  device_name: "System audio", start_time: 2, end_time: 4,
} };
const signal = () => new AbortController().signal;

describe("desktop moment search", () => {
  beforeEach(() => { localFetch.mockReset(); runAgent.mockReset(); });

  it("extracts a bounded set of terms, including Unicode", () => {
    expect(momentSearchTerms("Where did we put the Export export button?")).toEqual(["put", "export", "button"]);
    expect(momentSearchTerms("请找导出按钮")).toEqual(["请找导出按钮"]);
    expect(momentSearchTerms("?!")).toEqual([]);
  });

  it("collects and deduplicates exact frame IDs and uses the audio segment timestamp", async () => {
    localFetch.mockImplementation(async (url: string) => {
      const params = new URL(url, "http://localhost").searchParams;
      return Response.json({ data: params.get("content_type") === "ocr" ? [screen] : [
        audio, { ...audio, content: { ...audio.content, chunk_id: -16, source: "live", file_path: "live://meeting/1/transcript/16", start_time: 6, end_time: 7 } },
      ] });
    });
    const result = await findSearchMoments("export button", scope, signal());
    expect(result.moments.map(({ id, timestamp }) => [id, timestamp])).toEqual([
      ["screen-42", timestamp], ["audio-15-2", "2026-11-30T18:42:02.000Z"], ["audio--16-6", timestamp],
    ]);
    expect(localFetch).toHaveBeenCalledTimes(4);
  });

  it("carries filters and keeps audio outside app-filtered searches", async () => {
    localFetch.mockResolvedValue(Response.json({ data: [screen, audio, {
      ...screen, content: { ...screen.content, frame_id: 43, browser_url: "https://linear.app.example/" },
    }] }));
    const result = await findSearchMoments("export", { ...scope, app: "Linear", domain: "linear.app", date: "2026-11-30" }, signal());
    expect(result.moments.map(({ id }) => id)).toEqual(["screen-42"]);
    expect(localFetch).toHaveBeenCalledWith(expect.stringContaining("content_type=ocr"), expect.anything());
    expect(localFetch).toHaveBeenCalledWith(expect.stringContaining("app_name=Linear"), expect.anything());
    expect(localFetch).toHaveBeenCalledWith(expect.stringContaining("start_time="), expect.anything());
  });

  it("keeps successful results when one source is unavailable", async () => {
    localFetch.mockResolvedValueOnce(Response.json({ data: [screen] })).mockRejectedValueOnce(new Error("offline"));
    const result = await findSearchMoments("export", scope, signal());
    expect(result.partial).toBe(true);
    expect(result.moments.map(({ id }) => id)).toEqual(["screen-42"]);
  });

  const toolResult = (hits: unknown[], options: { toolName?: string; isError?: boolean } = {}) => ({
    type: "tool_execution_end", toolName: "search_captures",
    result: { details: { hits, searched: true } }, ...options,
  });

  it("answers a daily recap with local-day evidence without backfilling more searches", async () => {
    const at = new Date();
    runAgent.mockImplementation(async ({ onEvent }) => {
      const event = toolResult([{ ref: "1", row: { ...screen, content: { ...screen.content, timestamp: at.toISOString() } } }]);
      onEvent({ ...event, result: { details: { ...event.result.details, hasMore: true } } });
      return '{"answer":"You reviewed the export toolbar in Linear.","refs":["1"]}';
    });
    const result = await searchWithScreenpipeAuto("what did i work on today?", scope, signal(), vi.fn());
    expect(result.answer).toBe("You reviewed the export toolbar in Linear.");
    expect(result.moments[0].id).toBe("screen-42");
    expect(runAgent).toHaveBeenCalledTimes(1);
    const launch = runAgent.mock.calls[0][0];
    expect(JSON.parse(launch.prompt).scope.start).toBe(new Date(at.setHours(0,0,0,0)).toISOString());
    expect(launch.config.systemPrompt).toContain("omit query");
  });

  it("preserves a selected date and app when the question says today", async () => {
    runAgent.mockImplementation(async ({ onEvent }) => {
      onEvent(toolResult([]));
      return '{"answer":"Unsupported","refs":[]}';
    });
    const filters = { ...scope, app: "Linear", date: "2026-11-30" };
    const result = await searchWithScreenpipeAuto("What did I work on today?", filters, signal(), vi.fn());
    expect(result.answer).toBeUndefined();
    expect(JSON.parse(runAgent.mock.calls[0][0].prompt).scope).toMatchObject({
      app: "Linear",
      start: new Date("2026-11-30T00:00:00").toISOString(),
      end: new Date("2026-11-30T23:59:59.999").toISOString(),
    });
  });

  it("never shows a generated answer without valid references", async () => {
    runAgent.mockImplementation(async ({ onEvent }) => {
      onEvent(toolResult([{ ref: "1", row: screen }]));
      return '{"answer":"Unverified claim","refs":["1","missing"]}';
    });
    const result = await searchWithScreenpipeAuto("Where is export?", scope, signal(), vi.fn());
    expect(result.answer).toBeUndefined();
    expect(result.moments).toHaveLength(1);
  });

  it("uses Auto and opens only references from its capture search tool", async () => {
    runAgent.mockImplementation(async ({ onEvent }) => {
      onEvent(toolResult([{ ref: "other-tool", row: screen }], { toolName: "read" }));
      onEvent(toolResult([{ ref: "errored", row: screen }], { isError: true }));
      onEvent(toolResult([{ ref: "1", row: screen }, { ref: "2", row: audio }]));
      return '{"refs":["other-tool","errored","2","2","missing","1"]}';
    });
    const onHits = vi.fn();
    const result = await searchWithScreenpipeAuto("Where did we settle on export?", scope, signal(), onHits);
    expect(result.phase).toBe("complete");
    expect(result.moments.map(moment => moment.id)).toEqual(["audio-15-2", "screen-42"]);
    expect(onHits).toHaveBeenCalledTimes(1);
    const launch = runAgent.mock.calls[0][0];
    expect(launch).toMatchObject({
      name: "search", config: { provider: "screenpipe-cloud", model: "auto", allowedTools: ["search_captures"] },
    });
    expect(JSON.parse(launch.prompt)).toMatchObject({
      query: "Where did we settle on export?",
      scope: { screenOnly: false, app: null, domain: null, start: null, end: null },
    });
    expect(localFetch).not.toHaveBeenCalled();
  });

  it("passes bounded filters to Pi and discards out-of-scope hits", async () => {
    runAgent.mockImplementation(async ({ onEvent }) => {
      onEvent(toolResult([{ ref: "1", row: screen }, { ref: "2", row: audio }]));
      return '{"refs":["1","2"]}';
    });
    const scoped = { ...scope, app: "Linear", domain: "linear.app", date: "2026-11-30" };
    const result = await searchWithScreenpipeAuto("export", scoped, signal(), vi.fn());
    expect(result.moments.map(moment => moment.id)).toEqual(["screen-42"]);
    expect(JSON.parse(runAgent.mock.calls[0][0].prompt).scope).toEqual({
      app: "Linear", domain: "linear.app", screenOnly: false,
      start: new Date("2026-11-30T00:00:00").toISOString(),
      end: new Date("2026-11-30T23:59:59.999").toISOString(),
    });
  });

  it.each(["credits_exhausted", "offline", "sign in"])("uses related matches when Auto fails (%s)", async error => {
    runAgent.mockRejectedValue(new Error(error));
    localFetch.mockResolvedValueOnce(Response.json({ data: [screen] })).mockResolvedValueOnce(Response.json({ data: [audio] }));
    const result = await searchWithScreenpipeAuto("export", scope, signal(), vi.fn());
    expect(result).toMatchObject({ phase: "fallback", quotaReached: error === "credits_exhausted" });
    expect(result.moments.map(moment => moment.id)).toEqual(["screen-42", "audio-15-2"]);
  });

  it.each(['{"refs":["invented"]}', "plain answer"])("keeps verified hits after a bad answer (%s)", async output => {
    runAgent.mockImplementation(async ({ onEvent }) => {
      onEvent(toolResult([{ ref: "1", row: screen }]));
      return output;
    });
    const result = await searchWithScreenpipeAuto("export", scope, signal(), vi.fn());
    expect(result.phase).toBe("fallback");
    expect(result.moments.map(moment => moment.id)).toEqual(["screen-42"]);
    expect(localFetch).not.toHaveBeenCalled();
  });

  it("distinguishes verified no-results from replies without a search", async () => {
    runAgent.mockImplementationOnce(async ({ onEvent }) => {
      onEvent(toolResult([]));
      return '{"refs":[]}';
    }).mockResolvedValueOnce('{"refs":[]}');
    await expect(searchWithScreenpipeAuto("export", scope, signal(), vi.fn())).resolves.toEqual({ phase: "complete", moments: [] });
    localFetch.mockResolvedValueOnce(Response.json({ data: [screen] })).mockResolvedValueOnce(Response.json({ data: [] }));
    await expect(searchWithScreenpipeAuto("export", scope, signal(), vi.fn())).resolves.toMatchObject({ phase: "fallback" });
  });

  it("drops late tool events and skips fallback when cancelled", async () => {
    const controller = new AbortController();
    const onHits = vi.fn();
    runAgent.mockImplementation(async ({ onEvent }) => {
      controller.abort(new Error("cancelled"));
      onEvent(toolResult([{ ref: "1", row: screen }]));
      return '{"refs":["1"]}';
    });
    await expect(searchWithScreenpipeAuto("export", scope, controller.signal, onHits)).rejects.toThrow("cancelled");
    expect(onHits).not.toHaveBeenCalled();
    expect(localFetch).not.toHaveBeenCalled();
  });
});

describe("message evidence", () => {
  beforeEach(() => { localFetch.mockReset(); runAgent.mockReset(); });
  const unrelated = { ...screen, content: { ...screen.content, text: "Messages · Shruti · #general · Hello team", app_name: "Slack" } };
  const direct = { ...screen, content: { ...screen.content, frame_id: 44, app_name: "Slack", text: "Shruti  4:10 PM  Let's meet on Monday." } };
  const parsed = { type: "Parsed", content: { ...screen.content, frame_id: 45, items: [
    { kind: "message", actor: "Alex", body: "Ask Shruti" },
    { kind: "message", actor: "Shruti Shah", body: "See you on Monday." },
  ] } };

  it("uses the author on fallback, even when only one source succeeds", async () => {
    runAgent.mockRejectedValue(new Error("offline"));
    localFetch.mockImplementation(async url => {
      expect(new URL(url, "http://localhost").searchParams.get("q")).toBe("shruti");
      if (url.includes("content_type=parsed")) return Response.json({ data: [parsed] });
      throw new Error("busy");
    });
    const result = await searchWithScreenpipeAuto("messages of shruti", scope, signal(), vi.fn());
    expect(result.moments.map(m => m.excerpt)).toEqual(["Shruti Shah: See you on Monday."]);
    expect(result.partial).toBe(true);
  });

  it("rejects sidebar names, repeated frames and unrelated citations even during streaming", async () => {
    const onHits = vi.fn(), activity = vi.fn();
    runAgent.mockImplementation(async ({ onEvent }) => {
      onEvent({ type: "tool_execution_start", toolName: "search_captures", args: { kind: "screen", query: "Shruti" } });
      onEvent({ type: "tool_execution_end", toolName: "search_captures", result: { details: {
        searched: true, hits: [unrelated, direct, { ...direct, content: { ...direct.content, frame_id: 46 } }, audio]
          .map((row, i) => ({ row, ref: String(i) })),
      } } });
      return '{"refs":["0","1","2","3"]}';
    });
    const result = await searchWithScreenpipeAuto("messages from Shruti", scope, signal(), onHits, activity);
    expect(activity.mock.calls[0][0]).toContain("Shruti");
    expect(onHits.mock.calls[0][0].map((m: {id:string}) => m.id)).toEqual(["screen-44"]);
    expect(result.moments.map(m => m.id)).toEqual(["screen-44"]);
  });
});

it("looks for a matching Messages conversation even when the agent checked only parsed messages", async () => {
  runAgent.mockImplementation(async ({ onEvent }) => {
    onEvent({ type: "tool_execution_end", toolName: "search_captures",
      result: { details: { searched: true, hits: [] } } });
    return '{"refs":[]}';
  });
  localFetch.mockImplementation(async url => Response.json({
    data: url.includes("window_name=shruti") ? [1, 2].map(frame_id => ({
      type: "OCR", content: { ...screen.content, frame_id, app_name: "Messages",
        window_name: "Shruti Shah", text: "Other contacts and recent chats" },
    })) : [],
  }));
  const result = await searchWithScreenpipeAuto("messages of Shruti", scope, signal(), vi.fn());
  expect(result.moments.map(m => m.excerpt)).toEqual(["Shruti Shah"]);
});

it("fills nine slots from a cited conversation and continues without repeating the first page", async () => {
  const calls: number[] = [];
  runAgent.mockImplementation(async ({ onEvent, prompt }) => {
    const offset = JSON.parse(prompt).offset ?? 0;
    calls.push(offset);
    const hits = Array.from({ length: offset ? 6 : 12 }, (_, i) => ({
      ref: String(i + 1), row: { type: "OCR", content: { ...screen.content, frame_id: offset + i + 1,
        timestamp: new Date(Date.parse(timestamp) - (offset + i) * 15000).toISOString(),
        app_name: "Messages", window_name: "Shruti Shah", text: "Shruti Shah" } },
    }));
    onEvent({ type: "tool_execution_end", toolName: "search_captures",
      result: { details: { searched: true, checkedConversation: true, hasMore: !offset, hits } } });
    return '{"refs":["1"]}';
  });
  const first = await searchWithScreenpipeAuto("messages of Shruti", scope, signal(), vi.fn());
  expect(first.moments).toHaveLength(9);
  const next = await searchWithScreenpipeAuto("messages of Shruti", scope, signal(), vi.fn(), undefined, first);
  expect(calls).toEqual([0, 24]);
  expect(next.moments).toHaveLength(18);
  expect(new Set(next.moments.map(m => m.id)).size).toBe(18);
  expect(next.more).toBeUndefined();
});

it("backfills sparse results and serves the next nine from verified overflow", async () => {
  runAgent.mockReset();
  runAgent.mockImplementation(async ({ onEvent, prompt }) => {
    const { offset } = JSON.parse(prompt);
    const hits = Array.from({ length: offset ? 15 : 3 }, (_, i) => ({
      ref: String(i + 1), row: { ...screen, content: { ...screen.content,
        frame_id: offset + i + 1, text: "Export option " + (offset + i) } },
    }));
    onEvent({ type: "tool_execution_end", toolName: "search_captures",
      result: { details: { searched: true, hasMore: !offset, hits } } });
    return JSON.stringify({ refs: hits.map(hit => hit.ref) });
  });
  const first = await searchWithScreenpipeAuto("export", scope, signal(), vi.fn());
  expect(first.moments).toHaveLength(9);
  expect(runAgent).toHaveBeenCalledTimes(2);
  const next = await searchWithScreenpipeAuto("export", scope, signal(), vi.fn(), undefined, first);
  expect(next.moments).toHaveLength(18);
  expect(runAgent).toHaveBeenCalledTimes(2);
  expect(next.more).toBeUndefined();
});
