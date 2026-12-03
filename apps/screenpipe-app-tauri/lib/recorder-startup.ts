// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import { commands } from "@/lib/utils/tauri";

const STARTUP_PHASES = new Set(["starting", "migrating_database", "building_audio", "starting_pipes"]);

export async function isRecorderStarting(): Promise<boolean> {
  try {
    return STARTUP_PHASES.has((await commands.getBootPhase()).phase);
  } catch {
    // When IPC is unavailable, fall back to the caller's normal connection path.
    return false;
  }
}
