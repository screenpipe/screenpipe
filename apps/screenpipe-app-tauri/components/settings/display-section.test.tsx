// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { DisplaySection } from "./display-section";

const mocks = vi.hoisted(() => ({
  settings: { overlayMode: "fullscreen", analyticsEnabled: true },
  updateSettings: vi.fn(),
  resetMainWindow: vi.fn(),
  toast: vi.fn(),
}));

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

it("omits the timeline mode picker even for legacy fullscreen settings", () => {
  render(<DisplaySection />);
  expect(screen.queryByText(/timeline mode/i)).toBeNull();
  expect(screen.queryByRole("button", { name: /overlay floating panel/i })).toBeNull();
  expect(mocks.resetMainWindow).not.toHaveBeenCalled();
});
