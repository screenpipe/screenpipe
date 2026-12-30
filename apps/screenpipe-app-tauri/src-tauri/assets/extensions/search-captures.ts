// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import { SEARCH_BATCH, aroundMatch, messageAuthor, messageText, senderEvidence } from "./message-evidence";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

type Scope = {
  screenOnly: boolean;
  app: string | null;
  domain: string | null;
  start: string | null;
  end: string | null;
};
type SearchArgs = {
  kind: "screen" | "audio" | "messages";
  query?: string;
  start_time?: string;
  end_time?: string;
};
type CaptureRow = {
  type: "OCR" | "Audio" | "Parsed";
  content: Record<string, unknown>;
};

const MAX_CALLS = 8;
const DEFAULT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

function readScope(prompt: string): Scope | undefined {
  try {
    const { scope } = JSON.parse(prompt);
    if (!scope || typeof scope.screenOnly !== "boolean") return;
    for (const key of ["app", "domain", "start", "end"] as const) {
      if (scope[key] !== null && typeof scope[key] !== "string") return;
    }
    if ((scope.start && !Number.isFinite(Date.parse(scope.start)))
      || (scope.end && !Number.isFinite(Date.parse(scope.end)))) return;
    return scope;
  } catch {
    return;
  }
}

function matchesScope(row: CaptureRow, args: SearchArgs, scope: Scope, start: number, end: number): boolean {
  const timestamp = Date.parse(String(row.content.timestamp ?? ""));
  if (!Number.isFinite(timestamp) || timestamp < start || timestamp > end) return false;
  if (args.kind === "audio") return row.type === "Audio" && Number.isSafeInteger(row.content.chunk_id);
  if (row.type !== (args.kind === "messages" ? "Parsed" : "OCR") || !Number.isSafeInteger(row.content.frame_id)) return false;
  if (scope.app && row.content.app_name !== scope.app) return false;
  if (!scope.domain) return true;
  try {
    return new URL(String(row.content.browser_url)).hostname.replace(/^www\./, "") === scope.domain;
  } catch {
    return false;
  }
}

