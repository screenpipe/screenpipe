// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import { beforeEach, expect, it, vi } from "vitest";
import { subscribeWorkflowActivity } from "./run-activity";
import { registerObserver } from "@/lib/events/bus";
import type { AgentEventEnvelope } from "@/lib/events/types";
vi.mock("@/lib/events/bus", () => ({ mountAgentEventBus: vi.fn().mockResolvedValue(undefined), registerObserver: vi.fn() }));
vi.mock("@/lib/api", () => ({ getApiBaseUrl: () => "http://localhost:3030" }));
beforeEach(() => vi.clearAllMocks());
it("isolates the exact workflow execution and reuses readable Chat tool labels", async () => {
  const update = vi.fn(), off = vi.fn();
  vi.mocked(registerObserver).mockReturnValue(off);
  expect(await subscribeWorkflowActivity("42", update)).toBe(off);
  const receive = vi.mocked(registerObserver).mock.calls[0][0];
  const envelope: AgentEventEnvelope = { source: "pipe", sessionId: "pipe:workflow-discovery:continuous", executionId: 42,
    event: { type: "tool_execution_start", toolCallId: "a", toolName: "read", args: { path: "/private/secret.txt" } } };
  receive({ ...envelope, executionId: 41 });
  receive({ ...envelope, source: "pi" });
  receive({ ...envelope, sessionId: "pipe:another-task:42" });
  expect(update).not.toHaveBeenCalled();
  receive(envelope);
  expect(update.mock.lastCall![0][0]).toMatchObject({ id: "a", status: "running" });
  receive({ ...envelope, event: { ...envelope.event, type: "tool_execution_end" } });
  expect(update.mock.lastCall![0]).toHaveLength(1);
  expect(update.mock.lastCall![0][0].status).toBe("complete");
  expect(JSON.stringify(update.mock.calls)).not.toContain("secret.txt");
});
it("bounds activity and preserves tool failures without exposing results or thoughts", async () => {
  const update = vi.fn();
  await subscribeWorkflowActivity("7", update);
  const receive = vi.mocked(registerObserver).mock.calls[0][0];
  for (let n = 0; n < 30; n++) receive({ source: "pipe", sessionId: "pipe:workflow-discovery:7", event: {
    type: "tool_execution_end", toolCallId: String(n), toolName: "read", isError: n === 29, result: { content: [{ text: "sensitive result" }] },
  } });
  expect(update.mock.lastCall![0]).toHaveLength(20);
  expect(update.mock.lastCall![0].at(-1).status).toBe("error");
  expect(JSON.stringify(update.mock.calls)).not.toContain("sensitive result");
  const count = update.mock.calls.length;
  receive({ source: "pipe", sessionId: "pipe:workflow-discovery:7", event: { type: "message_update", assistantMessageEvent: { type: "thinking_delta", delta: "private reasoning" } } });
  expect(update).toHaveBeenCalledTimes(count);
});

it("omits generic bookkeeping but retains useful actions and unknown failures", async () => {
  const update = vi.fn();
  await subscribeWorkflowActivity("7", update);
  const receive = vi.mocked(registerObserver).mock.calls[0][0];
  const emit = (id: string, toolName: string, end = false, isError = false) => receive({
    source: "pipe", sessionId: "pipe:workflow-discovery:7", event: {
      type: end ? "tool_execution_end" : "tool_execution_start", toolCallId: id, toolName, isError,
      args: { command: "private-operation --secret value" },
    },
  });
  emit("read", "workflow_context", true);
  emit("generic", "bash");
  emit("generic", "bash", true);
  expect(update.mock.lastCall![0]).toEqual([{ id: "read", label: "Read saved workflows", status: "complete" }]);
  emit("failed", "bash");
  emit("failed", "bash", true, true);
  expect(update.mock.lastCall![0].at(-1)).toEqual({ id: "failed", label: "An update action failed", status: "error" });
  expect(JSON.stringify(update.mock.calls)).not.toMatch(/private-operation|secret|Completed a background step/);
});

it("shows Mastra draft activity and identifies a failed attempt without exposing tool payloads", async () => {
  const update = vi.fn();
  await subscribeWorkflowActivity("workflow-discover:8", update);
  const receive = vi.mocked(registerObserver).mock.calls[0][0];
  const envelope: AgentEventEnvelope = {
    source: "pipe", sessionId: "pipe:workflow-discover:8",
    event: { type: "tool_execution_start", toolName: "workflow_workspace", toolCallId: "a", args: { action: "propose", payload: "private draft" } },
  };
  receive(envelope);
  expect(update.mock.lastCall![0]).toEqual([{ id: "a", label: "Saving a workflow draft", status: "running" }]);
  receive({ ...envelope, event: { type: "tool_execution_end", toolName: "workflow_workspace", toolCallId: "a", isError: true } });
  expect(update.mock.lastCall![0]).toEqual([{ id: "a", label: "Couldn’t save a workflow draft on this attempt", status: "error" }]);
  expect(JSON.stringify(update.mock.calls)).not.toContain("private draft");
});
