// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
"use client";

import { useMemo, useState } from "react";
import { useGT } from "gt-react";
import { Check, ChevronRight, Search, Video, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Meeting } from "@/lib/hooks/use-meetings";
import { useUiLocale } from "@/lib/i18n/provider";

export interface MeetingPickerProps {
	meetings: Meeting[];
	day?: Date;
	selectedMeeting: string;
	onMeetingChange: (id: string) => void;
	onTranscript?: (id: string) => void;
}

export function MeetingPicker({ meetings, day, selectedMeeting, onMeetingChange, onTranscript }: MeetingPickerProps) {
	const ui = useGT();
	const locale = useUiLocale();
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");
	const active = selectedMeeting !== "all";

	function select(id: string, action = onMeetingChange) {
		action(id);
		setOpen(false);
		setQuery("");
	}

	// Only inspect transcripts while the picker is in use. No extra engine query.
	const needle = query.trim().toLocaleLowerCase(locale);
	const dayKey = day?.toDateString();
	const calls = useMemo(() => !dayKey ? meetings : meetings.filter(call =>
		call.startTime.toDateString() === dayKey || call.endTime.toDateString() === dayKey
	), [meetings, dayKey]);
	const matches = useMemo(() => open ? calls.flatMap((meeting) => {
		// Older recordings can group several named speakers under one audio device.
		const labels = new Set(Array.from(meeting.speakers.values(), (speaker) => speaker.name));
		for (const entry of meeting.audioEntries) {
			if (entry.speaker_id == null && entry.speaker_name) labels.add(entry.speaker_name);
		}
		const names = Array.from(labels).join(", ");
		const entry = needle && !names.toLocaleLowerCase(locale).includes(needle)
			? meeting.audioEntries.find((item) => item.transcription.toLocaleLowerCase(locale).includes(needle))
			: meeting.audioEntries[0];
		return entry ? [{ meeting, names, excerpt: entry.transcription }] : [];
	}) : [], [open, calls, needle, locale]);

	return (
		<Popover open={open} onOpenChange={(value) => {
			setOpen(value);
			if (!value) setQuery("");
		}}>
			<PopoverTrigger asChild>
				<button type="button" data-testid="timeline-meetings" aria-label={ui("Meetings")} title={ui("Meetings")} className="flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium hover:bg-foreground/10 aria-expanded:bg-foreground/10">
					<Video className="h-4 w-4" />
					{active && <Check className="h-3 w-3" aria-label={ui("Filtered")} />}
				</button>
			</PopoverTrigger>
			<PopoverContent onWheel={(event) => event.stopPropagation()} align="end" sideOffset={10} collisionPadding={12} aria-label={ui("Meetings")}
				className="z-[200] flex max-h-[var(--radix-popover-content-available-height)] w-[min(360px,calc(100vw-24px))] flex-col overflow-hidden rounded-lg p-0 shadow-xl">
				<div className="flex items-center justify-between px-4 pt-3">
					<h2 className="text-sm font-semibold">{ui("Meetings")}</h2>
					{day && <span className="text-xs text-muted-foreground">{day.toLocaleDateString(locale, { weekday: "short", month: "short", day: "numeric" })}</span>}
					<button type="button" aria-label={ui("Close")} onClick={() => { setOpen(false); setQuery(""); }}
						className="rounded-md p-1.5 hover:bg-muted"><X className="h-4 w-4" /></button>
				</div>
				<label className="mx-4 my-3 flex items-center gap-2 rounded-md border bg-muted/50 px-3 focus-within:ring-1 focus-within:ring-ring">
					<Search className="h-4 w-4 text-muted-foreground" />
					<input type="search" value={query} onChange={(event) => setQuery(event.target.value)}
						aria-label={ui("Search meetings")} placeholder={ui("Search speakers or transcripts")}
						className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none" />
				</label>
				{active && <button type="button" className="px-4 pb-3 text-left text-xs underline underline-offset-4" onClick={() => select("all")}>
					{ui("Clear meeting filter")}
				</button>}
				<div className="min-h-0 divide-y overflow-y-auto overscroll-contain border-t">
					{matches.length === 0 && <p role="status" className="p-6 text-center text-sm text-muted-foreground">
						{calls.length ? ui("No matching meetings") : ui("No meetings detected on this day")}
					</p>}
					{matches.map(({ meeting, names, excerpt }) => {
						const selected = selectedMeeting === meeting.id;
						return (
							<div key={meeting.id} className="flex items-center pr-2">
							<button type="button" aria-pressed={selected}
								onClick={() => select(selected ? "all" : meeting.id)}
								className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left hover:bg-muted focus-visible:bg-muted aria-pressed:bg-muted">
								<span className="shrink-0 text-xs tabular-nums">
									{meeting.startTime.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })}
									<span className="mt-1 block text-muted-foreground">
										{Math.max(1, Math.round((meeting.endTime.getTime() - meeting.startTime.getTime()) / 60000))} {ui("min")}
									</span>
								</span>
								<span className="min-w-0 flex-1">
									<span className="block truncate text-sm font-medium">{names}</span>
									<span className="block truncate text-xs text-muted-foreground">{excerpt}</span>
								</span>
								{selected ? <Check className="h-4 w-4" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
							</button>
							{onTranscript && (
								<button type="button" onClick={() => select(meeting.id, onTranscript)}
									className="rounded-md px-2 py-2 text-xs hover:bg-muted">
									{ui("Transcript")}
								</button>
							)}
							</div>
						);
					})}
				</div>
			</PopoverContent>
		</Popover>
	);
}
