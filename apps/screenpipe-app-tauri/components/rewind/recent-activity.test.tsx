// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import React from "react";
import { render } from "@/lib/i18n/test-utils";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { RecentActivity } from "./recent-activity";
import { groupActivity } from "@/lib/search/recent-activity";

const { request, settings } = vi.hoisted(() => ({
  request: vi.fn(), settings: { dataSyncEnabled: false },
}));
vi.mock("@/lib/api", () => ({ localFetch: request }));
vi.mock("@/lib/hooks/use-settings", () => ({ useSettings: () => ({ settings, isSettingsLoaded: true }) }));
vi.mock("@/lib/hooks/use-managed-policy", () => ({
  useManagedPolicy: () => ({ isManagedDeploymentResolved: true, isSectionHidden: () => false }),
}));

function frame(id: number, app: string, title: string) {
  return { frame_id: id, timestamp: new Date(1700000000000 + id * 60000).toISOString(), app, title };
}
const rows = [
  frame(10, "Mail", "Studio handoff schedule"),
  frame(9, "Mail", "Studio handoff schedule"),
  frame(8, "Browser", "Studio handoff checklist - Google Chrome"),
  frame(7, "Editor", "Planning notes"),
];

beforeEach(() => {
  request.mockReset();
  settings.dataSyncEnabled = false;
});

it("deduplicates titles, expands a group and opens the exact captured frame", async () => {
  request.mockResolvedValue(Response.json(rows));
  const open = vi.fn();
  render(<RecentActivity active compact={false} onOpen={open}/>);
  const group = await screen.findByRole("button", { expanded: false });
  expect(screen.getByText("Planning notes")).toBeVisible();
  expect(screen.queryByText("Studio handoff checklist")).toBeNull();
  fireEvent.click(group);
  fireEvent.click(screen.getByText("Studio handoff checklist"));
  expect(open).toHaveBeenCalledWith(rows[2].timestamp, 8);
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0][0]).toBe("/raw_sql");
  expect(screen.getAllByRole("button")).toHaveLength(4);
});

it("does not group generic overlaps, same-app titles or distant visits", () => {
  expect(groupActivity([
    frame(20, "Slack", "Business channel"), frame(19, "Code", "Business hours"),
    frame(18, "Editor", "Studio handoff brief"), frame(17, "Editor", "Studio handoff notes"),
    frame(1, "Browser", "Studio handoff docs"),
  ]).groups).toEqual([]);
});

it("pairs nearby earlier visits even when the latest capture is distant", () => {
  const latest = frame(90, "Mail", rows[0].title);
  expect(groupActivity([latest, ...rows]).groups[0][0]).toEqual(latest);
});

it("skips cloud mode and cancels work on immediate typing", async () => {
  settings.dataSyncEnabled = true;
  const view = render(<RecentActivity active compact={false} onOpen={vi.fn()}/>);
  expect(screen.getByText("Start typing to search")).toBeVisible();
  settings.dataSyncEnabled = false;
  view.rerender(<RecentActivity active compact={false} onOpen={vi.fn()}/>);
  view.unmount();
  await new Promise(resolve => setTimeout(resolve, 130));
  expect(request).not.toHaveBeenCalled();
});

it("aborts pending reads on close and tolerates restricted history", async () => {
  request.mockResolvedValueOnce(new Response("", {status: 403}));
  const view = render(<RecentActivity active compact={false} onOpen={vi.fn()}/>);
  expect(await screen.findByText("Start typing to search")).toBeVisible();
  view.unmount();
  request.mockReturnValueOnce(new Promise(() => {}));
  const pending = render(<RecentActivity active compact onOpen={vi.fn()}/>);
  await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  pending.unmount();
  expect(request.mock.calls[1][1].signal.aborted).toBe(true);
});

it("reuses the completed list after typing and clearing a query", async () => {
  request.mockResolvedValue(Response.json(rows));
  const view = render(<RecentActivity active compact onOpen={vi.fn()} />);
  await screen.findByText("Planning notes");
  view.rerender(<RecentActivity active={false} compact onOpen={vi.fn()} />);
  expect(screen.queryByText("Planning notes")).toBeNull();
  view.rerender(<RecentActivity active compact onOpen={vi.fn()} />);
  expect(screen.getByText("Planning notes")).toBeVisible();
  expect(request).toHaveBeenCalledTimes(1);
});

it("shows a site icon and hostname without retaining the URL, then falls back to the app", async () => {
  const tab = { ...frame(11, "Google Chrome", "Weekly sync"), browser_url: "https://meet.google.com/private?code=secret" };
  expect(groupActivity([tab]).recent[0]).toEqual({ ...frame(11, "Google Chrome", "Weekly sync"), domain: "meet.google.com" });
  request.mockResolvedValue(Response.json([tab]));
  render(<RecentActivity active compact onOpen={vi.fn()} />);
  expect(await screen.findByText("Recent windows & tabs")).toBeVisible();
  const button = screen.getByText("meet.google.com").closest("button")!;
  const icon = button.querySelector("img")!;
  expect(icon.getAttribute("src")).toBe("/images/google-meet.png");
  fireEvent.error(icon);
  expect(icon.getAttribute("src")).toBe("http://localhost:11435/app-icon?name=Google%20Chrome");
  fireEvent.error(icon);
  expect(button.querySelector("img")).toBeNull();
  expect(button.querySelector("svg")).toBeTruthy();
});
