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

it("keeps calendar navigation in the picker, then selects and clears a date", async () => {
  const close = vi.fn();
  const navigate = vi.fn();
  render(
    <SearchModal
      isOpen
      home={<div />}
      onClose={close}
      onNavigateToTimestamp={navigate}
    />,
  );
  fireEvent.change(screen.getByRole("textbox"), {
    target: { value: "design" },
  });
  const picker = () => screen.getByRole("button", { name: /Filter by date/ });
  fireEvent.click(picker());
  const calendar = await screen.findByRole("dialog");
  fireEvent.keyDown(calendar, { key: "ArrowLeft" });
  fireEvent.keyDown(calendar, { key: "Escape" });
  expect(close).not.toHaveBeenCalled();
  expect(navigate).not.toHaveBeenCalled();
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(picker());
  fireEvent.click(await screen.findByRole("button", { name: "Yesterday" }));
  expect(picker()).toHaveTextContent("Yesterday");
  fireEvent.click(screen.getByRole("button", { name: "Clear date filter" }));
  expect(picker()).toHaveTextContent("Any date");
});

it("reruns AI search for the selected calendar day and restores query focus", async () => {
  vi.mocked(searchWithScreenpipeAuto)
    .mockClear()
    .mockResolvedValue({ phase: "complete", moments: [] });
  render(
    <SearchModal
      isOpen
      home={<div />}
      onClose={vi.fn()}
      onNavigateToTimestamp={vi.fn()}
    />,
  );
  const input = screen.getByRole("textbox");
  input.focus();
  fireEvent.change(input, { target: { value: "design" } });
  fireEvent.keyDown(input, { key: "Enter", metaKey: true });
  await screen.findByText("No strong matches");
  fireEvent.click(screen.getByRole("button", { name: /Filter by date/ }));
  const grid = await screen.findByRole("grid");
  const day = grid.querySelector<HTMLButtonElement>("button:not([disabled])")!;
  day.focus();
  fireEvent.click(day);
  const current = new Date();
  expect(vi.mocked(searchWithScreenpipeAuto).mock.calls[1][1].date).toBe(
    current.getFullYear() +
      "-" +
      String(current.getMonth() + 1).padStart(2, "0") +
      "-01",
  );
  await screen.findByText("No strong matches");
  expect(input).toHaveFocus();
});
