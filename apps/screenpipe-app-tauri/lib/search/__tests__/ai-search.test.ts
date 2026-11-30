// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import { beforeEach, describe, expect, it, vi } from "vitest";
import { findSearchMoments, localSearchModelEndpoint, momentSearchTerms, rankSearchMoments, type SearchMoment } from "../ai-search";

const { localFetch, modelFetch } = vi.hoisted(() => ({ localFetch: vi.fn(), modelFetch: vi.fn() }));
vi.mock("@/lib/api", () => ({ localFetch }));
vi.mock("@/lib/http/tauri-fetch", () => ({ tauriFetchWithDeadline: modelFetch }));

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
  beforeEach(() => { localFetch.mockReset(); modelFetch.mockReset(); });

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

  it("keeps excerpts on loopback, limits model input to evidence, and validates ranked IDs", async () => {
    const preset = { url: "http://127.0.0.1:11434/v1", model: "local-model" };
    expect(localSearchModelEndpoint(preset)).toBe("http://127.0.0.1:11434/v1/chat/completions");
    for (const url of ["https://example.com/v1", "http://192.168.1.10/v1", "http://localhost@elsewhere.test/v1"]) {
      await expect(rankSearchMoments("export", [], { ...preset, url }, signal())).rejects.toThrow();
    }
    expect(modelFetch).not.toHaveBeenCalled();
    const moments: SearchMoment[] = [{ id: "audio-15-2", kind: "audio", filePath: "/local/only.mp4", start: 2,
      timestamp, source: "Private microphone name", title: "Audio clip", excerpt: "Place Export next to Filters." }];
    modelFetch.mockResolvedValue(Response.json({ choices: [{ message: {
      content: JSON.stringify({ ids: ["odd-id", moments[0].id, moments[0].id] }),
    } }] }));
    await expect(rankSearchMoments("export", moments, preset, signal())).resolves.toEqual(moments);
    const [endpoint, init] = modelFetch.mock.calls[0];
    expect(endpoint).toBe(localSearchModelEndpoint(preset));
    expect(init.maxRedirections).toBe(0);
    expect(init.body).not.toContain("/local/only.mp4");
    expect(init.body).not.toContain("Private microphone name");
  });
});
