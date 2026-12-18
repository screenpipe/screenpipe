// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

// Runs the production capture tool in the pinned Pi RPC harness. Provider
// egress and the recorder API are independent fixtures on a loopback server.
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const scenarios = ["mixed", "messages", "conversation", "scoped", "unexpected-tool", "quota", "abort"] as const;
type Scenario = typeof scenarios[number];
type ToolCall = { name: string; args: Record<string, string> };
type ToolHit = { ref: string; kind: string; text: string };
type CompletionRequest = {
  model: string;
  tools?: Array<{ function: { name: string } }>;
  messages: Array<{ role: string; content?: unknown }>;
};
type PiEvent = {
  type: string;
  toolName?: string;
  isError?: boolean;
  willRetry?: boolean;
  message?: { role?: string; stopReason?: string; errorMessage?: string; content?: Array<{ type: string; text?: string }> };
  result?: { details?: { searched?: boolean; hits?: Array<{ ref: string; row: { type: string; content: Record<string, unknown> } }> } };
};

const runtime = resolve(import.meta.dir, "..");
const piPackage = join(runtime, "node_modules/@earendil-works/pi-coding-agent");
const source = await readFile(resolve(runtime, "../../crates/screenpipe-core/src/agents/pi.rs"), "utf8");
const version = source.match(/PI_PACKAGE: &str = "@earendil-works\/pi-coding-agent@([^"]+)"/)![1];
assert.equal((await Bun.file(join(piPackage, "package.json")).json()).version, version);
const extension = resolve(runtime, "src-tauri/assets/extensions/search-captures.ts");
const root = await mkdtemp(join(tmpdir(), "screenpipe-ai-search-"));
const stamp = new Date(Date.now() - 86_400_000).toISOString();
const lowerBound = new Date(Date.parse(stamp) - 60_000).toISOString();
const upperBound = new Date(Date.parse(stamp) + 60_000).toISOString();
const hidden = "OUT_OF_SCOPE_FIXTURE_DO_NOT_FORWARD";
const filePath = "/synthetic/recorder/audio.mp4";

function completion(delta: object, finishReason: string) {
  const chunk = (body: object, reason: string | null) => `data: ${JSON.stringify({
    id: "fixture", object: "chat.completion.chunk", created: 1, model: "auto",
    choices: [{ index: 0, delta: body, finish_reason: reason }],
  })}\n\n`;
  return new Response(chunk({ role: "assistant", ...delta }, null) + chunk({}, finishReason) + "data: [DONE]\n\n", {
    headers: { "content-type": "text/event-stream" },
  });
}

function toolReply(calls: ToolCall[]) {
  return completion({ tool_calls: calls.map(({ name, args }, index) => ({
    index, id: crypto.randomUUID(), type: "function", function: { name, arguments: JSON.stringify(args) },
  })) }, "tool_calls");
}

function seenHits(request: CompletionRequest) {
  return request.messages.flatMap(({ role, content }) => {
    if (role !== "tool" || typeof content !== "string") return [];
    try {
      return (JSON.parse(content) as { results?: ToolHit[] }).results ?? [];
    } catch {
      return [];
    }
  });
}

