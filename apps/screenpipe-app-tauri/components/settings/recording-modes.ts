// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import type { Settings } from "@/lib/hooks/use-settings";

export const FALLBACK_TRANSCRIPTION_ENGINE = "whisper-large-v3-turbo-quantized";

const TRANSCRIPTION_ENGINE_LABELS: Record<string, string> = {
  "screenpipe-cloud": "Screenpipe Cloud",
  deepgram: "Deepgram",
  "whisper-large-v3-turbo": "Whisper Turbo",
  "whisper-large-v3-turbo-quantized": "Whisper Turbo (fast)",
  "whisper-tiny": "Whisper Tiny",
  "whisper-tiny-quantized": "Whisper Tiny (fast)",
  "openai-compatible": "OpenAI Compatible",
  "qwen3-asr": "Qwen3-ASR",
  parakeet: "Parakeet",
  "parakeet-mlx": "Parakeet MLX",
  disabled: "Disabled (capture only)",
};

export type AudioEngineFallbackReason =
  | "notLoggedIn"
  | "missingDeepgramKey";

type AudioEngineResolution = {
  requested: string;
  active: string;
  fallbackReason: AudioEngineFallbackReason | null;
};

type AudioEngineResolutionSettings = Pick<
  Settings,
  "audioTranscriptionEngine" | "deepgramApiKey" | "user"
>;

export const getTranscriptionEngineLabel = (engine: string) =>
  TRANSCRIPTION_ENGINE_LABELS[engine] ?? engine;

export const getAudioEngineResolution = (
  settings: AudioEngineResolutionSettings
): AudioEngineResolution => {
  const requested = settings.audioTranscriptionEngine;
  const fallback = FALLBACK_TRANSCRIPTION_ENGINE;
  const hasCloudAuth = Boolean(settings.user?.token);
  const hasDeepgramKey = Boolean(
    settings.deepgramApiKey && settings.deepgramApiKey !== "default"
  );

  if (requested === "screenpipe-cloud" && !hasCloudAuth) {
    return {
      requested,
      active: fallback,
      fallbackReason: "notLoggedIn",
    };
  }

  // Signed-in users get cloud transcription on every plan (the free tier
  // includes an allowance enforced server-side) — never gate on subscription.
  if (requested === "deepgram" && !hasDeepgramKey) {
    return {
      requested,
      active: fallback,
      fallbackReason: "missingDeepgramKey",
    };
  }

  return {
    requested,
    active: requested,
    fallbackReason: null,
  };
};

export function transcriptionMode(settings: AudioEngineResolutionSettings) {
  const { active } = getAudioEngineResolution(settings);
  const model = getTranscriptionEngineLabel(active);
  switch (active) {
    case "screenpipe-cloud":
    case "deepgram":
      return { mode: "cloud", model } as const;
    case "disabled":
      return { mode: "off", model } as const;
    case "whisper-large-v3-turbo":
    case "whisper-large-v3-turbo-quantized":
    case "whisper-tiny":
    case "whisper-tiny-quantized":
    case "qwen3-asr":
    case "parakeet":
    case "parakeet-mlx":
      return { mode: "local", model } as const;
    default:
      // A custom endpoint can be hosted anywhere.
      return { mode: "custom", model } as const;
  }
}

export function dataMode(settings: Pick<Settings,
  "dataSyncEnabled" | "dataSyncAccountId" | "pipeSyncEnabled" |
  "memoriesSyncEnabled" | "connectionsSyncEnabled" | "user"
>) {
  const { dataSyncEnabled, dataSyncAccountId, pipeSyncEnabled, memoriesSyncEnabled, connectionsSyncEnabled } = settings;
  if (dataSyncEnabled && dataSyncAccountId && dataSyncAccountId === settings.user?.id &&
      pipeSyncEnabled && memoriesSyncEnabled && connectionsSyncEnabled) return "cloud";
  return dataSyncEnabled || pipeSyncEnabled || memoriesSyncEnabled || connectionsSyncEnabled
    ? "partial" : "local";
}
