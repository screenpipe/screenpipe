// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UseWithAssistant } from "./use-with-assistant";

const mocks = vi.hoisted(() => ({
  upgrade: vi.fn(async () => {}),
  settings: vi.fn(async () => {}),
  copy: vi.fn(async () => ({ status: "ok" })),
}));
vi.mock("@/lib/upgrade-flow", () => ({ openBusinessUpgradeSurface: mocks.upgrade }));
vi.mock("@/lib/utils/window", () => ({ openSettingsWindow: mocks.settings }));
vi.mock("@/lib/utils/tauri", () => ({ commands: { copyTextToClipboard: mocks.copy } }));

describe("assistant onboarding actions", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([
    [false, "See Business plans", "upgrade", "first-run-assistant-sync"],
    [true, "Review cloud sync", "settings", "account"],
  ] as const)("uses entitlement %s after the user asks for another device", (cloudAccess, action, target, argument) => {
    render(<UseWithAssistant suggested="dots" cloudAccess={cloudAccess} syncEnabled={false} />);
    expect(screen.queryByRole("button", { name: action })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Search across devices" }));
    expect(mocks.upgrade).not.toHaveBeenCalled();
    expect(mocks.settings).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: action }));
    expect(mocks[target]).toHaveBeenCalledWith(argument);
  });

  it("opens Connections for Grok Bot", () => {
    render(<UseWithAssistant suggested="grokbot" cloudAccess={false} syncEnabled={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Open Connections" }));
    expect(mocks.settings).toHaveBeenCalledWith("connections");
  });

  it.each([
    ["Muse", "/images/muse.svg"],
    ["Instinct", "/images/instinct.png"],
  ])("uses the %s mark and copies a prompt for a manual handoff", async (provider, image) => {
    render(<UseWithAssistant cloudAccess={false} syncEnabled={false} />);
    const choice = screen.getByRole("button", { name: provider });
    expect(choice.querySelector("img")).toHaveAttribute("src", image);
    fireEvent.click(choice);
    fireEvent.click(screen.getByRole("button", { name: "Copy a prompt" }));
    expect(mocks.copy).toHaveBeenCalledWith("Help me decide what to follow up on from the work summary I paste below.");
    expect(await screen.findByText("Prompt copied.")).toBeInTheDocument();
    expect(mocks.upgrade).not.toHaveBeenCalled();
  });
});
