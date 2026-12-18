// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import React from "react";
import { render } from "@/lib/i18n/test-utils";
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Meeting } from "@/lib/hooks/use-meetings";
import { MeetingPicker } from "./meeting-picker";

const meeting: Meeting = {
	id: "call",
	startTime: new Date(2026, 11, 15, 10),
	endTime: new Date(2026, 11, 15, 10, 15),
	durationSecs: 50,
	speakers: new Map([["a", { name: "Elena", durationSecs: 30 }]]),
	frameIndexRange: { first: 0, last: 1 },
	audioEntries: ["Hello", "Shipping changes"].map((transcription, frameIndex) => ({
		transcription, frameIndex, frameTimestamp: new Date(), device_name: "mic",
		is_input: true, audio_file_path: "", duration_secs: 25, start_offset: 0,
		audio_chunk_id: frameIndex,
	})),
};

function showPicker(selectedMeeting = "all", meetings = [meeting]) {
	const change = vi.fn();
	render(<MeetingPicker meetings={meetings} selectedMeeting={selectedMeeting} onMeetingChange={change} />);
	fireEvent.click(screen.getByRole("button", { name: "Meetings" }));
	return change;
}

describe("timeline meeting picker", () => {
	it("matches a speaker and later transcript entries, then selects the meeting", () => {
		const change = showPicker();
		const input = screen.getByRole("searchbox");
		fireEvent.change(input, { target: { value: "unknown" } });
		expect(screen.getByText("No matching meetings")).toBeVisible();
		fireEvent.change(input, { target: { value: "elena" } });
		expect(screen.getByText("Hello")).toBeVisible();
		fireEvent.change(input, { target: { value: " SHIPPING " } });
		fireEvent.click(screen.getByText("Shipping changes"));
		expect(change).toHaveBeenCalledWith("call");
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("finds another named speaker on the same device without speaker IDs", () => {
		showPicker("all", [{ ...meeting, audioEntries: meeting.audioEntries.map((entry, i) => ({
			...entry, speaker_name: i ? "Ravi" : "Elena",
		})) }]);
		fireEvent.change(screen.getByRole("searchbox"), { target: { value: "ravi" } });
		expect(screen.getByText("Elena, Ravi")).toBeVisible();
	});

	it("keeps the clear action accessible when no results match", () => {
		const change = showPicker("call");
		fireEvent.change(screen.getByRole("searchbox"), { target: { value: "unknown" } });
		fireEvent.click(screen.getByText("Clear meeting filter"));
		expect(change).toHaveBeenCalledWith("all");
	});

	it("shows calls from the displayed day and opens the requested transcript", () => {
		const transcript = vi.fn();
		const previous = { ...meeting, id: "yesterday", startTime: new Date(2026, 11, 14), endTime: new Date(2026, 11, 14, 1) };
		render(<MeetingPicker meetings={[previous, meeting]} selectedMeeting="all" day={meeting.startTime}
			onMeetingChange={vi.fn()} onTranscript={transcript} />);
		fireEvent.click(screen.getByRole("button", { name: "Meetings" }));
		fireEvent.click(screen.getByText("Elena"));
		expect(transcript).toHaveBeenCalledWith("call");
	});

	it("keeps the day picker in the drawer and jumps with the clock without opening a transcript", () => {
		const change = vi.fn();
		const transcript = vi.fn();
		const move = vi.fn();
		render(<MeetingPicker meetings={[meeting]} selectedMeeting="all" day={meeting.startTime}
			onDayChange={move} atEnd onMeetingChange={change} onTranscript={transcript} />);
		fireEvent.click(screen.getByRole("button", { name: "Meetings" }));
		expect(screen.getByRole("dialog", { name: "Meetings" })).toHaveTextContent("1 Meeting · 15 min");
		expect(screen.getByRole("button", { name: "Next day" })).toBeDisabled();
		fireEvent.click(screen.getByRole("button", { name: "Previous day" }));
		expect(move).toHaveBeenCalledWith(-1);
		fireEvent.click(screen.getByRole("button", { name: "Show in timeline" }));
		expect(change).toHaveBeenCalledWith("call");
		expect(transcript).not.toHaveBeenCalled();
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("distinguishes an empty day from an unsuccessful search", () => {
		showPicker("all", []);
		expect(screen.getByText("No meetings detected on this day")).toBeVisible();
	});
});
