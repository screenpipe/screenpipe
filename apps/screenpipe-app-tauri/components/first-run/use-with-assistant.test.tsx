// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UseWithAssistant } from "./use-with-assistant";

const mocks = vi.hoisted(() => ({
  upgrade: vi.fn(async () => {}),
  review: vi.fn(async () => {}),
  settings: vi.fn(async () => {}),
  open: vi.fn(async () => {}),
  copy: vi.fn(async () => ({ status: "ok" })),
}));
vi.mock("@/lib/open-external-url", () => ({ openExternalUrl: mocks.open }));
vi.mock("@/lib/upgrade-flow", () => ({ openBusinessUpgradeSurface: mocks.upgrade, openBusinessPlanReview: mocks.review }));
vi.mock("@/lib/utils/window", () => ({ openSettingsWindow: mocks.settings }));
vi.mock("@/lib/utils/tauri", () => ({ commands: { copyTextToClipboard: mocks.copy } }));

describe("assistant onboarding actions", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([
    ["ChatGPT Dots", "https://chatgpt.com/plugins/plugin_asdk_app_6ab70cbb9f8c8191a7480706ad7f7c57"],
    ["Claude Duet", "https://claude.ai/directory/screenpipe-cloud"],
  ])("opens the provider destination directly from Connect %s", (provider, url) => {
    render(<UseWithAssistant cloudAccess={true} syncEnabled={true} />);
    expect(mocks.open).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: `Connect ${provider}` }));

    expect(mocks.open).toHaveBeenCalledTimes(1);
    expect(mocks.open).toHaveBeenCalledWith(url);
    expect(mocks.upgrade).not.toHaveBeenCalled();
    expect(mocks.settings).not.toHaveBeenCalled();
  });

  it.each([
    [false, "See Business plans", "upgrade", "cloud-assistant-tip"],
    [true, "Review cloud sync", "settings", "account"],
  ] as const)("shows cloud access %s as a separate action without opening a provider", (cloudAccess, action, target, argument) => {
    render(<UseWithAssistant suggested="dots" cloudAccess={cloudAccess} syncEnabled={false} />);
    expect(mocks.open).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: action }));
    expect(mocks[target]).toHaveBeenCalledWith(argument);
    expect(mocks.open).not.toHaveBeenCalled();
  });

  it.each([
    ["checkout", "See checkout options", "review payment at checkout", "upgrade"],
    ["upgrade", "Review Business upgrade", "Review the cost", "review"],
    ["trial-upgrade", "Review Business upgrade", "ends your Basic trial and starts billing today", "review"],
  ] as const)("routes the %s option only after the billing CTA", (billing, label, notice, target) => {
    render(<UseWithAssistant billing={billing} providers={["dots"]} />);
    fireEvent.click(screen.getByRole("button", { name: "Connect ChatGPT Dots" }));
    expect(screen.getByText(notice, { exact: false })).toBeVisible();
    expect(mocks.upgrade).not.toHaveBeenCalled();
    expect(mocks.review).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: label }));
    expect(mocks[target]).toHaveBeenCalledWith("cloud-assistant-tip");
    expect(mocks.open).toHaveBeenCalledTimes(1);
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
