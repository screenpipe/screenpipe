// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  settings: {} as Record<string, unknown>,
  updateSettings: vi.fn(),
}));
vi.mock("@/lib/hooks/use-settings", () => ({
  useSettings: () => mocks,
}));
vi.mock("../notification-pipe-controls", () => ({
  NotificationPipeControls: () => null,
}));

import { NotificationsSettings } from "../notifications-settings";

beforeEach(() => {
  mocks.settings = {};
  mocks.updateSettings.mockReset();
});
afterEach(cleanup);

it("saves a numeric lead time without overwriting other notification choices", () => {
  mocks.settings = { notificationPrefs: { meetingReminders: true, displayChanges: false } };
  const view = render(<NotificationsSettings />);
  const timing = screen.getByLabelText("Meeting reminder timing");
  expect(timing).toHaveValue("30");
  fireEvent.change(timing, { target: { value: "120" } });
  expect(mocks.updateSettings).toHaveBeenCalledWith({
    notificationPrefs: expect.objectContaining({
      meetingReminderLeadSeconds: 120, meetingReminders: true, displayChanges: false,
    }),
  });
  mocks.settings = mocks.updateSettings.mock.calls[0][0];
  view.unmount();
  render(<NotificationsSettings />);
  expect(screen.getByLabelText("Meeting reminder timing")).toHaveValue("120");
});

it("preserves the legacy meeting opt-out until reminders are explicitly enabled", () => {
  mocks.settings = { notificationPrefs: { meetingLiveNotes: false } };
  const view = render(<NotificationsSettings />);
  expect(screen.getByLabelText("Meeting reminder timing")).toBeDisabled();
  mocks.settings = { notificationPrefs: { meetingLiveNotes: false, meetingReminders: true } };
  view.rerender(<NotificationsSettings />);
  expect(screen.getByLabelText("Meeting reminder timing")).toBeEnabled();
});

it("defaults to remembering and can explicitly select always HD", () => {
  mocks.settings = { notificationPrefs: { meetingReminders: true, displayChanges: false } };
  render(<NotificationsSettings />);
  const mode = screen.getByLabelText("Meeting screen capture");
  expect(mode).toHaveValue("remember");
  fireEvent.change(mode, { target: { value: "always-hd" } });
  expect(mocks.updateSettings).toHaveBeenCalledWith({
    notificationPrefs: expect.objectContaining({ meetingJoinMode: "always-hd", displayChanges: false }),
  });
});

it("lets people mute pause reminders independently and keeps the choice on reopen", () => {
  mocks.settings = { notificationPrefs: { displayChanges: false } };
  const view = render(<NotificationsSettings />);
  const toggle = () => screen.getByLabelText("Recording pause reminders");
  expect(toggle()).toBeChecked();
  fireEvent.click(toggle());
  mocks.settings = mocks.updateSettings.mock.calls[0][0];
  expect(mocks.settings.notificationPrefs).toMatchObject({
    recordingPauseReminders: false, displayChanges: false,
  });
  view.unmount();
  render(<NotificationsSettings />);
  expect(toggle()).not.toBeChecked();
});

it("persists pause timing and explicit delivery without changing other preferences", () => {
  mocks.settings = { notificationPrefs: { meetingReminders: false } };
  const view = render(<NotificationsSettings />);
  const timing = () => screen.getByLabelText("Pause reminder timing");
  const delivery = () => screen.getByLabelText("Pause reminder delivery");
  expect(timing()).toHaveValue("60");
  expect(delivery()).toHaveValue("automatic");
  for (const [field, values] of [
    [timing, ["30", "60", "120", "240"]],
    [delivery, ["tray", "system", "floating", "automatic"]],
  ] as const) {
    for (const value of values) {
      fireEvent.change(field(), { target: { value } });
      mocks.settings = mocks.updateSettings.mock.calls.at(-1)![0];
      view.rerender(<NotificationsSettings />);
      expect(field()).toHaveValue(value);
      expect(mocks.settings.notificationPrefs).toMatchObject({ meetingReminders: false });
    }
  }
  expect(mocks.settings.notificationPrefs).toMatchObject({ recordingPauseMinutes: 240 });
  fireEvent.click(screen.getByLabelText("Recording pause reminders"));
  mocks.settings = mocks.updateSettings.mock.calls.at(-1)![0];
  view.rerender(<NotificationsSettings />);
  expect(delivery()).toBeDisabled();
  expect(timing()).toBeDisabled();
});
