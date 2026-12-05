// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { ImportChatsDialog } from "@/components/chat/import-chats-dialog";
import { SetupConnections } from "./setup-connections";
import { SetupAiTools, type SetupAiToolsPreviewState } from "./setup-ai-tools";
import { setupRequest as request, SetupRequestError, setupFailureProperties } from "@/lib/onboarding-setup-request";
import { captureSetupEvent, completionFailureProperties } from "@/lib/onboarding-diagnostics";
import { useSettings } from "@/lib/hooks/use-settings";
import { publishPipeInstalledReceipt } from "@/lib/pipe-install-receipt";
import { commands } from "@/lib/utils/tauri";
import { useGT } from "gt-react";
import { msg, useMessages } from "gt-react";
import { localizeDefinitions } from "@/lib/i18n/definitions";


const DEFAULTS = [
  { slug: "digital-clone", label: msg("Remember my work", {}), description: "", bundled: false },
  { slug: "speaker-reconciliation", label: msg("Recognize meeting speakers", {}), description: "", bundled: true },
  { slug: "skill-learning", label: msg("Improve my skills", {}), description: msg("Learns from recorded activity.", {}), bundled: true },
  { slug: "daily-email-summary", label: msg("Email my daily recap", {}), description: msg("Sent each evening.", {}), bundled: false },
];


async function readPipe(slug: string, signal: AbortSignal) {
  const data = await request(`/pipes/${slug}`, signal);
  if (data !== null && typeof data?.data?.config?.enabled !== "boolean") throw new SetupRequestError("read", "invalid_response");
  return data;
}

async function waitForPipe(slug: string, signal: AbortSignal) {
  const deadline = Date.now() + 30_000;
  for (;;) {
    try { return await readPipe(slug, signal); }
    catch (error) {
      signal.throwIfAborted();
      if (error instanceof SetupRequestError && error.code === "free_pipe_limit_reached") throw error;
      if (Date.now() >= deadline) throw error;
      await new Promise<void>((resolve, reject) => {
        const cancel = () => { clearTimeout(timer); reject(new DOMException("cancelled", "AbortError")); };
        const timer = setTimeout(() => { signal.removeEventListener("abort", cancel); resolve(); }, 500);
        signal.addEventListener("abort", cancel, { once: true });
      });
    }
  }
}

async function setupPipe(task: typeof DEFAULTS[number], preset: string | undefined, enabled: boolean, signal: AbortSignal) {
  const current = await waitForPipe(task.slug, signal);
  if (!enabled) {
    if (current?.data?.config?.enabled) {
      await request(`/pipes/${task.slug}/enable`, signal, { enabled: false });
      const verified = await readPipe(task.slug, signal);
      if (verified?.data?.config?.enabled !== false) throw new SetupRequestError("verify", "verification_failed");
    }
    return;
  }
  if (!preset) throw new SetupRequestError("model", "model_unavailable");
  // Returning to onboarding must not replace an already running task's model.
  if (current?.data?.config?.enabled) return;
  if (current === null) {
    const installed = await request(task.bundled ? `/pipes/bundled/${task.slug}/install` : "/pipes/store/install", signal, task.bundled ? {} : { slug: task.slug });
    publishPipeInstalledReceipt({ pipeName: installed.name || task.slug, connections: Array.isArray(installed.connections) ? installed.connections : [] });
  }
  // Pin the model shown at consent, rather than silently using a task's cloud fallback.
  await request(`/pipes/${task.slug}/config`, signal, { agent: "pi", preset: [preset], cloud_agent: null });
  await request(`/pipes/${task.slug}/enable`, signal, { enabled: true });
  const verified = await readPipe(task.slug, signal);
  if (verified?.data?.config?.enabled !== true) throw new SetupRequestError("verify", "verification_failed");
}

