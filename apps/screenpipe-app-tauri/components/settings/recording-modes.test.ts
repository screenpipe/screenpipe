// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import { describe, expect, it } from "vitest";
import type { Settings } from "@/lib/hooks/use-settings";
import { dataMode, transcriptionMode } from "./recording-modes";

const user = { id: "owner", token: "fixture" } as Settings["user"];
const cloud = {
  user,
  dataSyncAccountId: "owner",
  dataSyncEnabled: true,
  pipeSyncEnabled: true,
  memoriesSyncEnabled: true,
  connectionsSyncEnabled: true,
};

describe("recording overview", () => {
  it("keeps transcription independent of data sync", () => {
    const settings = { user, audioTranscriptionEngine: "screenpipe-cloud", deepgramApiKey: "" };
    expect(dataMode(settings)).toBe("local");
    expect(transcriptionMode(settings).mode).toBe("cloud");
    expect(dataMode(cloud)).toBe("cloud");
    expect(dataMode({ ...cloud, connectionsSyncEnabled: false })).toBe("partial");
    expect(dataMode({ ...cloud, dataSyncAccountId: "other" })).toBe("partial");
  });

  it("shows the local fallback when cloud credentials are missing", () => {
    for (const audioTranscriptionEngine of ["screenpipe-cloud", "deepgram"]) {
      expect(transcriptionMode({
        audioTranscriptionEngine, user: {} as Settings["user"], deepgramApiKey: "default",
      })).toEqual({ mode: "local", model: "Whisper Turbo (fast)" });
    }
  });

  it.each([
    ["deepgram", "cloud"],
    ["parakeet", "local"],
    ["whisper-tiny", "local"],
    ["disabled", "off"],
    ["openai-compatible", "custom"],
    ["unknown", "custom"],
  ])("classifies %s", (audioTranscriptionEngine, mode) => {
    expect(transcriptionMode({ user, audioTranscriptionEngine, deepgramApiKey: "fixture" }).mode).toBe(mode);
  });
});
