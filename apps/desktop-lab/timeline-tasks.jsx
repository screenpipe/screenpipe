// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import React from "react";
import { Check, LoaderCircle, ChevronRight } from "lucide-react";
import { stamp } from "./meetings";

// Product Lab only. Entries describe simulated operations, never invoke a service.
export function ToolLog({ steps, progress = steps?.length, stopped, live }) {
  if (!steps?.length) return null;
  const running = progress < steps.length && !stopped;
  const rows = steps
    .slice(0, progress + Number(running))
    .map(([name, value], i) => (
      <div key={i} className="tcStep">
        {i === progress ? <LoaderCircle className="tcSpin" /> : <Check />}
        <span>{name}</span>
        {i < progress && <small>{value}</small>}
      </div>
    ));
  return running || live ? (
    <div className="tcTools" role="status">
      {rows}
    </div>
  ) : (
    <details className="tcTools">
      <summary>
        <ChevronRight />
        {progress} tool {progress === 1 ? "call" : "calls"}
        {stopped ? " · stopped" : ""}
      </summary>
      {rows}
    </details>
  );
}
export const groups = [
  "Meetings & audio",
  "Find & recover",
  "Recording & privacy",
  "Create & automate",
];
export function tasksFor({
  minute,
  day,
  range,
  items,
  calls,
  meeting: m,
  preview,
  paused,
  full,
  filtered,
  win,
  latest,
}) {
  const [app, title] = preview(minute);
  const current = items.findLast((x) => x[7] <= minute) ||
    items[0] || [stamp(minute), app, title, null, null, null, null, minute];
  const inCall = calls.find((c) => c.start <= minute && minute < c.end);
  const next = calls.find((c) => c.start >= (m?.end ?? 0)) || calls.at(-2);
  const when = stamp(minute),
    file =
      items.findLast(
        (x) =>
          x[7] <= minute &&
          ["Excel", "Word", "Preview", "PowerPoint", "Files"].includes(x[1]),
      ) ||
      items.find((x) => x[1] === "Excel") ||
      current;
  const browser = items.find((x) => x[1] === "Safari");
  const target =
    browser && app === "Safari" ? "Northstar’s purchasing site" : app;
  const anchor = range?.[0] ?? Math.max(2, minute - 30),
    end = range?.[1] ?? minute;
  const period = stamp(anchor) + " – " + stamp(end);
  const frames = items.filter(
    (x, i) => x[7] <= end && (items[i + 1]?.[7] ?? Infinity) > anchor,
  );
  if (!frames.length) frames.push(current);
  const steps = frames
    .slice(-5)
    .map(
      (x, i) =>
        i +
        1 +
        ". " +
        stamp(Math.max(anchor, x[7])) +
        " · Open “" +
        x[2] +
        "” in " +
        x[1] +
        ".",
    )
    .join("\n");
  const quote = m?.turns[1];
  const call = m?.title || "today’s call",
    start = m ? stamp(m.start) : when;
  const invoice = day == 15 && minute >= 35 && minute < 96;

  const checklist =
    invoice && !range && minute >= 64
      ? "1. Open purchase order 4821 and check the approved total ($1,200).\n2. Compare the $1,250 invoice against the order.\n3. Flag the $50 freight charge for approval."
      : steps;
  const base = [
    ["frame-context", app + " · " + when],
    ["activity-summary", period],
  ];
  const audio = [
    [
      "health-check",
      paused ? "Paused" : full ? "Storage full" : "Recorder online",
    ],
    ["list-audio-devices", "Mic + system audio"],
  ];
  const callTools = [
    ["list-meetings", "Dec " + day + " · " + calls.length],
    ["get-meeting", call + " · " + start],
  ];
  const make = (
    id,
    label,
    match,
    tools,
    body,
    action,
    outcome,
    tool,
    time,
  ) => ({
    id,
    label,
    match,
    tools,
    body,
    action,
    outcome,
    tool,
    time,
    group: id <= 6 ? 0 : id <= 11 ? 1 : id <= 17 ? 2 : 3,
  });
  const list = [
    make(
      1,
      "Why is my last meeting missing?",
      /missing.*(call|meeting)|where.*meeting|meeting.*(missing|here|show)|didn.t.*record|why.*meeting.*record|recording gap/i,
      [
        ["check-calendar", "Design handoff · 09:00"],
        ["list-meetings", "No matching entry"],
        ["search-audio", "09:00 – 09:12 · 12 min"],
        ["check-detection", "No calendar match"],
      ],
      "I found 12 minutes of audio for Design handoff, but it never became a meeting. I can turn the audio into a meeting with a transcript.",
      "Recover meeting",
      "Design handoff · 09:00–09:12\nI rebuilt the meeting from the audio. The note includes the discussion about the mobile crops and the handoff to design.",
      "create-meeting",
    ),
    make(
      2,
      "Why can I only hear myself?",
      /only hear|one.sided|other side|missing audio|hear them|no sound/i,
      [
        ["inspect-audio", call],
        ["check-channel", "Microphone · active"],
        ["check-channel", "System audio · silent"],
        ["list-audio-devices", "Headset detected"],
      ],
      "Your mic was active, but the other side of the call was silent. The output switched to your headset. I can test both channels before your next call.",
      "Run audio test",
      "The headset and system audio both passed the test. The missing side of the earlier call can’t be recovered from this recording.",
      "test-audio",
    ),
    make(
      3,
      "Retranscribe this in French",
      /transcrib|transcript.*(bad|wrong|french|terrible)|in french/i,
      [...callTools, ["detect-language", "English → French"]],
      "I hear English in " +
        call +
        ". I can transcribe the audio again and translate it into French, keeping the original alongside it.",
      "Preview in French",
      m?.id === "0-14"
        ? "09:15 · « Non. Mets en attente les factures qui incluent des frais de transport non approuvés. »\nThe original transcript is preserved."
        : "French preview · " +
            call +
            "\n« Voici le compte rendu de notre réunion. »\nThe English track stays available.",
      "transcribe-audio",
      quote?.time,
    ),
    make(
      4,
      "Merge these meetings or split one",
      /merge|split|same call|combine.*meeting/i,
      callTools,
      next
        ? "I found " +
            call +
            " and " +
            next.title +
            ". I can combine their notes in time order, or split " +
            call +
            " at " +
            stamp(m.turns[2].time) +
            "."
        : "I can split " +
            call +
            " at " +
            stamp(m?.turns[2]?.time ?? minute) +
            ".",
      next ? "Merge meetings" : "Split meeting",
      next
        ? call + " + " + next.title + "\n" + m.summary + "\n" + next.summary
        : "I separated the two sections and kept their timestamps.",
      "update-meeting",
    ),
    make(
      5,
      "Stop treating YouTube as a meeting",
      /youtube|false positive|not a meeting/i,
      [
        ["check-detection", "Browser audio · 18 min"],
        ["inspect-window", "YouTube · playback"],
        ["check-microphone", "No input"],
      ],
      "The browser was playing a video with no microphone activity. I can ignore YouTube for automatic meeting detection and still record the page.",
      "Ignore for meetings",
      "YouTube playback will no longer start a meeting in this demo. You can still start one manually.",
      "update-meeting-rules",
    ),
    make(
      6,
      "Is everything recording properly?",
      /properly|before.*call|health|ready|test.*(mic|audio)|recording (on|working)|am i recording|capture gap/i,
      [
        ...audio,
        ["list-monitors", "2 displays"],
        ["check-storage", full ? "No space" : "42 GB free"],
      ],
      paused
        ? "Capture is paused. Resume it before your next call."
        : full
          ? "Storage is full. Review retention before recording again."
          : "Both audio channels are active, both displays are available and there’s 42 GB free. Want a quick transcription test?",
      paused
        ? "Resume capture"
        : full
          ? "Review storage"
          : "Test transcription",
      paused
        ? "Capture resumed."
        : full
          ? "Video takes up the most space. Try a shorter video retention window."
          : "I heard “Testing, one, two” on the mic and detected playback on the system channel.",
      paused
        ? "control-recording"
        : full
          ? "storage-usage"
          : "test-transcription",
    ),
    make(
      7,
      "Why can’t I find this in search?",
      /can.t find|no results|search|find this|empty result/i,
      [
        ["inspect-filters", filtered ? "Active filters" : "Current window"],
        ["keyword-search", invoice ? "4821" : "Broader time range"],
        ["search-content", "Screen text + audio"],
      ],
      invoice
        ? "The PDF says “Invoice 4821” but the earlier email calls it “Invoice from Northstar.” I found both by searching the order number."
        : "I broadened the time window and checked the screen text. The closest moment is “" +
            title +
            "” in " +
            app +
            ".",
      "Show related moments",
      frames.map((x) => stamp(x[7]) + " · " + x[2]).join("\n"),
      "frame-context",
      invoice ? 46 : current[7],
    ),
    make(
      8,
      "Reopen " + file[2],
      /reopen|spreadsheet|find.*(file|pdf|document)/i,
      [
        ["search-content", file[1]],
        ["frame-context", file[2]],
      ],
      "I found “" +
        file[2] +
        "” in " +
        file[1] +
        " at " +
        stamp(file[7]) +
        ". I can take you back to that screen.",
      "Open captured frame",
      "Here’s the saved view of " + file[2] + ".",
      "open-frame",
      file[7],
    ),
    make(
      9,
      "What was I doing before I got interrupted?",
      /interrupt|pick up|resume.*work|left off|where was i/i,
      base,
      invoice
        ? "You were reconciling Northstar’s invoice against the $1,200 purchase order. The extra $50 for freight still needs approval."
        : "You were working on “" +
            frames[0][2] +
            "” in " +
            frames[0][1] +
            ". Here’s how you got to this point.",
      "Restore context",
      steps,
      "list-recent-frames",
      frames[0][7],
    ),
    make(
      10,
      "Why is my other computer missing?",
      /other (mac|pc|device|computer)|sync/i,
      [
        ["synced-devices", "2 devices"],
        ["check-upload", "Laptop · up to date"],
        ["search-synced-content", "Index 14 min behind"],
      ],
      "Your laptop finished uploading. Search is still indexing the last 14 minutes. I can check the most recent searchable frame.",
      "Check latest frame",
      "The latest indexed frame is from " +
        stamp(Math.max(2, minute - 14)) +
        ". The remaining frames are still processing.",
      "check-sync",
    ),
    make(
      11,
      "Find the decision in " + call,
      /decision|agreed|price|quote|find.*moment/i,
      [
        ...callTools,
        ["search-transcript", quote ? stamp(quote.time) : "No transcript"],
      ],
      "In " + call + ", " + quote?.name + " said “" + quote?.text + "”",
      "Show next steps",
      m?.tasks.join("\n"),
      "get-meeting",
      quote?.time,
    ),
    make(
      12,
      app === "Safari"
        ? "Never record this website again"
        : "Exclude " + app + " from recording",
      /exclude|never record|stop recording (this|that)|hide this (site|app)/i,
      [
        ["frame-context", title],
        ["check-exclusions", "No matching rule"],
      ],
      "I can exclude " +
        target +
        " from future screen captures. Earlier recordings and meeting audio will stay as they are.",
      "Add exclusion",
      "Added " + target + " to the capture exclusions for this preview.",
      "update-exclusions",
    ),
    make(
      13,
      paused ? "Resume recording" : "Pause recording for 30 minutes",
      /pause|resume recording/i,
      [
        ["health-check", paused ? "Paused" : "Capturing"],
        ["check-timer", paused ? "Resume available" : "30 minutes"],
      ],
      paused
        ? "Ready to start capturing again?"
        : "I’ll pause screen and audio capture for 30 minutes, then resume both automatically.",
      paused ? "Resume recording" : "Pause for 30 min",
      paused
        ? "Screen and audio capture resumed."
        : "Recording paused. It will resume automatically in 30 minutes.",
      "control-recording",
    ),
    make(
      14,
      "Get storage under 20 GB",
      /storage|disk|space|gb\b/i,
      [
        ["storage-usage", "80 GB · 64 GB video"],
        ["estimate-retention", "7 days · 18.6 GB"],
      ],
      "Video accounts for 64 of 80 GB. Keeping seven days of video and retaining the transcripts would bring usage down to about 18.6 GB.",
      "Preview retention",
      "Estimated savings · 61.4 GB\nVideo older than seven days would expire. Audio and transcripts would stay. No files were removed.",
      "preview-retention",
    ),
    make(
      15,
      "Why is Screenpipe slowing down my computer?",
      /slow|performance|cpu|battery|overheat/i,
      [
        ["health-check", "CPU · 38%"],
        ["inspect-processes", "Transcription · 27%"],
        ["check-queue", "8 chunks"],
      ],
      "Transcription is catching up on eight audio chunks. I can lower its priority while you work. New transcripts will take longer.",
      "Use low power mode",
      "Background transcription now has lower priority in this preview. Screen capture stays on.",
      "set-performance",
    ),
    make(
      16,
      "Record only my external monitor and headset",
      /monitor|headset|external display/i,
      [
        ["list-monitors", "Built-in + Studio Display"],
        ["list-audio-devices", "Laptop mic + headset"],
      ],
      "I can limit capture to Studio Display and your headset mic. The laptop display and built-in mic will be excluded.",
      "Use these devices",
      "Studio Display and the headset mic are selected in the preview.",
      "select-devices",
    ),
    make(
      17,
      "What sensitive data did I capture?",
      /sensitive|privacy|private|redact|pii/i,
      [
        ["scan-captures", "Dec " + day],
        [
          "detect-sensitive-text",
          invoice ? "Invoice number + amount" : "Contact names",
        ],
        ["preview-masks", "2 matches"],
      ],
      invoice
        ? "I found an invoice number and an amount in the PDF. I can mask both in a copy."
        : "The capture contains contact names. I can mask them in a copy before sharing.",
      "Preview redaction",
      invoice
        ? "Invoice #•••• · Total $••••\nThe original PDF is unchanged."
        : "Contacts · •••• and ••••\nOnly the preview copy is masked.",
      "redact-preview",
      minute,
    ),
    make(
      18,
      "Turn this into a step-by-step guide",
      /guide|sop|step.by.step|how.to/i,
      [...base, ["group-steps", frames.length + " moments"]],
      "Here’s a draft for " + period + ".\n\n" + checklist,
      "Copy guide",
      checklist,
      "copy-guide",
    ),
    make(
      19,
      "Make a 30-second bug clip",
      /clip|video|bug report/i,
      [...base, ["check-redaction", "Hide names and notifications"]],
      "I can trim a 30-second clip starting at " +
        stamp(range?.[0] ?? minute) +
        " and mask notifications and names. Nothing will be shared.",
      "Preview clip",
      "00:00–00:30 · " +
        preview(range?.[0] ?? minute)[1] +
        "\nNames and notifications masked. The clip is ready for review in this demo.",
      "export-video",
      range?.[0] ?? minute,
    ),
    make(
      20,
      "Do this every Friday",
      /friday|automat|schedule|every week|pipe\b/i,
      [
        ["list-pipes", "No matching schedule"],
        ["preview-schedule", "Fridays · 16:00"],
      ],
      "Every Friday at 4 pm, I can " +
        (latest?.task === 18
          ? "draft a guide from the week’s activity"
          : "summarize the week’s meetings and open tasks") +
        " and save it to Notes. No email will be sent.",
      "Create weekly Pipe",
      "Friday review · Fridays at 16:00 → Notes. This schedule only exists in the demo.",
      "create-pipe",
    ),
  ];
  const ids = full
    ? [14, 6, 15]
    : paused
      ? [13, 6, 1]
      : range
        ? [18, 19, 17]
        : filtered
          ? [7, 10, 9]
          : inCall
            ? [11, 3, 4]
            : app === "Safari"
              ? [12, 9, 17]
              : ["Preview", "Word", "Excel", "Files", "PowerPoint"].includes(
                    app,
                  )
                ? [9, 8, 18]
                : app === "Messages"
                  ? [7, 17, 19]
                  : app === "Notes"
                    ? [18, 20, 11]
                    : app === "Calendar"
                      ? [1, 6, 2]
                      : [7, 9, 12];
  if (inCall && !range && !paused && !full && !filtered) ids[2] = next ? 4 : 2;
  if (!m && ids.includes(11)) ids[ids.indexOf(11)] = 9;
  if (m && next)
    list[3].alt = {
      action: "Split meeting",
      outcome:
        call +
        " · " +
        start +
        " – " +
        stamp(m.turns[2].time) +
        "\nPart 2 · " +
        stamp(m.turns[2].time) +
        " – " +
        stamp(m.end),
    };
  for (const task of list)
    if (!m && [3, 4, 11].includes(task.id))
      Object.assign(task, {
        tools: [["list-meetings", "No calls on Dec " + day]],
        body:
          "There are no meetings on Dec " +
          day +
          ". Choose a day with a recorded call to try this.",
        action: null,
      });
  if (!items.length) {
    Object.assign(list[0], {
      label: "Why is this day empty?",
      tools: [
        ["activity-summary", "Dec " + day + " · no frames"],
        ["search-audio", "No audio"],
        ["list-meetings", "No calls"],
      ],
      body:
        "I couldn’t find any screen or audio captures for Dec " +
        day +
        ". That alone doesn’t tell me whether the recorder was off. I can check the current device.",
      action: "Check recorder",
      outcome: paused
        ? "Recording is paused."
        : "The recorder is online now. There’s no earlier footage to restore.",
      tool: "health-check",
    });
    ids.splice(0, ids.length, 1, 6, 10);
    for (const task of list)
      if ([7, 8, 9, 12, 17, 18, 19].includes(task.id))
        Object.assign(task, {
          label:
            { 8: "Reopen a file", 12: "Exclude an app" }[task.id] || task.label,
          tools: [["activity-summary", "0 frames"]],
          body: "There are no frames for this day. Choose a day with captures to try this.",
          action: null,
          time: undefined,
        });
  }
  return {
    list,
    ids,
    context: range
      ? period
      : paused
        ? "Recording paused"
        : full
          ? "Storage full"
          : inCall?.title || title,
  };
}

export function ClipPreview({ Frame, row, time, win }) {
  const [seconds, seek] = React.useState(0);
  const [playing, play] = React.useState(false);
  React.useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => seek((t) => Math.min(30, t + 1)), 1000);
    return () => clearInterval(timer);
  }, [playing]);
  React.useEffect(() => {
    if (seconds === 30) play(false);
  }, [seconds]);
  return (
    <div className="tcClip">
      <div className="tcStill" aria-hidden="true">
        <div className="miniFrame">
          <Frame row={row} minute={time} win={win} />
        </div>
      </div>
      <div>
        <button
          onClick={() => {
            if (seconds === 30) seek(0);
            play(!playing);
          }}
        >
          {playing ? "Pause" : seconds === 30 ? "Replay" : "Play"}
        </button>
        <input
          type="range"
          min="0"
          max="30"
          aria-label="Clip position"
          value={seconds}
          onChange={(e) => seek(Number(e.target.value))}
        />
        0:{String(seconds).padStart(2, "0")} / 0:30
      </div>
    </div>
  );
}
