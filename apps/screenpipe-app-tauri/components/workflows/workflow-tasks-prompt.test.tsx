// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorkflowTasksPrompt } from "./workflow-tasks-prompt";

const f = vi.hoisted(() => ({
  settings: {} as any,
  loaded: true,
  update: vi.fn(),
  consentStatus: { accountId: "fixture-user", allowed: false, revision: 0, epoch: null, noticeVersion: null, grantedAt: null } as any,
}));
vi.mock("@/lib/hooks/use-settings", () => ({ useSettings: () => ({ settings: f.settings, isSettingsLoaded: f.loaded, updateSettings: f.update }) }));
vi.mock("@/lib/workflows/training-consent", async (orig) => {
  const actual = await orig<typeof import("@/lib/workflows/training-consent")>();
  return { ...actual, trainingConsentRequest: vi.fn(async () => f.consentStatus) };
});
vi.mock("./workflow-sharing-controls", () => ({ WorkflowSharingControls: ({ onDone }: { onDone: () => void }) => <button onClick={onDone}>Skip sharing</button> }));
beforeEach(() => {
  f.loaded = true;
  f.settings = { user: { id: "fixture-user" }, workflowSharingPromptSeen: { "fixture-user": "2026-11-25" } };
  f.consentStatus = { accountId: "fixture-user", allowed: false, revision: 0, epoch: null, noticeVersion: null, grantedAt: null };
  f.update.mockReset().mockImplementation(async patch => { f.settings = { ...f.settings, ...patch }; });
});
afterEach(() => vi.useRealTimers());
function service(states = [false, false, false, false]) {
  const value = () => ({ enabled: states.every(Boolean), title: "Keep your workflows current", schedule: "Hourly discovery", tasks: states.map((enabled, i) => ({ name: `task-${i}`, title: `Task ${i}`, enabled })) });
  return {
    load: vi.fn().mockImplementation(async () => value()),
    enable: vi.fn().mockImplementation(async () => { states.fill(true); }),
    disable: vi.fn().mockImplementation(async () => { states.fill(false); }),
  };
}
const toggle = () => screen.getByRole("switch", { name: "Automatic updates" });
async function loaded() { await waitFor(() => expect(document.querySelector("[aria-label=\"Automatic updates\"]")).toBeEnabled()); }
async function enable() {
  fireEvent.click(toggle());
  fireEvent.click(await screen.findByRole("button", { name: "Enable automatic updates" }));
}
describe("workflow schedule control", () => {
  it("opens existing opt-in for a build request without enabling until confirmed", async () => {
    const tasks = service();
    const handled = vi.fn(), setup = vi.fn();
    render(<WorkflowTasksPrompt active requested tasks={tasks} onRequestHandled={handled} onSetupChange={setup} />);
    expect(await screen.findByRole("dialog", { name: "Keep your workflows up to date?" })).toBeVisible();
    expect(tasks.enable).not.toHaveBeenCalled();
    expect(handled).toHaveBeenCalled();
    expect(setup).toHaveBeenLastCalledWith(false);
    fireEvent.click(screen.getByRole("button", { name: "Enable automatic updates" }));
    await waitFor(() => expect(toggle()).toBeChecked());
    expect(setup).toHaveBeenLastCalledWith(true);
    expect(tasks.enable).toHaveBeenCalledOnce();
  });
  it("does not load, prompt, or mutate while Chat is active", () => {
    f.settings.workflowSharingPromptSeen = {};
    const tasks = service(); render(<WorkflowTasksPrompt active={false} tasks={tasks} />);
    expect(tasks.load).not.toHaveBeenCalled(); expect(tasks.enable).not.toHaveBeenCalled();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
  });
  it.each([[true,true,true,true], [true,true,false,true], [false,false,false,false]])("reflects the persisted group %j", async (...states) => {
    const tasks = service(states as boolean[]); render(<WorkflowTasksPrompt active tasks={tasks} />); await loaded();
    expect(toggle()).toHaveAttribute("aria-checked", String(states.every(Boolean)));
    expect(tasks.enable).not.toHaveBeenCalled(); expect(tasks.disable).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  it("asks before enabling, saves every role, and reads back the result", async () => {
    const tasks = service([true,false,true,true]); render(<WorkflowTasksPrompt active tasks={tasks} />); await loaded();
    expect(screen.getByRole("status")).toHaveTextContent("Some tasks are off");
    await enable(); await waitFor(() => expect(toggle()).toBeChecked());
    expect(tasks.enable).toHaveBeenCalledOnce(); expect(tasks.load).toHaveBeenCalledTimes(2);
  });
  it("turns all schedules off and does not nag to enable on re-entry", async () => {
    const tasks = service([true,true,true,true]); const view = render(<WorkflowTasksPrompt active tasks={tasks} />); await loaded();
    fireEvent.click(toggle()); await waitFor(() => expect(tasks.disable).toHaveBeenCalledOnce());
    await waitFor(() => expect(toggle()).not.toBeChecked());
    view.rerender(<WorkflowTasksPrompt active={false} tasks={tasks} />); view.rerender(<WorkflowTasksPrompt active tasks={tasks} />); await loaded();
    expect(toggle()).not.toBeChecked(); expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  it("allows disabling when allowance/access is unavailable, but explains a blocked enable", async () => {
    const tasks = service([true,true,true,true]); const unavailable = vi.fn();
    render(<WorkflowTasksPrompt active tasks={tasks} canEnable={false} onEnableUnavailable={unavailable} />); await loaded();
    fireEvent.click(toggle()); await waitFor(() => expect(toggle()).not.toBeChecked()); await loaded();
    fireEvent.click(toggle()); expect(unavailable).toHaveBeenCalledOnce(); expect(tasks.enable).not.toHaveBeenCalled();
  });
  it("prevents duplicate writes and keeps the old state while saving", async () => {
    const tasks = service([true,true,true,true]); let finish!: () => void;
    tasks.disable.mockImplementationOnce(() => new Promise<void>(r => {finish = r;}));
    render(<WorkflowTasksPrompt active tasks={tasks} />); await loaded(); fireEvent.click(toggle()); fireEvent.click(toggle());
    expect(toggle()).toBeDisabled(); expect(toggle()).toBeChecked(); expect(tasks.disable).toHaveBeenCalledOnce();
    finish(); await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Couldn’t save changes"));
  });
  it("keeps partial failures visible and retries the original off intent", async () => {
    const states = [true,true,true,true]; const tasks = service(states);
    tasks.disable.mockImplementationOnce(async () => {states[0] = false; throw new Error("offline");});
    render(<WorkflowTasksPrompt active tasks={tasks} />); await loaded(); fireEvent.click(toggle());
    expect(await screen.findByRole("button", {name:"Retry automatic updates"})).toBeVisible();
    expect(toggle()).not.toBeChecked(); expect(screen.getByRole("status")).toHaveTextContent("Couldn’t save changes");
    await act(async () => {window.dispatchEvent(new Event("focus"));});
    expect(screen.getByRole("status")).toHaveTextContent("Couldn’t save changes");
    fireEvent.click(screen.getByRole("button", {name:"Retry automatic updates"}));
    await waitFor(() => expect(tasks.disable).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole("status")).toBeEmptyDOMElement()); expect(tasks.enable).not.toHaveBeenCalled();
  });
  it("shows enable failures after the independent sharing choice", async () => {
    f.settings.workflowSharingPromptSeen = {};
    const tasks = service(); tasks.enable.mockRejectedValueOnce(new Error("offline"));
    render(<WorkflowTasksPrompt active tasks={tasks} />); await loaded();
    fireEvent.click(await screen.findByText("Skip sharing"));
    await enable();
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not enable");
    expect(screen.queryByText("Skip sharing")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", {name:"Enable automatic updates"}));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(toggle()).toBeChecked();
  });
  it("preserves account-scoped sharing consent separately from the schedules", async () => {
    f.settings.workflowSharingPromptSeen = {"another-account":"2026-11-25"};
    const tasks = service([true,true,true,true]); render(<WorkflowTasksPrompt active tasks={tasks} />);
    fireEvent.click(await screen.findByText("Skip sharing"));
    await waitFor(() => expect(f.settings.workflowSharingPromptSeen["fixture-user"]).toBe("2026-11-25"));
    expect(tasks.enable).not.toHaveBeenCalled(); expect(tasks.disable).not.toHaveBeenCalled();
  });
  it("keeps sharing open across recorder disconnect and reconnect until explicitly closed", async () => {
    f.settings.workflowSharingPromptSeen = {};
    const tasks = service();
    const view = render(<WorkflowTasksPrompt active tasks={tasks} />);
    await loaded();
    expect(await screen.findByRole("dialog", { name: "Help improve Screenpipe" })).toBeVisible();
    view.rerender(<WorkflowTasksPrompt active backendReady={false} tasks={tasks} />);
    expect(screen.getByRole("dialog", { name: "Help improve Screenpipe" })).toBeVisible();
    view.rerender(<WorkflowTasksPrompt active backendReady tasks={tasks} />);
    expect(screen.getByRole("dialog", { name: "Help improve Screenpipe" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(f.settings.workflowSharingPromptSeen["fixture-user"]).toBe("2026-11-25");
  });
  it("ignores outside clicks on sharing and schedule confirmation without recording a choice", async () => {
    f.settings.workflowSharingPromptSeen = {};
    const tasks = service(); render(<WorkflowTasksPrompt active tasks={tasks} />); await loaded();
    await screen.findByRole("dialog", { name: "Help improve Screenpipe" });
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
    fireEvent.pointerDown(document.querySelector("[data-modal-overlay]")!, { pointerType: "mouse", button: 0 });
    expect(screen.getByRole("dialog", { name: "Help improve Screenpipe" })).toBeVisible();
    expect(f.update).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    fireEvent.click(toggle());
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
    fireEvent.pointerDown(document.querySelector("[data-modal-overlay]")!, { pointerType: "mouse", button: 0 });
    expect(screen.getByRole("dialog", { name: "Keep your workflows up to date?" })).toBeVisible();
    expect(tasks.enable).not.toHaveBeenCalled();
  });
  it("offers sharing on first entry with updates off, without enabling or granting anything", async () => {
    f.settings.workflowSharingPromptSeen = {};
    const tasks = service();
    const view = render(<WorkflowTasksPrompt active tasks={tasks} />);
    expect(await screen.findByRole("dialog", { name: "Help improve Screenpipe" })).toBeVisible();
    expect(tasks.enable).not.toHaveBeenCalled(); expect(f.update).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Skip sharing"));
    await loaded(); expect(toggle()).not.toBeChecked();
    expect(f.update).toHaveBeenCalledWith({ workflowSharingPromptSeen: { "fixture-user": "2026-11-25" } });
    view.rerender(<WorkflowTasksPrompt active={false} tasks={tasks} />);
    view.rerender(<WorkflowTasksPrompt active tasks={tasks} />); await loaded();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await enable(); await waitFor(() => expect(toggle()).toBeChecked());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  it("keeps the previous notice dismissal for the same account after an upgrade", async () => {
    f.loaded = false;
    f.settings.workflowSharingPromptSeen = {};
    const tasks = service([true, true, true, true]);
    const view = render(<WorkflowTasksPrompt active requested tasks={tasks} />);
    await loaded();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    f.settings.workflowSharingPromptSeen = { "fixture-user": "2026-09-23" };
    f.loaded = true;
    view.rerender(<WorkflowTasksPrompt active requested tasks={tasks} />);
    expect(toggle()).toBeChecked();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(tasks.enable).not.toHaveBeenCalled();
    expect(f.update).not.toHaveBeenCalled();
  });
  it("re-prompts once after upgrade when the account previously consented on a retired notice", async () => {
    f.settings.workflowSharingPromptSeen = { "fixture-user": "2026-09-23" };
    f.consentStatus = {
      accountId: "fixture-user",
      allowed: true,
      revision: 1,
      epoch: "10000000-0000-4000-8000-000000000001",
      noticeVersion: "2026-09-23",
      grantedAt: "2026-09-23T00:00:00Z",
    };
    const tasks = service([true, true, true, true]);
    render(<WorkflowTasksPrompt active tasks={tasks} />);
    expect(await screen.findByRole("dialog", { name: "Help improve Screenpipe" })).toBeVisible();
    fireEvent.click(screen.getByText("Skip sharing"));
    await waitFor(() => expect(f.settings.workflowSharingPromptSeen["fixture-user"]).toBe("2026-11-25"));
  });
  it("offers sharing before the recorder or automatic-update access is ready", async () => {
    f.settings.workflowSharingPromptSeen = {};
    const tasks = service();
    render(<WorkflowTasksPrompt active backendReady={false} canEnable={false} tasks={tasks} />);
    expect(await screen.findByRole("dialog", { name: "Help improve Screenpipe" })).toBeVisible();
    expect(tasks.load).not.toHaveBeenCalled(); expect(tasks.enable).not.toHaveBeenCalled();
  });
  it("waits for an account and keeps each account's prompt choice separate", async () => {
    f.settings.user = null; f.settings.workflowSharingPromptSeen = {};
    const tasks = service(); const view = render(<WorkflowTasksPrompt active tasks={tasks} />);
    await loaded(); expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    f.settings.user = { id: "first-account" };
    view.rerender(<WorkflowTasksPrompt active tasks={tasks} />);
    fireEvent.click(await screen.findByText("Skip sharing"));
    f.settings.user = { id: "second-account" };
    view.rerender(<WorkflowTasksPrompt active tasks={tasks} />);
    expect(await screen.findByText("Skip sharing")).toBeVisible();
    expect(f.settings.workflowSharingPromptSeen).toEqual({ "first-account": "2026-11-25" });
    f.settings.user = null;
    view.rerender(<WorkflowTasksPrompt active tasks={tasks} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  it("waits for backend readiness and recovers on reconnect without clicking retry", async () => {
    const tasks = service([true,true,true,true]);
    const view = render(<WorkflowTasksPrompt active backendReady={false} tasks={tasks} />);
    expect(tasks.load).not.toHaveBeenCalled(); expect(toggle()).toBeDisabled();
    view.rerender(<WorkflowTasksPrompt active backendReady tasks={tasks} />); await loaded(); expect(toggle()).toBeChecked();
  });
  it("recovers after the initial retry window expires and observes external changes", async () => {
    vi.useFakeTimers(); const states = [true,true,true,true]; const tasks = service(states);
    for (let i=0;i<4;i++) tasks.load.mockRejectedValueOnce(new Error("offline"));
    const view = render(<WorkflowTasksPrompt active tasks={tasks} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    expect(toggle()).toBeDisabled(); expect(screen.getByRole("status")).toHaveTextContent("Couldn’t check status");
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(toggle()).toBeChecked(); expect(screen.getByRole("status")).toBeEmptyDOMElement();
    states[2] = false; await act(async () => {window.dispatchEvent(new Event("focus"));});
    expect(toggle()).not.toBeChecked(); expect(screen.getByRole("status")).toHaveTextContent("Some tasks are off");
    view.unmount(); expect(vi.getTimerCount()).toBe(0);
  });
});
