// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import type { WorkflowRunActivity } from "@screenpipe/workflows-ui";
import { mountAgentEventBus, registerObserver } from "@/lib/events/bus";
import { parsePipeSessionId } from "@/lib/events/types";
import { GENERIC_ACTIVITY, presentToolActivity } from "@/lib/chat/tool-presentation";
import { getApiBaseUrl } from "@/lib/api";

type ActivityPresentation = {
  runningLabel: string;
  completedLabel: string;
  failedLabel?: string;
};

const draftActivity = {
  runningLabel: "Working on workflow drafts",
  completedLabel: "Checked workflow drafts",
  failedLabel: "A workflow draft action didn’t finish",
};

const workspaceActivity: ReadonlyMap<string, ActivityPresentation> = new Map([
  ["context", { runningLabel: "Reading workflow context", completedLabel: "Read workflow context", failedLabel: "Couldn’t read workflow context on this attempt" }],
  ["propose", { runningLabel: "Saving a workflow draft", completedLabel: "Saved a workflow draft", failedLabel: "Couldn’t save a workflow draft on this attempt" }],
  ["checkpoint", { runningLabel: "Saving draft progress", completedLabel: "Saved draft progress", failedLabel: "Couldn’t save draft progress on this attempt" }],
  ["handoff", { runningLabel: "Passing a draft to the next step", completedLabel: "Passed a draft to the next step", failedLabel: "Couldn’t pass a draft to the next step on this attempt" }],
  ["publish", { runningLabel: "Saving a reviewed workflow", completedLabel: "Saved a reviewed workflow", failedLabel: "Couldn’t save a reviewed workflow on this attempt" }],
  ["reject", { runningLabel: "Reviewing a workflow draft", completedLabel: "Rejected a workflow draft", failedLabel: "Couldn’t record a draft decision on this attempt" }],
  ["finish", { runningLabel: "Saving the update result", completedLabel: "Saved the update result", failedLabel: "Couldn’t save the update result on this attempt" }],
]);

function describeActivity(toolName: string, args: Record<string, unknown> | undefined, kind: string | undefined): ActivityPresentation {
  if (toolName === "workflow_workspace") {
    return (typeof args?.action === "string" && workspaceActivity.get(args.action)) || draftActivity;
  }
  if (toolName === "recorder_read") {
    return { runningLabel: "Reading recorded evidence", completedLabel: "Read recorded evidence", failedLabel: "Couldn’t read recorded evidence on this attempt" };
  }
  return presentToolActivity({ toolName, args, kind });
}

/** Read-only observer: keep Chat's event ownership and task lifecycle intact. */
export async function subscribeWorkflowActivity(jobId: string, onActivity: (items: WorkflowRunActivity[]) => void) {
  const [taskName, executionId] = jobId.includes(":") ? jobId.split(":") : ["workflow-discovery", jobId];
  const apiBase = getApiBaseUrl();
  await mountAgentEventBus();
  const items = new Map<string, WorkflowRunActivity>();
  const presentations = new Map<string, ActivityPresentation>();
  return registerObserver(envelope => {
    const session = parsePipeSessionId(envelope.sessionId);
    if (getApiBaseUrl() !== apiBase || envelope.source !== "pipe" || session?.pipeName !== taskName
      || String(envelope.executionId ?? session.executionId) !== executionId) return;
    const event = envelope.event;
    if (event.type !== "tool_execution_start" && event.type !== "tool_execution_end") return;
    if (!event.toolCallId || !event.toolName) return;
    const running = event.type === "tool_execution_start";
    const presentation = presentations.get(event.toolCallId) ?? describeActivity(event.toolName, event.args, event.kind);
    presentations.set(event.toolCallId, presentation);
    // Generic tool completions do not describe a workflow step or saved result.
    // Keep meaningful actions and every failure, without filling the feed with
    // identical internal bookkeeping events. The run status stays active.
    if (presentation === GENERIC_ACTIVITY && !event.isError) {
      items.delete(event.toolCallId);
      presentations.delete(event.toolCallId);
      onActivity([...items.values()]);
      return;
    }
    items.set(event.toolCallId, { id: event.toolCallId,
      label: event.isError
        ? presentation.failedLabel ?? (presentation === GENERIC_ACTIVITY ? "An update action failed" : `${presentation.runningLabel} · failed`)
        : running ? presentation.runningLabel : presentation.completedLabel,
      status: event.isError ? "error" : running ? "running" : "complete" });
    // Bounded summaries only. Never retain commands, source text or tool results.
    while (items.size > 20) {
      const oldest = items.keys().next().value!;
      items.delete(oldest);
      presentations.delete(oldest);
    }
    onActivity([...items.values()]);
  });
}
