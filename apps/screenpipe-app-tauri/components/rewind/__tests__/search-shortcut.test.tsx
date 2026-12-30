// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import { expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { render } from "@/lib/i18n/test-utils";
import { SearchModal } from "../search-modal";
import { searchWithScreenpipeAuto } from "@/lib/search/ai-search";

vi.mock("@/lib/search/ai-search", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/search/ai-search")>()),
  searchWithScreenpipeAuto: vi.fn(),
}));
vi.mock("@/lib/api", () => ({
  localFetch: async () => Response.json({ data: [] }),
  getApiBaseUrl: () => "",
  appendAuthToken: (url: string) => url,
}));
vi.mock("@tauri-apps/api/event", () => ({
  listen: async () => () => {},
  emit: vi.fn(),
}));
vi.mock("@/lib/chat-utils", () => ({ showChatWithPrefill: vi.fn() }));
vi.mock("@/lib/hooks/use-platform", () => ({
  usePlatform: () => ({ isMac: true }),
}));
vi.mock("posthog-js", () => ({ default: { capture: vi.fn() } }));

vi.mock("@/lib/hooks/use-settings", () => ({
  useSettings: () => ({ settings: {} }),
}));
vi.mock("../recent-activity", () => ({ RecentActivity: () => null }));

it.each(["metaKey", "ctrlKey"])(
  "runs the question after grid navigation with %s + Enter",
  async (modifier) => {
    const navigate = vi.fn();
    vi.mocked(searchWithScreenpipeAuto)
      .mockClear()
      .mockResolvedValue({
        phase: "complete",
        answer: "You reviewed the export toolbar.",
        moments: [
          {
            kind: "screen",
            frameId: 42,
            id: "screen-42",
            source: "Linear",
            timestamp: new Date().toISOString(),
            excerpt: "Export",
            title: "Toolbar",
          },
        ],
      });
    render(
      <SearchModal
        isOpen
        home={<div />}
        onClose={vi.fn()}
        onNavigateToTimestamp={navigate}
      />,
    );
    const input = screen.getByRole("textbox");
    input.focus();
    fireEvent.change(input, { target: { value: "what did i work on today?" } });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter", [modifier]: true });
    expect(searchWithScreenpipeAuto).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByText("You reviewed the export toolbar."),
    ).toBeVisible();
    expect(navigate).not.toHaveBeenCalled();
  },
);
