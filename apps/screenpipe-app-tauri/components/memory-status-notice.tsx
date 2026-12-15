// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Loader2, Unplug } from "lucide-react";
import { useGT } from "gt-react";
import { Button } from "@/components/ui/button";
import type { RecordingAttention } from "@/lib/recording-attention";

type MemoryNoticeState = RecordingAttention | "low-storage";
type NoticeAction = { label: string; run: () => void; disabled?: boolean };

export function MemoryStatusNotice({
  state,
  recorderStarting = false,
  onCheck,
  onOpenRecording,
  onRestartRecording,
  onOpenPermission,
  onOpenStorage,
}: {
  state: MemoryNoticeState | undefined;
  recorderStarting?: boolean;
  onCheck: () => Promise<void>;
  onOpenRecording: () => void;
  onRestartRecording?: () => Promise<void>;
  onOpenPermission: () => void;
  onOpenStorage: () => void;
}) {
  const ui = useGT();
  const [slowConnection, setSlowConnection] = useState(false);
  const [checking, setChecking] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [restartFailed, setRestartFailed] = useState(false);
  const stalled = state === "screen-stalled" || state === "audio-stalled";

  useEffect(() => {
    setRestartFailed(false);
    if (state !== "connecting") {
      setSlowConnection(false);
      return;
    }
    // Fast launches need no extra chrome. Keep this visible only if startup
    // or a reconnect takes long enough for the wait to matter.
    const timer = setTimeout(() => setSlowConnection(true), 1_000);
    return () => clearTimeout(timer);
  }, [state]);

  if (!restarting && (!state || (state === "connecting" && !slowConnection))) return null;

  const check = async () => {
    setChecking(true);
    try {
      await onCheck();
    } catch {
      // The shared health state keeps the retry available.
    } finally {
      setChecking(false);
    }
  };
  const checkAction = {
    label: checking ? ui("Checking…") : ui("Check connection"),
    run: () => void check(),
    disabled: checking,
  };
  const recordingSettingsAction = { label: ui("Recording settings"), run: onOpenRecording };
  const restartRecording = async () => {
    if (!onRestartRecording || restarting) return;
    setRestartFailed(false);
    setRestarting(true);
    try {
      await onRestartRecording();
    } catch {
      setRestartFailed(true);
    } finally {
      setRestarting(false);
    }
  };
  const restartAction = onRestartRecording
    ? { label: ui("Restart recording"), run: () => void restartRecording() }
    : recordingSettingsAction;
  const statuses: Record<MemoryNoticeState, { title: string; detail: string; action?: NoticeAction }> = {
    connecting: {
      title: recorderStarting ? ui("Screenpipe is starting…") : ui("Connecting to local history…"),
      detail: ui("Local history will load automatically when it’s ready."),
      action: undefined,
    },
    disconnected: {
      title: ui("Local history is temporarily unavailable"),
      detail: ui("Screenpipe is reconnecting. Open chats and drafts stay here."),
      action: checkAction,
    },
    unavailable: {
      title: ui("Recording status is unavailable"),
      detail: ui("Screenpipe is waiting for an update from the recorder."),
      action: checkAction,
    },
    "screen-permission": {
      title: ui("Screen recording permission needed"),
      detail: ui("Allow screen recording in System Settings to capture new screen history."),
      action: { label: ui("Open System Settings"), run: onOpenPermission },
    },
    "screen-stalled": {
      title: ui("Screen recording stalled"),
      detail: ui("Screenpipe stopped receiving new screen frames."),
      action: restartAction,
    },
    "audio-stalled": {
      title: ui("Audio recording stalled"),
      detail: ui("Screenpipe stopped receiving new audio."),
      action: restartAction,
    },
    "low-storage": {
      title: ui("Recording paused for low storage"),
      detail: ui("Free space to resume recording."),
      action: { label: ui("Manage storage"), run: onOpenStorage },
    },
  };
  const notice = restarting
    ? { title: ui("Restarting recording…"), detail: ui("Your open chats and drafts stay here."), action: undefined }
    : state && statuses[state];
  if (!notice) return null;
  const busy = restarting || state === "connecting";
  const Icon = busy ? Loader2 : state === "disconnected" ? Unplug : AlertTriangle;

  return (
    <div data-testid="memory-status-notice" className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-border bg-muted/20 px-4 py-2.5 sm:px-6">
      <div role="status" className="flex min-w-0 flex-1 basis-56 items-start gap-2.5 text-xs leading-5">
        <Icon aria-hidden="true" className={busy ? "mt-0.5 size-4 shrink-0 motion-safe:animate-spin" : "mt-0.5 size-4 shrink-0"} />
        <p>
          <span className="font-medium">{notice.title}</span>{" "}
          <span className="text-muted-foreground">
            {stalled && restartFailed ? ui("Could not restart recording. Try again or open Recording settings.") : notice.detail}
          </span>
        </p>
      </div>
      {notice.action && (
        <Button type="button" variant="outline" size="sm" className="h-7 px-2.5 font-sans normal-case tracking-normal"
          onClick={notice.action.run} disabled={notice.action.disabled}>
          {notice.action.label}
        </Button>
      )}
      {stalled && onRestartRecording && !restarting && (
        <Button type="button" variant="ghost" size="sm" className="h-7 px-2.5 font-sans normal-case tracking-normal"
          onClick={recordingSettingsAction.run}>
          {recordingSettingsAction.label}
        </Button>
      )}
    </div>
  );
}
