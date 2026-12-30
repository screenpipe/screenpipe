// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import React, { useEffect, useState } from "react";
import {
  X,
  Video,
  PhoneOff,
  NotebookPen,
  AudioLines,
  ArrowUpRight,
  CalendarClock,
  Monitor,
  HardDrive,
  Minus,
  Link2,
  ChevronRight,
} from "lucide-react";
import { meetings, stamp } from "./meetings";

const [sync, review] = meetings[0];
export const scenarios = {
  upcoming: [
    "Meeting in 2 minutes",
    "Operations sync · Meet · 09:14 – 09:35",
    "Join and take notes",
  ],
  detected: [
    "Meeting detected",
    "Saving Operations sync for transcription.",
    "Open note",
    "Open note + HD",
  ],
  room: [
    "New meeting detected",
    "You switched rooms. Keep recording in Operations sync or start a separate note for Spring campaign review?",
    "Start new note",
    "Keep together",
  ],
  delay: [
    "Transcript delayed",
    "Audio is still recording. Keep the meeting open while Screenpipe retries.",
    "Open note",
  ],
  recap: [
    "Meeting notes ready",
    "Operations sync · One decision and two follow-ups",
    "Review notes",
  ],
  audio: [
    "Meeting audio unavailable",
    "Microphone capture is off. Check audio settings before your next call.",
    "Review audio",
  ],
  display: [
    "Display connected",
    "Studio Display is available. Choose which screens to record.",
    "Choose displays",
  ],
  summary: [
    "Daily summary ready",
    "Review your meetings, decisions and follow-ups for Tuesday.",
    "Read summary",
  ],
  disk: [
    "Recording stopped",
    "Your disk is almost full. Free up space to resume capture.",
    "Review storage",
  ],
  meeting: ["Meeting link", "Operations sync", "screenpipe://meeting/14"],
  live: ["Live note link", "Operations sync", "screenpipe://meeting/14?live=1"],
  frame: ["Frame link", "Invoice 4821.pdf · 10:04", "screenpipe://frame/4821"],
  time: [
    "Timestamp link",
    "Freight decision · 09:26",
    "screenpipe://timeline?timestamp=2026-12-15T09:26:00Z",
  ],
  range: [
    "Time range link",
    "Operations sync · 09:14 – 09:35",
    "screenpipe://timeline?start_time=2026-12-15T09:14:00Z&end_time=2026-12-15T09:35:00Z",
  ],
  storage: [
    "Storage settings link",
    "Storage & retention",
    "screenpipe://settings?section=storage",
  ],
  missing: [
    "Unavailable frame",
    "Older invoice · Dec 1",
    "screenpipe://frame/104",
  ],
};
export function EventPicker({ trigger }) {
  return (
    <label>
      Trigger event
      <select
        aria-label="Trigger event"
        value=""
        onChange={(e) => trigger(e.target.value)}
      >
        <option disabled value="">
          Choose scenario…
        </option>
        {["Notifications", "Deep links"].map((group, i) => (
          <optgroup key={group} label={group}>
            {Object.entries(scenarios)
              .filter(([, v]) => +v[2].startsWith("screenpipe:") === i)
              .map(([id, [label]]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}
export function DesktopEvent({
  id,
  entries,
  update,
  route,
  exit,
  icon,
  clock,
}) {
  const [step, set] = useState(id === "open-live" ? "joined" : id),
    [show, open] = useState(id === "open-live"),
    [hd, quality] = useState(false),
    [elapsed, tick] = useState(0),
    [split, separate] = useState(false),
    [dismissed, dismiss] = useState(false);
  const m = split ? review : sync;
  const [title, body, action, alt] =
    step === "delay" && elapsed >= 10
      ? [
          "Transcript caught up",
          "Operations sync is transcribing normally again.",
          "Open note",
        ]
      : step === "lost"
        ? [
            "Frame unavailable",
            "This frame is no longer on this computer. Look for another copy of the invoice.",
            "Search for invoice",
          ]
        : scenarios[step] || [];
  const link = action?.startsWith("screenpipe:");
  const calling = ["detected", "room", "delay", "joined"].includes(step);
  const waiting = step === "delay" && elapsed < 10;
  const turns = m.turns.slice(
    0,
    waiting ? 1 : Math.min(5, 2 + Math.floor(elapsed / 5)),
  );
  const data = entries[m.id] || { notes: "", done: [] };
  useEffect(() => {
    if (!calling || elapsed >= 15) return;
    const t = setInterval(() => tick((v) => Math.min(v + 1, 15)), 1000);
    return () => clearInterval(t);
  }, [calling, elapsed >= 15]);
  useEffect(() => {
    clock(
      step === "upcoming"
        ? "9:12 AM"
        : step === "recap"
          ? stamp(m.end) + " AM"
          : calling
            ? stamp(turns.at(-1).time) + " AM"
            : "5:30 PM",
    );
  }, [step, m, turns.length]);
  function start(second = false) {
    if (step === "lost") return route("search");
    if (["audio", "display", "summary"].includes(step)) return route(step);
    if (link) {
      location.hash = action;
      return;
    }
    if (step === "disk") return route("disk");
    if (step === "recap") return route("meeting", m);

    if (step === "room") {
      separate(!second);
      if (!second) tick(0);
    }
    if (step === "detected") quality(second);
    if (step !== "delay") set("joined");
    open(true);
    dismiss(false);
  }
  function end() {
    set("recap");
    dismiss(false);
    open(false);
  }
  const Icon =
    step === "audio"
      ? AudioLines
      : step === "display"
        ? Monitor
        : step === "summary"
          ? NotebookPen
          : step === "upcoming"
            ? CalendarClock
            : step === "disk"
              ? HardDrive
              : step === "recap"
                ? NotebookPen
                : Video;
  return (
    <>
      {calling && (
        <div className={"activeCall " + (show ? "withNotes" : "")}>
          <section className="callStage">
            <header>
              <Video />
              {m.app} <span>·</span> {m.title}
            </header>
            <div className="attendees">
              {m.names.map((name, i) => (
                <div key={name}>
                  <b>
                    {name
                      .split(" ")
                      .map((n) => n[0])
                      .join("")}
                  </b>
                  <span>
                    {name}
                    {i === 0 ? " (you)" : ""}
                  </span>
                </div>
              ))}
            </div>
            <footer>
              <button
                aria-pressed={show}
                onClick={() => {
                  open(!show);
                  dismiss(true);
                }}
              >
                <NotebookPen />
                {show ? "Hide notes" : "Open notes"}
              </button>
              <button className="hangup" onClick={end}>
                <PhoneOff />
                End meeting
              </button>
            </footer>
          </section>
          {show && (
            <section className="livePad">
              <header>
                <img src="mark.svg" alt="" />
                Screenpipe
                <button
                  aria-label="Minimize live note"
                  onClick={() => open(false)}
                >
                  <Minus />
                </button>
              </header>
              <div className="liveBody">
                <small>
                  <i />
                  Live {hd ? "· HD" : ""} · {stamp(m.start)} · {m.app}
                </small>
                <h2>{m.title}</h2>
                <textarea
                  aria-label="Live meeting notes"
                  placeholder="Jot down a thought…"
                  value={data.notes}
                  onChange={(e) =>
                    update({
                      ...entries,
                      [m.id]: { ...data, notes: e.target.value },
                    })
                  }
                />
                <div className="liveCaption">
                  <AudioLines />
                  {waiting
                    ? "Transcript delayed · Retrying…"
                    : "Live transcript"}
                </div>
                <div aria-live="polite">
                  {turns.map((t) => (
                    <p key={t.time}>
                      <strong>{t.name}</strong> <time>{stamp(t.time)}</time>
                      <br />
                      {t.text}
                    </p>
                  ))}
                </div>
              </div>
            </section>
          )}
        </div>
      )}
      {!show && !dismissed && step !== "joined" && (
        <aside
          className={"eventToast " + (link ? "linkCard" : "")}
          role="region"
          aria-label={link ? "Shared link" : "Screenpipe notification"}
        >
          <header>
            <img alt="" src={icon} />
            {link ? "Messages · Sam Patel" : "Screenpipe"}
            <span>now</span>
            <button
              aria-label="Dismiss"
              onClick={() => (calling ? dismiss(true) : exit())}
            >
              <X />
            </button>
          </header>
          <button className="eventBody" onClick={() => start()}>
            {link ? <Link2 /> : <Icon />}
            <span>
              <b>{link ? body : title}</b>
              {link
                ? action
                : step === "recap" && split
                  ? m.title + " · Review your notes"
                  : body}
            </span>
            {link && <ArrowUpRight />}
          </button>
          {!link && (
            <footer>
              <button onClick={() => start()}>
                {action}
                <ChevronRight />
              </button>
              {alt && <button onClick={() => start(true)}>{alt}</button>}
            </footer>
          )}
        </aside>
      )}
    </>
  );
}
