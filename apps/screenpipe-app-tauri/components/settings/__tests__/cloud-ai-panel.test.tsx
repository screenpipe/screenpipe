// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { openExternalUrl } from "@/lib/open-external-url";
import { openSettingsWindow } from "@/lib/utils/window";
import { CLOUD_AI_CONNECTIONS, CloudAiPanel } from "../cloud-ai-panel";

vi.mock("@/lib/open-external-url", () => ({ openExternalUrl: vi.fn(async () => {}) }));
vi.mock("@/lib/utils/window", () => ({ openSettingsWindow: vi.fn(async () => {}) }));

describe("Cloud AI Connections", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([
    [CLOUD_AI_CONNECTIONS[0], "https://chatgpt.com/plugins/plugin_asdk_app_6ab70cbb9f8c8191a7480706ad7f7c57"],
    [CLOUD_AI_CONNECTIONS[1], "https://claude.ai/directory/screenpipe-cloud"],
  ] as const)("opens the provider listing for %j only after a click", (app, url) => {
    render(<CloudAiPanel app={app} syncEnabled />);
    expect(openExternalUrl).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Open provider listing" }));
    expect(openExternalUrl).toHaveBeenCalledWith(url);
    expect(screen.queryByText("Review cloud sync")).toBeNull();
  });

  it("links to account settings when cloud sync is off", () => {
    render(<CloudAiPanel app={CLOUD_AI_CONNECTIONS[0]} syncEnabled={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Review cloud sync" }));
    expect(openSettingsWindow).toHaveBeenCalledWith("account");
  });

  it.each([CLOUD_AI_CONNECTIONS[2], CLOUD_AI_CONNECTIONS[3]])(
    "shows unavailable providers without a connection action",
    (app) => {
      render(<CloudAiPanel app={app} syncEnabled={false} />);
      expect(screen.queryByRole("button")).toBeNull();
    },
  );
});