export default function FinalSetupStep({ userToken, handleNextSlide, aiToolsPreviewState }: {
  userToken?: string | null;
  handleNextSlide: () => void | Promise<void>;
  /** Preview-only fixture state used by `/dev/onboarding-mcp-ux`. */
  aiToolsPreviewState?: SetupAiToolsPreviewState;
}) {

  const uiMessages = useMessages();
  const ui = useGT();
  const completionFailureMessage = ui("Screenpipe couldn't finish setup. Completed tasks are saved. Try again.");
  const { settings } = useSettings();
  const presets = (settings.aiPresets ?? []).filter(p => p.provider !== "acp" && !!p.model);
  const preset = presets.find(p => p.defaultPreset) ?? presets[0];
  const [selected, setSelected] = useState<Record<string, boolean>>(() => Object.fromEntries(localizeDefinitions(DEFAULTS, uiMessages).map(task => [task.slug, true])));
  const [gmailConnected, setGmailConnected] = useState<boolean | null>(userToken ? null : false);
  const [connectionBusy, setConnectionBusy] = useState(false);
  const checkingGmail = selected["daily-email-summary"] && gmailConnected === null;
  const needsModel = localizeDefinitions(DEFAULTS, uiMessages).some(task => selected[task.slug] && (task.slug !== "daily-email-summary" || gmailConnected));
  const [importOpen, setImportOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState("");
  const [error, setError] = useState("");
  const [completed, setCompleted] = useState<string[]>([]);
  const running = useRef(false);
  const operation = useRef<AbortController | null>(null);

  useEffect(() => () => operation.current?.abort(), []);

  async function start() {
    if (running.current || connectionBusy || checkingGmail || needsModel && !preset) return;
    running.current = true;
    setBusy(true); setError("");
    const controller = new AbortController();
    operation.current = controller;
    const tasks = localizeDefinitions(DEFAULTS, uiMessages);
    const attemptId = crypto.randomUUID();
    const completedThisAttempt = [...completed];
    let taskSlug = "engine";
    let stage = "engine";
    captureSetupEvent("onboarding_defaults_start_clicked", { setup_version: 3, attempt_id: attemptId, selected_steps: tasks.filter(task => selected[task.slug]).map(task => task.slug) });
    try {
      setPhase("Starting Screenpipe");
      const health = await request("/health", controller.signal, undefined, 3_000).catch(() => null);
      controller.signal.throwIfAborted();
      if (!health) {
        // The engine-start page can be skipped after an onboarding reload.
        void commands.spawnScreenpipe(null).catch(() => {});
      }
      for (const task of tasks) {
        // A selected recap waits for an explicit Gmail connection. Never enable
        // an email task without verified Gmail access.
        if (task.slug === "daily-email-summary" && selected[task.slug] && !gmailConnected) continue;
        taskSlug = task.slug; stage = "setup";
        setPhase(`${selected[task.slug] ? "Setting up" : "Turning off"} ${task.label.toLowerCase()}`);
        captureSetupEvent("onboarding_default_setup_attempted", { step: task.slug, enabled: selected[task.slug], setup_version: 3, attempt_id: attemptId });
        await setupPipe(task, preset?.id, selected[task.slug], controller.signal);
        if (!completedThisAttempt.includes(task.slug)) completedThisAttempt.push(task.slug);
        setCompleted(previous => previous.includes(task.slug) ? previous : [...previous, task.slug]);
        // A distinct contract keeps automatic defaults out of historic opt-in metrics.
        captureSetupEvent("onboarding_default_setup_completed", { step: task.slug, enabled: selected[task.slug], setup_version: 3, attempt_id: attemptId, outcome: "verified" });
      }
      stage = "continue";
      setPhase("Opening Screenpipe");
      const deferredSteps = tasks.filter(task => selected[task.slug] && !completedThisAttempt.includes(task.slug)).map(task => task.slug);
      captureSetupEvent("onboarding_defaults_completed", { setup_version: 3, attempt_id: attemptId, selected_steps: tasks.filter(task => selected[task.slug]).map(task => task.slug), completed_steps: completedThisAttempt, deferred_steps: deferredSteps, outcome: deferredSteps.length ? "completed_with_deferred_tasks" : "completed" });
      await handleNextSlide();
    } catch (failure) {
      if (controller.signal.aborted) return;
      captureSetupEvent("onboarding_default_setup_failed", { step: taskSlug, stage, setup_version: 3, attempt_id: attemptId, ...(stage === "continue" ? completionFailureProperties(failure) : setupFailureProperties(failure)), completed_steps: completedThisAttempt, outcome: "retry_available" });
      setError(stage === "continue" ? completionFailureMessage : failure instanceof SetupRequestError && failure.code === "free_pipe_limit_reached" ? ui("Your free plan's task limit is reached. Completed tasks are saved. Finish setup later, or delete a task or upgrade before retrying.") : ui("Screenpipe couldn't finish setup. Completed tasks are saved; retry or finish later in Scheduled Tasks."));
    } finally {
      if (!controller.signal.aborted) { setBusy(false); setPhase(""); }
      running.current = false;
    }
  }

  async function finishLater() {
    if (running.current) return;
    running.current = true; setBusy(true);
    const attemptId = crypto.randomUUID();
    captureSetupEvent("onboarding_defaults_deferred", { setup_version: 3, attempt_id: attemptId, completed_steps: completed });
    try { await handleNextSlide(); }
    catch (failure) {
      captureSetupEvent("onboarding_default_setup_failed", { setup_version: 3, attempt_id: attemptId, ...completionFailureProperties(failure), completed_steps: completed, outcome: "retry_available" });
      setError(completionFailureMessage);
    }
    finally { running.current = false; setBusy(false); }
  }

  return (
    <div className="mx-auto w-full max-w-sm" data-testid="onboarding-final-setup">
      <h2 className="font-mono text-xl font-semibold">Ready to remember</h2>
      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">On by default. Change anytime.</p>
      <div className="mt-3 divide-y divide-border">
        {localizeDefinitions(DEFAULTS, uiMessages).map(task => <div key={task.slug} className="flex items-center justify-between gap-3 py-3">
          <label htmlFor={`setup-${task.slug}`} className="cursor-pointer"><span className="block text-xs font-medium">{task.label}</span>{task.description && <span className="mt-0.5 block text-[11px] leading-relaxed text-muted-foreground">{task.slug === "daily-email-summary" && !gmailConnected ? (gmailConnected === null ? ui("Checking Gmail…") : ui("Needs Gmail.")) : task.description}</span>}</label>
          <Switch id={`setup-${task.slug}`} checked={selected[task.slug]} disabled={busy || connectionBusy} onCheckedChange={enabled => setSelected(previous => ({ ...previous, [task.slug]: enabled }))} />
        </div>)}
      </div>
      <SetupConnections userToken={userToken} disabled={busy} onGmailChange={setGmailConnected} onBusyChange={setConnectionBusy} />
      <SetupAiTools disabled={busy} onBusyChange={setConnectionBusy} previewState={aiToolsPreviewState} />
      <div className="mt-3 flex items-center justify-between gap-3 border-t border-border pt-3">
        <div>
          <p className="text-xs font-medium">{ui("Bring in past chats")}</p>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{ui("Optional. Choose which Claude Code or Codex chats to copy into Screenpipe.")}</p>
        </div>
        <Button type="button" variant="outline" size="sm" className="shrink-0 normal-case" disabled={busy || connectionBusy} onClick={() => setImportOpen(true)}>{ui("Import chats")}</Button>
      </div>
      <ImportChatsDialog open={importOpen} onOpenChange={setImportOpen} onImported={() => {}} />
      {needsModel && !preset && <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">{ui("No compatible AI model available.")}</p>}
      {error && <div role="alert" className="mt-4 text-xs leading-relaxed text-destructive">{error}</div>}
      {busy && <p role="status" className="mt-4 text-xs text-muted-foreground">{phase}</p>}
      <Button className="mt-4 w-full normal-case" onClick={() => void start()} disabled={busy || connectionBusy || checkingGmail || needsModel && !preset} aria-busy={busy}>{busy && <Loader2 aria-hidden="true" className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" />}{busy ? ui("Setting up") : error ? ui("Retry setup") : ui("Start Screenpipe")}</Button>
      {(error || needsModel && !preset) && <Button variant="ghost" className="mt-2 w-full normal-case" disabled={busy || connectionBusy} onClick={() => void finishLater()}>Finish setup later</Button>}
    </div>
  );
}
