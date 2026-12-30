// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DisplaySection } from "./display-section";

const mocks = vi.hoisted(() => ({
  settings: { overlayMode: "fullscreen", analyticsEnabled: true },
  capture: vi.fn(),
  updateSettings: vi.fn(),
  resetMainWindow: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("posthog-js", () => ({ default: { capture: mocks.capture } }));
vi.mock("@/lib/hooks/use-settings", () => ({
  useSettings: () => ({
    settings: mocks.settings,
    isSettingsLoaded: true,
    updateSettings: mocks.updateSettings,
  }),
}));
vi.mock("@/lib/hooks/use-platform", () => ({
  usePlatform: () => ({ isMac: false, isWindows: false }),
}));
vi.mock("@/lib/utils/tauri", () => ({
  commands: { resetMainWindow: mocks.resetMainWindow },
}));
vi.mock("@/components/theme-provider", () => ({
  useTheme: () => ({ theme: "system", setTheme: vi.fn() }),
}));
vi.mock("@/components/ui/use-toast", () => ({
  useToast: () => ({ toast: mocks.toast }),
}));

describe("Timeline Mode analytics", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.settings.overlayMode = "fullscreen";
    mocks.settings.analyticsEnabled = true;
    mocks.updateSettings.mockResolvedValue(undefined);
    mocks.resetMainWindow.mockResolvedValue(undefined);
  });

  it("reports a saved Overlay to Window change once", async () => {
    let finishSaving!: () => void;
    mocks.updateSettings.mockReturnValue(new Promise<void>((resolve) => {
      finishSaving = resolve;
    }));
    render(<DisplaySection />);

    const windowOption = screen.getByRole("button", { name: /window resizable window/i });
    fireEvent.click(windowOption);
    fireEvent.click(windowOption);

    expect(mocks.updateSettings.mock.calls).toEqual([[{ overlayMode: "window" }]]);
    expect(mocks.capture).not.toHaveBeenCalled();
    expect(mocks.resetMainWindow).not.toHaveBeenCalled();

    finishSaving();
    await waitFor(() => expect(mocks.capture.mock.calls).toEqual([[
      "timeline_mode_changed",
      { previous_mode: "overlay", mode: "window", source: "settings" },
    ]]));
    expect(mocks.resetMainWindow).toHaveBeenCalledTimes(1);
  });

  it("reports Window to Overlay and ignores a click on the current mode", async () => {
    mocks.settings.overlayMode = "window";
    render(<DisplaySection />);

    fireEvent.click(screen.getByRole("button", { name: /window resizable window/i }));
    expect(mocks.updateSettings).not.toHaveBeenCalled();
    expect(mocks.capture).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /overlay floating panel/i }));
    await waitFor(() => expect(mocks.capture.mock.calls).toEqual([[
      "timeline_mode_changed",
      { previous_mode: "window", mode: "overlay", source: "settings" },
    ]]));
  });

  it("allows retry after a save failure without reporting the failed change", async () => {
    mocks.updateSettings.mockRejectedValueOnce(new Error("save failed"));
    render(<DisplaySection />);
    const windowOption = screen.getByRole("button", { name: /window resizable window/i });

    fireEvent.click(windowOption);
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "destructive" }),
    ));
    expect(mocks.capture).not.toHaveBeenCalled();
    expect(mocks.resetMainWindow).not.toHaveBeenCalled();

    fireEvent.click(windowOption);
    await waitFor(() => expect(mocks.capture).toHaveBeenCalledTimes(1));
  });

  it("saves the preference with analytics disabled", async () => {
    mocks.settings.analyticsEnabled = false;
    render(<DisplaySection />);

    fireEvent.click(screen.getByRole("button", { name: /window resizable window/i }));
    await waitFor(() => expect(mocks.resetMainWindow).toHaveBeenCalledTimes(1));
    expect(mocks.updateSettings).toHaveBeenCalledWith({ overlayMode: "window" });
    expect(mocks.capture).not.toHaveBeenCalled();
  });
});
