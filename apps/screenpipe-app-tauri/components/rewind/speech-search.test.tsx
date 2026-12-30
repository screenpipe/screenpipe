// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import React from "react";
import { render } from "@/lib/i18n/test-utils";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SpeechSearch } from "./speech-search";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ localFetch: request }));
const timestamp = "2026-12-15T12:15:00Z";
const result = { content: { timestamp, transcription: "Check the invoice", speaker_name: "Sam" } };

describe("speech search", () => {
  beforeEach(() => { request.mockReset(); });

  it("limits the audio query to the selected local day and opens the exact moment", async () => {
    request.mockResolvedValue(Response.json({ data: [result] }));
    const navigate = vi.fn();
    render(<SpeechSearch query="invoice" date="2026-12-15" navigate={navigate} />);
    fireEvent.click(await screen.findByText("Check the invoice"));
    expect(navigate).toHaveBeenCalledWith(timestamp);
    const params = new URL(request.mock.calls[0][0], "http://localhost").searchParams;
    expect(params.get("content_type")).toBe("audio");
    expect(params.get("q")).toBe("invoice");
    expect(params.get("start_time")).toBe(new Date(2026, 11, 15).toISOString());
    expect(params.get("end_time")).toBe(new Date(2026, 11, 15, 23, 59, 59, 999).toISOString());
  });

  it("distinguishes an engine error from a successful empty search", async () => {
    request.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(Response.json({ data: [] }));
    render(<SpeechSearch query="invoice" date={null} navigate={vi.fn()} />);
    fireEvent.click(await screen.findByText(/Try again/));
    expect(await screen.findByText(/No matching speech/)).toBeVisible();
  });

  it("cancels the request when the search closes", async () => {
    request.mockImplementation(() => new Promise(() => {}));
    const { unmount } = render(<SpeechSearch query="invoice" date={null} navigate={vi.fn()} />);
    await waitFor(() => expect(request).toHaveBeenCalled());
    unmount();
    expect(request.mock.calls[0][1].signal.aborted).toBe(true);
  });
});