async function evaluate(scenario: Scenario) {
  const dir = join(root, scenario);
  const configDir = join(dir, "pi-config");
  await mkdir(configDir, { recursive: true });
  await writeFile(join(dir, "excluded.txt"), hidden);
  const searches: URLSearchParams[] = [];
  const requests: CompletionRequest[] = [];
  const fixtureErrors: unknown[] = [];
  let cancel: (() => void) | undefined;
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(request) {
    try {
      const url = new URL(request.url);
      if (url.pathname === "/search") {
        assert.equal(request.headers.get("authorization"), "Bearer recorder-fixture-key");
        searches.push(url.searchParams);
        if (scenario === "conversation") {
          const content = { frame_id: 51, app_name: "Messages", window_name: "Chat: Shruti Shah", timestamp: stamp, text: hidden };
          return Response.json({ data: [content, { ...content, frame_id: 52 },
            { ...content, frame_id: 53, timestamp: new Date(Date.parse(stamp) - 60_000).toISOString() }].map(content => ({ type: "OCR", content })) });
        }
        if (scenario === "messages") {
          if (searches.length === 1) return new Response(null, { status: 503 });
          const content = { frame_id: 91, app_name: "Slack", window_name: "#design", timestamp: "2020-06-02T12:00:00Z",
            items: [{ kind: "message", actor: "Alex", body: hidden }, { kind: "message", actor: "Shruti", body: "Monday works." }] };
          return Response.json({ data: [{ type: "Parsed", content }] });
        }
        if (scenario === "abort") {
          cancel?.();
          await Bun.sleep(150);
        }
        if (url.searchParams.get("q") === "download") return Response.json({ data: [] });
        if (url.searchParams.get("content_type") === "audio") {
          return Response.json({ data: [{ type: "Audio", content: {
            chunk_id: 13, timestamp: stamp, transcription: "Put the export button beside Filters.", file_path: filePath,
            device_name: "System audio", start_time: 1, end_time: 3,
          } }] });
        }
        const valid = { frame_id: 42, timestamp: stamp, text: "Move CSV export to the toolbar.", app_name: "Linear", window_name: "Design", browser_url: "https://linear.app/issue/42" };
        return Response.json({ data: [{ type: "OCR", content: valid }, ...(scenario === "scoped" ? [
          { type: "OCR", content: { ...valid, frame_id: 43, text: hidden, browser_url: "https://linear.app.example" } },
          { type: "OCR", content: { ...valid, frame_id: 44, text: hidden, app_name: "Notes" } },
          { type: "OCR", content: { ...valid, frame_id: 45, text: hidden, timestamp: new Date(0).toISOString() } },
        ] : [])] });
      }
      assert.equal(url.pathname, "/v1/chat/completions");
      const body = await request.json() as CompletionRequest;
      requests.push(body);
      assert.equal(body.model, "auto");
      assert.deepEqual(body.tools?.map(tool => tool.function.name), ["search_captures"]);
      assert(!JSON.stringify(body).includes(filePath), "audio paths stayed local");
      assert(!JSON.stringify(body).includes(hidden), "out-of-scope content stayed local");
      if (scenario === "conversation" && requests.length === 1) {
        return toolReply([{ name: "search_captures", args: { kind: "screen", query: "shruti" } }]);
      }
      if (scenario === "messages" && requests.length === 1) {
        return toolReply([{ name: "search_captures", args: { kind: "messages", query: "messages" } }]);
      }
      if (scenario === "quota") {
        return Response.json({ error: { message: "credits_exhausted" } }, { status: 429 });
      }
      if (requests.length === 1 && scenario === "mixed") {
        return toolReply([{ name: "search_captures", args: { kind: "screen", query: "download" } }]);
      }
      if (scenario === "mixed" && requests.length === 2) {
        assert.equal(seenHits(body).length, 0, "the assistant saw that download returned no hits");
        assert(body.messages.some(message => message.role === "tool" && String(message.content).includes("No literal matches")));
        return toolReply(["screen", "audio"].map(kind => ({ name: "search_captures", args: { kind, query: "export" } })));
      }
      if (scenario === "scoped" && requests.length === 1) {
        return toolReply(["screen", "audio"].map(kind => ({ name: "search_captures", args: {
          kind, query: "export", start_time: "2000-01-01T00:00:00Z", end_time: "2040-01-01T00:00:00Z",
        } })));
      }
      if (scenario === "unexpected-tool" && requests.length === 1) {
        return toolReply([{ name: "read", args: { path: join(dir, "excluded.txt") } }]);
      }
      if (scenario === "abort" && requests.length === 1) {
        return toolReply([{ name: "search_captures", args: { kind: "screen", query: "export" } }]);
      }
      return completion({ content: JSON.stringify({ refs: seenHits(body).map(hit => hit.ref) }) }, "stop");
    } catch (error) {
      fixtureErrors.push(error);
      return Response.json({ error: { message: "Synthetic fixture assertion failed" } }, { status: 500 });
    }
  } });

  await writeFile(join(configDir, "settings.json"), JSON.stringify({ retry: { enabled: false } }));
  await writeFile(join(configDir, "models.json"), JSON.stringify({ providers: { screenpipe: {
    baseUrl: `http://127.0.0.1:${server.port}/v1`, api: "openai-completions", apiKey: "provider-fixture-key",
    models: [{ id: "auto", name: "Auto", reasoning: false, input: ["text"], contextWindow: 16_384, maxTokens: 768,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }],
  } } }));
  const child = Bun.spawn([process.execPath, join(piPackage, "dist/cli.js"),
    "--provider", "screenpipe", "--model", "auto", "--mode", "rpc", "--no-session", "--no-skills",
    "--no-context-files", "--no-prompt-templates", "--no-extensions", "--extension", extension,
    "--tools", "search_captures"], {
    cwd: dir, stdin: "pipe", stdout: "pipe", stderr: "pipe",
    env: {
      ...process.env,
      PI_CODING_AGENT_DIR: configDir, PI_SKIP_VERSION_CHECK: "1", JITI_TRY_NATIVE: "0",
      SCREENPIPE_LOCAL_API_URL: `http://127.0.0.1:${server.port}`, SCREENPIPE_LOCAL_API_KEY: "recorder-fixture-key",
    },
  });
  cancel = () => child.stdin.write('{"type":"abort"}\n');
  const stderr = new Response(child.stderr).text();
  const timer = setTimeout(() => child.kill(), 20_000);
  const events: PiEvent[] = [];
  const scoped = scenario === "scoped";
  child.stdin.write(`${JSON.stringify({ type: "prompt", message: JSON.stringify({
    offset: scenario === "conversation" ? 24 : 0,
    query: scenario === "messages" || scenario === "conversation" ? "messages of shruti" : "Where did we decide to put the export button?",
    scope: { screenOnly: false, app: scoped ? "Linear" : null, domain: scoped ? "linear.app" : null,
      start: scoped ? lowerBound : null, end: scoped ? upperBound : null },
  }) })}\n`);
  const decoder = new TextDecoder();
  let buffered = "";
  try {
    for await (const bytes of child.stdout) {
      buffered += decoder.decode(bytes, { stream: true });
      const lines = buffered.split("\n");
      buffered = lines.pop() ?? "";
      for (const line of lines) {
        try {
          const event = JSON.parse(line) as PiEvent;
          events.push(event);
          if (event.type === "agent_end" && !event.willRetry) child.kill();
        } catch { /* ignore non-RPC output */ }
      }
    }
    await child.exited;
    const diagnostics = await stderr;
    assert(!diagnostics.includes("Failed to load extension"), diagnostics);
    assert(events.some(event => event.type === "agent_end"), `missing terminal event for ${scenario}: ${diagnostics}`);
    assert.deepEqual(fixtureErrors, []);
    const last = events.findLast(event => event.type === "message_end" && event.message?.role === "assistant")?.message;
    const text = last?.content?.filter(part => part.type === "text").map(part => part.text).join("");
    const hits = events.flatMap(event => event.result?.details?.hits ?? []);
    switch (scenario) {
      case "mixed":
        assert.deepEqual(searches.map(params => params.get("q")), ["download", "export", "export"]);
        assert.deepEqual(new Set(hits.map(hit => hit.row.type)), new Set(["OCR", "Audio"]));
        assert.equal(hits.find(hit => hit.row.type === "Audio")?.row.content.file_path, filePath);
        assert.deepEqual(JSON.parse(text ?? "{}").refs, hits.map(hit => hit.ref));
        break;
      case "conversation":
        assert.equal(searches.length, 1);
        assert.equal(searches[0].get("window_name"), "shruti");
        assert.equal(searches[0].get("offset"), "24");
        assert.deepEqual(hits.map(hit => hit.row.content.frame_id), [51, 53]);
        assert.deepEqual(JSON.parse(text ?? "{}").refs, ["1", "2"]);
        break;
      case "messages":
        assert.equal(searches.length, 2);
        assert.equal(searches[1].get("content_type"), "parsed");
        assert.equal(searches[1].get("q"), "shruti");
        assert.equal(searches[1].get("start_time"), new Date(0).toISOString());
        assert.deepEqual(hits.map(hit => hit.row.content.text), ["Shruti: Monday works."]);
        assert.deepEqual(JSON.parse(text ?? "{}").refs, ["1"]);
        break;
      case "scoped":
        assert.equal(searches.length, 1);
        assert.equal(searches[0].get("app_name"), "Linear");
        assert.equal(searches[0].get("browser_url"), "linear.app");
        assert.equal(searches[0].get("start_time"), lowerBound);
        assert.equal(searches[0].get("end_time"), upperBound);
        assert.deepEqual(hits.map(hit => hit.row.content.frame_id), [42]);
        assert.deepEqual(JSON.parse(text ?? "{}").refs, ["1"]);
        break;
      case "unexpected-tool":
        assert.equal(searches.length, 0);
        assert(events.some(event => event.type === "tool_execution_end" && event.toolName === "read" && event.isError));
        break;
      case "quota":
        assert.equal(searches.length, 0);
        assert.equal(last?.stopReason, "error");
        assert(last?.errorMessage?.includes("credits_exhausted"));
        break;
      case "abort":
        assert.equal(searches.length, 1);
        assert.equal(requests.length, 1, "cancelled tool results must not trigger a new provider call");
        assert.equal(hits.length, 0);
        break;
    }
    console.log(`PASS ${scenario}: Auto requests=${requests.length}, capture searches=${searches.length}, verified hits=${hits.length}`);
  } finally {
    clearTimeout(timer);
    child.kill();
    await child.exited;
    server.stop(true);
  }
}

try {
  for (const scenario of scenarios) await evaluate(scenario);
} finally {
  await rm(root, { recursive: true, force: true });
}
