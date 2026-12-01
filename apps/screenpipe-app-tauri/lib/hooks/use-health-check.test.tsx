// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { commands } from "@/lib/utils/tauri";
import { useHealthCheck } from "./use-health-check";

vi.mock("@/lib/api", () => ({
  appendAuthToken: (url: string) => url,
  ensureApiReady: async () => {},
  getApiBaseUrl: () => "http://127.0.0.1:3030",
  redactApiUrlForLogs: (url: string) => url,
}));
vi.mock("@/lib/utils/tauri", () => ({ commands: { getBootPhase: vi.fn() } }));

const sockets: HealthSocket[] = [];
class HealthSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  readyState = HealthSocket.CONNECTING;
  onopen: (() => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  close() {}

  constructor(readonly url: string) {
    sockets.push(this);
  }
}

const readyPhase = { phase: "ready", message: null, error: null, sinceEpochSecs: 0, cpuCompatMode: false };
beforeEach(() => {
  sockets.length = 0;
  vi.mocked(commands.getBootPhase).mockReset().mockResolvedValue(readyPhase);
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", HealthSocket);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("reconnects after the recorder closes the health socket cleanly", async () => {
  const { result } = renderHook(() => useHealthCheck());
  await act(async () => {});
  expect(sockets).toHaveLength(1);

  act(() => sockets[0].onclose?.(new CloseEvent("close", { code: 1000, wasClean: true })));
  await act(async () => vi.advanceTimersByTimeAsync(5_000));
  expect(result.current.isServerDown).toBe(true);

  await act(async () => vi.advanceTimersByTimeAsync(5_000));
  expect(sockets).toHaveLength(2);
  act(() => sockets[1].onopen?.());
  expect(result.current.isServerDown).toBe(false);
});

it("keeps a 55-second database migration in startup and connects when ready", async () => {
  const startedAt = Date.now();
  vi.mocked(commands.getBootPhase).mockImplementation(async () =>
    Date.now() - startedAt < 55_000 ? { ...readyPhase, phase: "migrating_database" } : readyPhase,
  );
  const { result } = renderHook(() => useHealthCheck());
  await act(async () => vi.advanceTimersByTimeAsync(54_000));
  expect(result.current.isServerStarting).toBe(true);
  expect(result.current.isServerDown).toBe(false);
  expect(sockets).toHaveLength(0);

  await act(async () => vi.advanceTimersByTimeAsync(1_000));
  expect(result.current.isServerStarting).toBe(false);
  expect(sockets).toHaveLength(1);
  act(() => sockets[0].onopen?.());
  expect(result.current.isLoading).toBe(false);
  expect(result.current.isServerDown).toBe(false);
});

it("checks the boot phase again before calling an early disconnect an outage", async () => {
  const getBootPhase = vi.mocked(commands.getBootPhase);
  getBootPhase.mockResolvedValue({ ...readyPhase, phase: "idle" });
  const { result } = renderHook(() => useHealthCheck());
  await act(async () => {});
  act(() => sockets[0].onclose?.(new CloseEvent("close", { code: 1006 })));

  getBootPhase.mockResolvedValue({ ...readyPhase, phase: "migrating_database" });
  await act(async () => vi.advanceTimersByTimeAsync(5_000));
  expect(result.current.isServerStarting).toBe(true);
  expect(result.current.isServerDown).toBe(false);
  expect(sockets).toHaveLength(1);
});
