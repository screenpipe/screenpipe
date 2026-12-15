// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

export type RecordingAttention =
  | "connecting"
  | "disconnected"
  | "unavailable"
  | "screen-permission"
  | "screen-stalled"
  | "audio-stalled";

interface RecordingHealth {
  status: string;
  frame_status: string;
  audio_status: string;
  vision_reason?: string | null;
  capture_status?: { status: string } | null;
}

export function getRecordingAttention({
  health,
  isServerStarting,
  isServerDown,
}: {
  health: RecordingHealth | null;
  isServerStarting: boolean | null;
  isServerDown: boolean;
}): RecordingAttention | undefined {
  if (isServerStarting) return "connecting";
  if (isServerDown) return "disconnected";
  if (!health || health.status === "error") return "connecting";
  if (health.vision_reason === "permission_denied") return "screen-permission";
  if (health.vision_reason === "capture_stalled") return "screen-stalled";
  if (health.capture_status?.status === "audio_stalled") return "audio-stalled";

  // The recorder returns unknown stream statuses when its health snapshot times out.
  // Other degraded snapshots can still report active capture.
  if (
    health.status === "degraded" &&
    health.frame_status === "unknown" &&
    health.audio_status === "unknown"
  ) {
    return "unavailable";
  }
}