export default function searchCaptures(pi: ExtensionAPI) {
  const api = process.env.SCREENPIPE_LOCAL_API_URL;
  const key = process.env.SCREENPIPE_LOCAL_API_KEY;
  const knownRefs = new Map<string, string>();
  let scope: Scope | undefined;
  let calls = 0;
  let offset = 0;
  let asOf = Date.now();
  let author: string | undefined;
  pi.on("before_agent_start", (event) => { if (!scope) {
    scope = readScope(event.prompt);
    if (scope) {
      const input = JSON.parse(event.prompt);
      author = messageAuthor(input.query ?? "");
      if (Number.isSafeInteger(input.offset) && input.offset > 0) offset = input.offset;
      if (Number.isFinite(input.asOf)) asOf = Math.min(input.asOf, asOf);
    }
  } });
  pi.registerTool({
    name: "search_captures",
    label: "Search captures",
    description: "Find recorded screen text, messages with authors, or audio transcripts on this device. Keywords are literal. Try one term at a time, vary it after misses, or omit query to browse a relevant time window. The times, if supplied, must be ISO 8601. Keywords search all available history. Browsing defaults to seven days. Each result has a ref you can cite. The user's selected filters are enforced automatically.",
    parameters: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["screen", "audio", "messages"] },
        query: { type: "string" },
        start_time: { type: "string", description: "Optional ISO 8601 lower bound" },
        end_time: { type: "string", description: "Optional ISO 8601 upper bound" },
      },
      required: ["kind"], additionalProperties: false,
    } as any,
    async execute(_id: string, args: SearchArgs, signal?: AbortSignal) {
      const respond = (text: string) => ({ content: [{ type: "text" as const, text }], details: { hits: [] } });
      if (!scope || !api) throw new Error("Capture search scope is unavailable");
      if (calls >= MAX_CALLS) return respond("Search budget reached. Use the references already returned.");
      calls += 1;
      if (args.kind !== "screen" && args.kind !== "audio" && args.kind !== "messages") return respond("Choose messages, screen or audio.");
      if (args.kind === "audio" && (scope.screenOnly || scope.app || scope.domain)) {
        return respond("The selected filters limit this search to screen captures.");
      }
      const query = author || args.query?.trim().slice(0, 160);
      const now = asOf;
      const end = Math.min(args.end_time ? Date.parse(args.end_time) : scope.end ? Date.parse(scope.end) : now,
        scope.end ? Date.parse(scope.end) : now);
      const start = Math.max(args.start_time ? Date.parse(args.start_time) : scope.start ? Date.parse(scope.start) : query ? 0 : end - DEFAULT_WINDOW_MS,
        scope.start ? Date.parse(scope.start) : 0);
      if (!Number.isFinite(start) || !Number.isFinite(end) || start > end) {
        return respond("That time window falls outside the selected filters or has invalid timestamps.");
      }
      const params = new URLSearchParams({
        content_type: args.kind === "screen" ? "ocr" : args.kind === "messages" ? "parsed" : "audio",
        start_time: new Date(start).toISOString(),
        end_time: new Date(end).toISOString(),
        limit: String(SEARCH_BATCH), offset: String(offset),
        max_content_length: query ? "0" : "480",
      });
      if (query) params.set("q", query);
      if (scope.app) params.set("app_name", scope.app);
      if (scope.domain) params.set("browser_url", scope.domain);
      const checkedConversation = Boolean(author && args.kind === "screen");
      if (author && checkedConversation) params.set("window_name", author);
      const request = () => fetch(`${api.replace(/\/$/, "")}/search?${params}`, {
        signal, redirect: "error", headers: key ? { Authorization: `Bearer ${key}` } : {},
      });
      let response = await request();
      if (response.status === 503 && !signal?.aborted) {
        await new Promise(resolve => setTimeout(resolve, 1000));
        signal?.throwIfAborted();
        response = await request();
      }
      if (!response.ok) throw new Error(`Capture search returned ${response.status}`);
      let { data } = await response.json() as { data: CaptureRow[] };
      if (author && checkedConversation && !data.some(row => row?.content && matchesScope(row, args, scope!, start, end)
          && senderEvidence(String(row.content.text ?? ""), String(row.content.window_name ?? ""), author!, String(row.content.app_name ?? "")))) {
        params.delete("window_name");
        const broader = await request();
        if (!broader.ok) throw new Error("Screen search unavailable");
        data = (await broader.json() as { data: CaptureRow[] }).data;
      }
      const visible: unknown[] = [];
      const hits: Array<{ ref: string; row: CaptureRow }> = [];
      const seen = new Map<string, number>();
      for (const row of data) {
        if (!row?.content || !matchesScope(row, args, scope, start, end)) continue;
        const c = row.content;
        let text = row.type === "Audio" ? c.transcription : c.text;
        if (row.type === "Parsed") text = messageText(Array.isArray(c.items) ? c.items : [], author);
        if (typeof text !== "string" || !text.trim()) continue;
        if (author && row.type === "OCR") text = senderEvidence(text, String(c.window_name ?? ""), author, String(c.app_name ?? ""));
        if (!text || (author && row.type === "Audio")) continue;
        const snippet = aroundMatch(text, query);
        // Conversation titles can stay identical for months. Collapse bursts only.
        const at = Date.parse(String(c.timestamp));
        const key = JSON.stringify([c.app_name, snippet]);
        const previous = seen.get(key);
        if (previous !== undefined && Math.abs(previous - at) <= 10_000) continue;
        seen.set(key, at);
        const identity = row.type !== "Audio" ? `screen:${c.frame_id}` : `audio:${c.chunk_id}:${c.start_time ?? 0}`;
        const ref = knownRefs.get(identity) ?? String(knownRefs.size + 1);
        knownRefs.set(identity, ref);
        hits.push({ ref, row: row.type === "Audio"
          ? { type: "Audio", content: { ...c, transcription: snippet } }
          : { type: "OCR", content: { frame_id: c.frame_id, timestamp: c.timestamp,
            app_name: c.app_name, window_name: c.window_name, browser_url: c.browser_url, text: snippet } } });
        // Pi forwards content to Auto. Details are only used by the local UI.
        visible.push({ ref, kind: args.kind, at: c.timestamp, app: row.type !== "Audio" ? c.app_name : undefined,
          text: snippet.slice(0, 320) });
      }
      return {
        content: [{ type: "text" as const, text: JSON.stringify({
          results: visible, start: params.get("start_time"), end: params.get("end_time"),
          ...(!visible.length && query && { hint: "No literal matches. Try one different term, or omit query and inspect a relevant time window." }),
        }) }],
        details: { hits, searched: true, checkedConversation, hasMore: data.length >= SEARCH_BATCH },
      };
    },
  });
}
