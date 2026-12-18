// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
"use client";

import { useMemo, useState } from "react";
import { useGT } from "gt-react";
import { ChevronLeft, ChevronRight, Clock3, Search, Users, X } from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import type { Meeting } from "@/lib/hooks/use-meetings";
import { useUiLocale } from "@/lib/i18n/provider";

export interface MeetingPickerProps {
	meetings: Meeting[];
	day?: Date;
	onDayChange?: (delta: number) => void;
	atStart?: boolean;
	atEnd?: boolean;
	selectedMeeting: string;
	onMeetingChange: (id: string) => void;
	onTranscript?: (id: string) => void;
}

export function MeetingPicker({ meetings, day, onDayChange, atStart, atEnd, selectedMeeting, onMeetingChange, onTranscript }: MeetingPickerProps) {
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

	const minutes = (m: Meeting) => Math.max(1, Math.round((m.endTime.getTime() - m.startTime.getTime()) / 60000));
	const iconButton = "grid size-8 shrink-0 place-items-center rounded-md hover:bg-muted disabled:opacity-30";
	return (
		<Dialog.Root open={open} onOpenChange={value => {
			setOpen(value);
			if (!value) setQuery("");
		}}>
			<Dialog.Trigger asChild>
				<button type="button" data-testid="timeline-meetings" aria-label={ui("Meetings")} title={ui("Meetings")}
					className={iconButton}>
					<Users className="size-4" fill={active ? "currentColor" : "none"} />
				</button>
			</Dialog.Trigger>
			<Dialog.Portal>
				<Dialog.Overlay className="fixed inset-0 z-[199] bg-black/10" />
				<Dialog.Content aria-describedby={undefined} onWheel={e => e.stopPropagation()}
					className="fixed bottom-3 right-3 top-20 z-[200] flex w-[min(470px,calc(100vw-24px))] min-[1180px]:top-3 min-[1180px]:w-[min(470px,calc(50vw-220px))] flex-col overflow-hidden rounded-xl border bg-popover text-sm text-popover-foreground shadow-xl outline-none">
					<div className="flex h-[54px] shrink-0 items-center justify-between border-b px-5">
						<Dialog.Title className="font-semibold">{ui("Meetings")}</Dialog.Title>
						<Dialog.Close aria-label={ui("Close")} className={iconButton}><X className="size-4" /></Dialog.Close>
					</div>
					<div className="flex min-h-0 flex-1 flex-col px-5">
						{day && <div className="flex h-[58px] shrink-0 items-center justify-between font-semibold">
							<button aria-label={ui("Previous day")} disabled={!onDayChange || atStart} onClick={() => onDayChange?.(-1)} className={iconButton}><ChevronLeft className="size-4" /></button>
							{day.toLocaleDateString(locale, { weekday: "short", month: "short", day: "numeric" })}
							<button aria-label={ui("Next day")} disabled={!onDayChange || atEnd} onClick={() => onDayChange?.(1)} className={iconButton}><ChevronRight className="size-4" /></button>
						</div>}
						{(calls.length > 0 || query) && <label className="flex items-center gap-2 rounded-lg border bg-muted/50 px-3 focus-within:ring-1 focus-within:ring-ring">
							<Search className="size-4 text-muted-foreground" />
							<input type="search" value={query} onChange={event => setQuery(event.target.value)}
								aria-label={ui("Search meetings")} placeholder={ui("Find a call, person or phrase")}
								className="h-9 min-w-0 flex-1 bg-transparent outline-none" />
						</label>}
						{active && <button className="pt-3 text-left text-xs underline underline-offset-4" onClick={() => select("all")}>
							{ui("Clear meeting filter")}
						</button>}
						{matches.length === 0 ? <p role="status" className="m-auto p-6 text-center text-muted-foreground">
							{calls.length ? ui("No matching meetings") : ui("No meetings detected on this day")}
						</p> : <>
							<div className="pb-2 pt-4 font-mono text-[11px] uppercase text-muted-foreground">
								{matches.length} {matches.length === 1 ? ui("Meeting") : ui("Meetings")} · {matches.reduce((n, item) => n + minutes(item.meeting), 0)} {ui("min")}
							</div>
							<div key={dayKey} className="min-h-0 overflow-y-auto overscroll-contain">
								{matches.map(({ meeting, names, excerpt }) => (
									<div key={meeting.id} className="flex items-center gap-1 border-t hover:bg-muted data-[active=true]:bg-muted" data-active={selectedMeeting === meeting.id}>
										<button type="button" title={onTranscript ? ui("Transcript") : ui("Show in timeline")}
											onClick={() => select(meeting.id, onTranscript ?? onMeetingChange)}
											className="flex h-[78px] min-w-0 flex-1 items-center gap-3 text-left focus-visible:bg-muted">
											<span className="w-[54px] shrink-0 font-mono text-[13px]">
												{meeting.startTime.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}
												<span className="mt-1 block text-[11px] text-muted-foreground">{minutes(meeting)}m</span>
											</span>
											<span className="min-w-0 flex-1">
												<span className="block truncate text-[15px] font-semibold">{names || ui("Meeting")}</span>
												<span className="mt-1 block truncate text-[13px] text-muted-foreground">{excerpt}</span>
											</span>
											<ChevronRight className="size-4 text-muted-foreground" />
										</button>
										<button type="button" onClick={() => select(meeting.id)}
											aria-label={ui("Show in timeline")} title={ui("Show in timeline")} className={iconButton}>
											<Clock3 className="size-4 text-muted-foreground" />
										</button>
									</div>
								))}
							</div>
						</>}
					</div>
				</Dialog.Content>
			</Dialog.Portal>
		</Dialog.Root>
	);
}
