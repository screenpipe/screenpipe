// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import { renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import {
  storeUpdatesEnabled,
  updateStorePipes,
  useStorePipeUpdates,
} from "./use-store-pipe-updates";

const { request, capture, logs } = vi.hoisted(() => ({
  request: vi.fn(),
  capture: vi.fn(),
  logs: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/lib/api", () => ({ localFetch: request }));
vi.mock("posthog-js", () => ({ default: { capture } }));
vi.mock("@/lib/utils/tauri", () => ({ commands: { writeBrowserLogs: logs } }));

it("waits for readiness, coalesces tab and startup checks, then retries on reconnect", async () => {
  const updated = {
    slug: "digital-clone",
    pipe_name: "digital-clone",
    from_version: 7,
    to_version: 8,
  };
  request
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(
      Response.json({
        auto_updated: [updated],
        skipped_modified: [{ slug: "edited", installed_version: 1 }],
        errors: [],
      }),
    );
  const { rerender, unmount } = renderHook(
    (ready) => useStorePipeUpdates(ready),
    { initialProps: false },
  );
  window.dispatchEvent(new Event("online"));
  expect(request).not.toHaveBeenCalled();
  rerender(true);
  await updateStorePipes();
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith("/pipes/store/auto-update", {
    method: "POST",
  });
  expect(logs).toHaveBeenCalledWith([
    expect.objectContaining({ message: expect.stringContaining("HTTP 503") }),
  ]);
  expect(capture).not.toHaveBeenCalled();
  window.dispatchEvent(new Event("online"));
  await waitFor(() =>
    expect(capture).toHaveBeenCalledWith("pipe_updated_from_store", {
      slug: "digital-clone",
      from_version: 7,
      to_version: 8,
      automatic: true,
    }),
  );
  expect(capture).toHaveBeenCalledTimes(1);
  rerender(false);
  window.dispatchEvent(new Event("online"));
  unmount();
  expect(request).toHaveBeenCalledTimes(2);
});

it("respects opt-out and never acts on defaults before settings load successfully", () => {
  expect(storeUpdatesEnabled(false, null, true)).toBe(false);
  expect(storeUpdatesEnabled(true, "settings unavailable", true)).toBe(false);
  expect(storeUpdatesEnabled(true, null, false)).toBe(false);
  expect(storeUpdatesEnabled(true, null, undefined)).toBe(true);
});
