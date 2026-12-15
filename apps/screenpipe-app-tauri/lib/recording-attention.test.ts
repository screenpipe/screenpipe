// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import { expect, it } from "vitest";
import { getRecordingAttention } from "./recording-attention";

const recorderConnected = { isServerStarting: false, isServerDown: false };
const freshFrames = {
  status: "degraded",
  frame_status: "ok",
  vision_reason: "ok",
  audio_status: "ok",
  last_frame_timestamp: "2026-12-15T17:00:00Z",
};

it("keeps recording available when the health snapshot reports fresh frames and a transcription issue", () => {
  const health = {
    ...freshFrames,
    unhealthy_reasons: [{ code: "transcription_queue_full" }],
  };
  expect(getRecordingAttention({ ...recorderConnected, health })).toBeUndefined();
});

it.each([
  [{ vision_reason: "permission_denied" }, "screen-permission"],
  [{ vision_reason: "capture_stalled", frame_status: "stale" }, "screen-stalled"],
  [{ capture_status: { status: "audio_stalled" }, audio_status: "stale" }, "audio-stalled"],
])("shows the specific capture warning for a degraded report with %j", (report, attention) => {
  expect(getRecordingAttention({
    ...recorderConnected,
    health: { ...freshFrames, ...report },
  })).toBe(attention);
});

it("reports status unavailable when the recorder returns an unknown health snapshot", () => {
  expect(getRecordingAttention({
    ...recorderConnected,
    health: {
      status: "degraded",
      frame_status: "unknown",
      audio_status: "unknown",
      vision_reason: "unknown",
      capture_status: { status: "unknown" },
    },
  })).toBe("unavailable");
});

it("preserves startup and disconnect precedence", () => {
  expect(getRecordingAttention({ health: freshFrames, isServerStarting: true, isServerDown: true }))
    .toBe("connecting");
  expect(getRecordingAttention({ health: freshFrames, isServerStarting: false, isServerDown: true }))
    .toBe("disconnected");
  expect(getRecordingAttention({ ...recorderConnected, health: null })).toBe("connecting");
});
