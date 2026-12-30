// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import { TimelineChat } from "./timeline-chat";
import { DesktopEvent, EventPicker, scenarios } from "./events";
import { Preferences, sections, defaults } from "./preferences";
import { addOffice, OfficeFrame } from "./office";
import { activity } from "./history";
import { SearchPane, sampleQuestion } from "./search";
import { dates, meetings, currentLine, MeetingPane, stamp } from "./meetings";
import { AssistantDemo, AssistantIcon, assistants } from "./assistant-demo";
import { approvedPage, flowPages, useSetupFlow } from "./setup-flow";
import { toBlob } from "html-to-image";
import React, { useState as state, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  SlidersHorizontal,
  LayoutGrid,
  Globe,
  Ellipsis,
  Keyboard,
  Plus,
  Captions,
  Image as ImageIcon,
  Tag,
  Clock3,
  Maximize2,
  Minimize2,
  Minus,
  Square,
  PanelLeft,
  Share,
  Inbox,
  Star,
  Send,
  Archive,
  Trash2,
  Folder,
  PhoneOff,
  Wifi,
  BatteryFull,
  ChevronDown,
  X,
  Search,
  Video,
  Plug,
  Settings2,
  Monitor,
  Mic,
  Sun,
  Moon,
  ArrowRight,
  ArrowLeft,
  ChevronRight,
  ChevronLeft,
  Compass,
  FileText,
  Mail,
  Pause,
  Play,
  Check,
  Command,
  Layers,
  Copy,
  MessageCircle,
  Cloud,
  HardDrive,
  Unplug,
  BookOpen,
  CalendarDays,
  Radio,
  ArrowUpRight,
  Terminal,
} from "lucide-react";
const facetIcons = {
  App: LayoutGrid,
  Display: Monitor,
  Website: Globe,
  Speaker: Mic,
  Tag,
  Meeting: Video,
  Source: Layers,
  Time: Clock3,
};
const scenes = [
  "Welcome",
  "Permissions",
  "Blocked",
  "First capture",
  "Connect AI",
  "First answer",
  "Timeline",
  "Paused",
  "Desktop",
  "Search",
  "AI search",
  "No results",
  "Meetings",
  "Transcript",
  "Connections",
  "Access",
  "API",
  "Settings",
  "Storage full",
  "Business",
  "Devices",
  "Empty day",
  "Offline",
  "Filters",
  "Shortcuts",
  "Daily summary",
  ...flowPages,
];
const originals = [
  [
    "09:02",
    "Mail",
    "Morning digest",
    Mail,
    "#63b2ff",
    "The December purchasing report is ready. Two orders need review before Friday.",
  ],
  [
    "09:14",
    "Meet",
    "Operations sync",
    Video,
    "#59d5ad",
    "Hold invoices that include unapproved freight.",
  ],
  [
    "09:35",
    "Safari",
    "Purchase order • 4821",
    Compass,
    "#5d9bff",
    "Northstar Supply · Approved order $1,200",
  ],
  [
    "09:46",
    "Mail",
    "Invoice from Northstar",
    Mail,
    "#63b2ff",
    "Please review our invoice for the December shipment. The freight line was added on dispatch.",
  ],
  [
    "10:04",
    "Preview",
    "Invoice 4821.pdf",
    FileText,
    "#a999ff",
    "Northstar Supply · Invoice $1,250 including $50 freight",
  ],
  [
    "10:12",
    "Messages",
    "Payment on hold",
    MessageCircle,
    "#72d597",
    "I put invoice 4821 on hold until we can confirm the $50 freight charge.",
  ],
  [
    "10:24",
    "Notes",
    "Review checklist",
    BookOpen,
    "#f2bd66",
    "Compare the invoice with the order. Ask Northstar to remove freight or send written approval.",
  ],
];
const steps = [
  "Welcome",
  "Permissions",
  "First capture",
  "Connect AI",
  "First answer",
  ...flowPages,
];
const tools = [...assistants, "Codex", "OpenCode", "Another AI"];
const defaultAssistant =
  tools
    .slice(0, 4)
    .find(
      (t) =>
        t.toLowerCase() ===
        new URLSearchParams(location.search).get("assistant"),
    ) || "Claude";
function readHash() {
  try {
    return decodeURIComponent(location.hash.slice(1));
  } catch {
    return "";
  }
}
const initial = readHash();
function Brand() {
  return (
    <strong className="brand">
      <img src="mark.svg" alt="" />
      screenpipe
    </strong>
  );
}
function Icon({ item }) {
  let Glyph = item[3];
  return (
    <i style={{ "--tone": item[4] }}>
      <Glyph />
    </i>
  );
}
function Paper({ id }) {
  const order = id === 2,
    item = originals[id];
  return (
    <div className="wall">
      <div className="paper">
        <div className="bar">
          <span>● ● ●</span>
          {item[2]}
        </div>
        <article>
          {order || id === 4 ? (
            <>
              <div className="split">
                <b className="company">✳ Northstar</b>
                <small>{order ? "APPROVED" : "DEC 15, 2026"}</small>
              </div>
              <h2>
                {order ? "Purchase order" : "Invoice"} <em>#4821</em>
              </h2>
              <p>Northstar Supply &nbsp; / &nbsp; Studio West</p>
              <div className="split line">
                Studio equipment × 4 <b>$1,200.00</b>
              </div>
              <div className="split line">
                {order ? "Approved freight" : "Freight"}
                <b>{order ? "$0.00" : "$50.00"}</b>
              </div>
              <div className="split total">
                Total {order ? "approved" : "due"}{" "}
                <b>{order ? "$1,200.00" : "$1,250.00"}</b>
              </div>
            </>
          ) : (
            <>
              <Icon item={item} />
              <h2>{item[2]}</h2>
              <p>
                {item[0]} AM · {item[1]}
              </p>
              <h3>{item[5]}</h3>
            </>
          )}
        </article>
      </div>
    </div>
  );
}
function Wallpaper({ win }) {
  const prefix = React.useId().replace(/[^a-zA-Z0-9]/g, "");
  return (
    <svg
      className="scenery"
      viewBox="0 0 1600 960"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        {(win
          ? [
              ["#071138", "#3d9fff", "#07122b"],
              ["#1245bf", "#74e4ff", "#15176d"],
              ["#4daaff", "#283cdc", "#060f3c"],
              ["#1638ad", "#2687ff", "#08175a"],
              ["#4b86ff", "#09167a", "#020832"],
            ]
          : [
              ["#225edf", "#ff9d87", "#ffe09b"],
              ["#f5a782", "#f47363", "#843479"],
              ["#c05e82", "#643381", "#322264"],
              ["#73378e", "#383881", "#192353"],
              ["#334174", "#14214a", "#080f2b"],
            ]
        ).map((colors, i) => (
          <linearGradient
            key={i}
            id={prefix + "ridge" + i}
            x1={i % 2 ? "85%" : "10%"}
            y1="0%"
            x2="50%"
            y2="100%"
          >
            {colors.map((c, j) => (
              <stop key={j} offset={j * 0.5} stopColor={c} />
            ))}
          </linearGradient>
        ))}
        <filter id={prefix + "grain"}>
          <feTurbulence
            baseFrequency=".7"
            numOctaves="3"
            stitchTiles="stitch"
          />
        </filter>
      </defs>
      <rect width="1600" height="960" fill={"url(#" + prefix + "ridge0)"} />
      {(win
        ? [
            "M0 620 Q420 -180 900 244 T1600 12",
            "M0 428 C720 660 1180 -400 1600 188",
            "M0 120 C680 88 340 940 1600 304",
            "M0 885 C870 440 1180 960 1600 380",
          ]
        : [
            "M0 452 Q332 230 570 420 T1170 380 Q1440 235 1600 272",
            "M0 273 C430 282 560 850 1120 520 Q1440 311 1600 350",
            "M0 656 Q280 485 588 647 T1240 634 Q1520 493 1600 527",
            "M0 514 C430 638 710 1170 1600 600",
          ]
      ).map((d, i) => (
        <path
          key={i}
          fill={"url(#" + prefix + "ridge" + (i + 1) + ")"}
          d={d + "V960H0Z"}
        />
      ))}
      <rect
        width="100%"
        height="100%"
        opacity=".075"
        filter={"url(#" + prefix + "grain)"}
      />
    </svg>
  );
}
function Chrome({ name, win }) {
  return (
    <div className="chrome">
      {!win && (
        <span className="lights">
          <u />
          <u />
          <u />
        </span>
      )}
      <PanelLeft />
      <ChevronLeft />
      <ChevronRight />
      <b>{name}</b>
      <Share />
      <Search />
      {win && <span>─　□　×</span>}
    </div>
  );
}
function Capture({ id, win }) {
  const x = originals[id],
    doc = id === 2 || id === 4;
  return (
    <div className={"snapshot s" + id} key={id}>
      <div className="inbox native">
        <Chrome win={win} name={win ? "Outlook" : "All Inboxes"} />
        <div className="mailbody">
          <div className="folders">
            <b>Favorites</b>
            {[Inbox, Star, Send, FileText, Archive, Trash2].map((I, i) => (
              <div key={i}>
                <I />
                {["Inbox", "Flagged", "Sent", "Drafts", "Archive", "Trash"][i]}
              </div>
            ))}
            <b>Folders</b>
            {["Finance", "Orders", "Suppliers"].map((n) => (
              <div key={n}>
                <Folder />
                {n}
              </div>
            ))}
          </div>
          <div className="letters">
            {[
              [
                "Northstar Supply",
                "Invoice from Northstar",
                "Please review our invoice for the December shipment.",
              ],
              [
                "Mia Chen",
                "Operations sync",
                "Meeting notes and actions from today’s call",
              ],
              [
                "Studio West",
                "Morning digest",
                "Two orders need your attention before Friday.",
              ],
              [
                "Sam Patel",
                "December forecast",
                "All set for the end of the month.",
              ],
              ["Linear", "New activity", "Three updates in Studio West"],
              [
                "Calendar",
                "Tomorrow’s agenda",
                "You have two meetings scheduled.",
              ],
            ].map(([a, b, c], i) => (
              <div
                key={a}
                className={(id === 0 ? 2 : 0) === i ? "highlight" : ""}
              >
                <time>
                  {["9:46", "9:36", "9:02", "8:57", "8:30", "8:15"][i]}
                </time>
                <b>{a}</b>
                <strong>{b}</strong>
                {c}
              </div>
            ))}
          </div>
          <div className="message">
            <b>{id === 0 ? "Studio West" : "Northstar Supply"}</b>
            <h3>{originals[id === 0 ? 0 : 3][2]}</h3>Hi Mia,
            <br />
            <br />
            {originals[id === 0 ? 0 : 3][5]}
            <br />
            <br />
            Thanks,
            <br />
            {id === 0 ? "Finance" : "Jamie"}
            {id !== 0 && (
              <div className="attach">
                <FileText /> Invoice 4821.pdf
              </div>
            )}
          </div>
        </div>
      </div>
      {doc && (
        <div className="document native">
          <Chrome name={id === 2 ? "orders.studio.example" : x[2]} win={win} />
          <Paper id={id} />
        </div>
      )}
      {id === 5 && (
        <div className="native textmsg">
          <Chrome win={win} name={win ? "Teams · Sam Patel" : "Sam Patel"} />
          <div>Did the Northstar shipment clear?</div>
          <div>{x[5]}</div>
        </div>
      )}
      {id === 6 && (
        <div className="native note">
          <Chrome win={win} name={win ? "OneNote" : "Notes"} />
          <h2>{x[2]}</h2>
          {x[5].split(". ").map((s, i) => (
            <div key={i}>
              {i ? "○" : "✓"}　{s}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
const days = dates.map((date, d) => {
  const rows = [];
  function add(m, app, title, body, call = null) {
    const [icon, color] = call
      ? [Video, "#59d5ad"]
      : {
          Mail: [Mail, "#63b2ff"],
          Messages: [MessageCircle, "#72d597"],
          Notes: [BookOpen, "#f2bd66"],
          Calendar: [CalendarDays, "#a999ff"],
        }[app];
    rows.push([stamp(m), app, title, icon, color, body, call, m]);
  }
  if (d === 2) return [];
  for (const entry of activity[date.num] || []) add(...entry);
  if (d === 3) {
    add(
      2,
      "Mail",
      "Weekend reads",
      "Studio Journal · Six ways to light a glasshouse without reflections.",
    );
    add(
      17,
      "Notes",
      "Location ideas",
      "Walk the east path at sunrise. Check the glasshouse when the frost clears.",
    );
    add(
      38,
      "Messages",
      "Photo walk",
      "Noah sent three location photos from the river path.",
    );
    return rows.sort((a, b) => a[7] - b[7]);
  }
  if (!meetings[d].length) return rows;
  if (!d)
    originals.forEach((row, i) => {
      if (i !== 1) rows.push([...row, null, [2, 14, 35, 46, 64, 72, 84][i], i]);
    });
  else
    add(
      2,
      "Calendar",
      date.label,
      meetings[d].map((c) => stamp(c.start) + "   " + c.title).join("\n"),
    );
  for (const c of meetings[d]) {
    const first = c.id === "0-14";
    if (!first)
      add(
        c.start - 7,
        "Mail",
        "Re: " + c.title,
        c.guest + "\n" + c.turns[0].text,
      );
    add(c.start, c.app, c.title, c.summary, c);
    if (first) continue;
    add(c.end, "Notes", c.title, c.summary + "\n\n" + c.tasks.join("\n"));
    add(c.end + 12, "Messages", c.guest, c.turns[6].text);
  }
  if (d < 7) {
    const end = meetings[d].at(-1).end;
    add(
      end + 32,
      "Mail",
      [
        "Studio B access",
        "Casting reels",
        "",
        "",
        "Revised boards",
        "Location scout",
        "Equipment booking",
      ][d],
      [
        "The lift is reserved. Please meet Noah at the loading bay.",
        "Two private review links are ready for the client.",
        "",
        "",
        "The updated deck is in the shared project folder.",
        "The greenhouse is available on Wednesday morning.",
        "Your equipment reservation is confirmed for next week.",
      ][d],
    );
  }
  return addOffice(rows, date.num, meetings[d]);
});
const requested = dates.findIndex(
  (d) => d.num === Number(new URLSearchParams(location.search).get("day")),
);
const startDay =
  initial === "Empty day"
    ? 2
    : steps.includes(initial) ||
        (initial === "Transcript" && !meetings[requested]?.length)
      ? 0
      : Math.max(0, requested);
const startTime = (d) => (d ? (meetings[d][0]?.start ?? 2) : 64);
function Frame({ row, minute, win }) {
  return (
    <>
      <Wallpaper win={win} />
      {row[9] ? (
        <OfficeFrame row={row} win={win} Chrome={Chrome} />
      ) : row[8] != null ? (
        <Capture id={row[8]} win={win} />
      ) : (
        <ExtraFrame row={row} minute={minute} win={win} />
      )}
    </>
  );
}
function ExtraFrame({ row, minute, win }) {
  const c = row[6],
    line = c && currentLine(c, minute);
  return (
    <div className="snapshot">
      {c ? (
        <div className="native call">
          <Chrome win={win} name={c.app + " · " + c.title} />
          <div className="people">
            {c.names.map((n) => (
              <div className={line.name === n ? "speaking" : ""} key={n}>
                {n
                  .split(" ")
                  .map((s) => s[0])
                  .join("")}
              </div>
            ))}
          </div>
          <div className="caption">{line.name}</div>
          <div className="flex">
            <Mic />
            <Video />
            <PhoneOff />
          </div>
        </div>
      ) : (
        <div className={"native note extra extra" + row[1]}>
          <Chrome win={win} name={appName(row, win)} />
          <article>
            {row[1] === "Mail" && (
              <aside>
                <b>
                  <Inbox /> Inbox
                </b>
                <span>
                  <Star />
                  Flagged
                </span>
                <span>
                  <Send />
                  Sent
                </span>
                <span>
                  <Archive />
                  Archive
                </span>
              </aside>
            )}
            <div className="extraBody">
              <small>{row[0]}</small>
              <h2>{row[2]}</h2>
              {row[1] === "Mail" && (
                <div className="mailTo">
                  <Mail />
                  To Mia Chen
                </div>
              )}
              <div className="frameText">{row[5]}</div>
            </div>
          </article>
        </div>
      )}
    </div>
  );
}
function Strip({
  playing,
  items,
  anchors,
  last,
  at,
  minute,
  seek,
  win,
  zoom,
  visible,
  range,
  selectRange,
}) {
  const drag = React.useRef(null),
    [hover, peek] = state(null);
  function point(e) {
    const rect = e.currentTarget.getBoundingClientRect();
    return Math.round(minute + (e.clientX - rect.left - rect.width / 2) / zoom);
  }
  return (
    <div
      className="scrubber"
      role="slider"
      aria-label="Timeline, drag or use arrow keys"
      tabIndex={0}
      aria-valuemin={2}
      aria-valuemax={last}
      aria-valuenow={minute}
      aria-valuetext={stamp(minute)}
      onPointerDown={(e) => {
        drag.current = {
          x: e.clientX,
          minute,
          start: e.shiftKey ? Math.max(2, Math.min(last, point(e))) : null,
        };
        if (!e.shiftKey) selectRange(null);
        e.currentTarget.setPointerCapture(e.pointerId);
        peek(null);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (d) {
          if (Math.abs(d.x - e.clientX) > 3) d.moved = true;
          if (d.start !== null) {
            selectRange(
              [d.start, Math.max(2, Math.min(last, point(e)))].sort(
                (a, b) => a - b,
              ),
            );
            return;
          }
          if (d.moved) seek(d.minute + Math.round((d.x - e.clientX) / zoom));
        } else {
          const m = point(e);
          peek(m >= 2 && m <= last ? m : null);
        }
      }}
      onPointerUp={(e) => {
        if (drag.current && drag.current.start === null && !drag.current.moved)
          seek(point(e));
        drag.current = null;
      }}
      onPointerCancel={() => (drag.current = null)}
      onPointerLeave={() => peek(null)}
    >
      <div
        className="film"
        style={{ transform: "translateX(" + -minute * zoom + "px)" }}
      >
        {range && (
          <div
            className="selectedRange"
            style={{
              left: range[0] * zoom - zoom / 2,
              width: (range[1] - range[0] + 1) * zoom,
            }}
          />
        )}
        {items.map((x, i) => {
          const width = ((anchors[i + 1] ?? last + 1) - anchors[i]) * zoom;
          return (
            <div
              key={i}
              style={{
                left: anchors[i] * zoom - zoom / 2,
                width: width - 3,
                "--tone": x[4],
                opacity: visible.includes(i) ? 1 : 0.15,
              }}
              className={"segment " + (x[6] ? "audio" : "")}
            >
              <div
                className="badge"
                style={{
                  opacity:
                    Math.abs((anchors[i] - minute) * zoom + width / 2) < 74
                      ? 0
                      : 1,
                }}
              >
                <Icon item={x} />
                {width > 122 && appName(items[i], win)}
              </div>
            </div>
          );
        })}
        {Array.from(
          { length: Math.floor(last / 15) },
          (_, i) => (i + 1) * 15,
        ).map((m) => (
          <small key={m} style={{ left: m * zoom }}>
            {stamp(m)}
          </small>
        ))}
      </div>
      <div className="needle">
        {playing ? <Play fill="currentColor" /> : <Clock3 />}
        {stamp(minute)}
      </div>
      {hover !== null && (
        <div
          className="peek"
          style={{
            left:
              "clamp(100px, calc(50% + " +
              (hover - minute) * zoom +
              "px), 100% - 100px)",
          }}
        >
          <Icon item={items[at(hover)]} />
          {stamp(hover)} · {items[at(hover)][2]}
        </div>
      )}
    </div>
  );
}
function appName(row, win) {
  const name = row[1];
  if (name === "Files") return win ? "File Explorer" : "Finder";
  return win
    ? {
        Mail: "Outlook",
        Safari: "Edge",
        Preview: "PDF Viewer",
        Notes: "OneNote",
        Messages: "Teams",
      }[name] || name
    : name;
}
function DesktopWindow({ win, hide, expand, children }) {
  const ref = React.useRef(null),
    drag = React.useRef(null);
  const [box, move] = state(null);
  useEffect(() => {
    const recenter = () => move(null);
    window.addEventListener("resize", recenter);
    return () => window.removeEventListener("resize", recenter);
  }, []);
  function begin(e, resize) {
    if (e.target.closest("button") || e.button !== 0) return;
    const { x, y, width, height } = ref.current.getBoundingClientRect();
    drag.current = {
      x,
      y,
      width,
      height,
      startX: e.clientX,
      startY: e.clientY,
      resize,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function update(e) {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.startX,
      dy = e.clientY - d.startY;
    const bottom = innerHeight - (win ? 46 : 0),
      top = win ? 0 : 32;
    const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
    move(
      d.resize
        ? {
            left: d.x,
            top: d.y,
            width: clamp(
              d.width + dx,
              Math.min(600, d.width),
              innerWidth - d.x,
            ),
            height: clamp(d.height + dy, Math.min(430, d.height), bottom - d.y),
          }
        : {
            left: clamp(d.x + dx, 0, innerWidth - d.width),
            top: clamp(d.y + dy, top, bottom - d.height),
            width: d.width,
            height: d.height,
          },
    );
  }
  const events = {
    onPointerUp: () => (drag.current = null),
    onPointerCancel: () => (drag.current = null),
    onPointerMove: update,
  };
  return (
    <div ref={ref} className={"floating " + (box ? "moved" : "")} style={box}>
      <div
        className="titlebar"
        {...events}
        onPointerDown={(e) => begin(e, false)}
        onDoubleClick={(e) => {
          if (!e.target.closest("button")) move(null);
        }}
      >
        <div className="windowControls">
          <button aria-label="Close window" onClick={hide}>
            <X />
          </button>
          <button aria-label="Minimize window" onClick={hide}>
            <Minus />
          </button>
          <button
            aria-label="Switch to overlay"
            title="Switch to overlay"
            onClick={expand}
          >
            <Square />
          </button>
        </div>
        <span>
          <img src="mark.svg" alt="" />
          Screenpipe
        </span>
      </div>
      <div className="canvas">
        <Wallpaper win={win} />
        {children}
      </div>
      <div
        className="corner"
        title="Drag to resize"
        {...events}
        onPointerDown={(e) => begin(e, true)}
      />
    </div>
  );
}
// One click can reset the desktop, open a scene and update its filters.
// Batch these writes so fast navigation stays below WebKit's history limit.
let pendingLocation;
function updateLocation(target) {
  const scheduled = !!pendingLocation;
  pendingLocation = new URL(target, pendingLocation ?? location.href);
  if (scheduled) return;
  queueMicrotask(() => {
    const url = pendingLocation;
    pendingLocation = undefined;
    if (url.href !== location.href) history.replaceState(null, "", url);
  });
}

function App() {
  const [eventId, event] = state("");
  const [eventClock, clock] = state("5:30 PM");
  const [run, replay] = state(0);
  function trigger(id) {
    if (!Object.hasOwn(scenarios, id)) return;
    select("Desktop");
    allow(true);
    mic(id !== "audio");
    pause(false);
    setFull(id === "disk");
    setDateIndex(0);
    setMinute(14);
    pickCall(null);
    event(id);
    replay((v) => v + 1);
    updateLocation("#event/" + id);
  }
  function follow(id, m = meetings[0][0]) {
    reset();
    setDateIndex(0);
    hide(false);
    if (id === "meeting") {
      go("Meetings");
      pickCall(m.id);
      changeSection("Recap");
      setMinute(m.start);
    } else if (id === "disk") go("Storage full");
    else if (id === "storage") go("Storage & retention");
    else if (id === "missing" || id === "live") {
      trigger(id);
      event(id === "missing" ? "lost" : "open-live");
    } else if (id === "audio") go("Audio recording");
    else if (id === "display") go("Screen recording");
    else if (id === "summary") go("Daily summary");
    else if (id === "search") searchFor("invoice");
    else {
      setMinute(id === "frame" ? 64 : id === "time" ? 26 : m.start);
      if (id === "range") selectRange([m.start, m.end]);
      go("Timeline");
    }
  }
  const receiveLink = React.useRef();
  receiveLink.current = () => {
    const hash = readHash();
    if (hash.startsWith("event/")) trigger(hash.slice(6));
    else if (hash.startsWith("screenpipe://")) {
      const id = Object.keys(scenarios).find((k) => scenarios[k][2] === hash);
      if (id) {
        flow.preset("Desktop");
        setFull(false);
        pause(false);
        allow(true);
        follow(id);
      } else flash("This link isn’t available on this computer.");
    }
  };
  useEffect(() => {
    const receive = () => receiveLink.current();
    receive();
    window.addEventListener("hashchange", receive);
    return () => window.removeEventListener("hashchange", receive);
  }, []);

  const [quick, bind] = state("T"),
    [editing, edit] = state(false),
    [tagName, nameTag] = state("Review");
  const [page, set] = state(scenes.includes(initial) ? initial : "Timeline"),
    [light, theme] = state(false),
    [minute, setMinute] = state(() => startTime(startDay)),
    [menu, setMenu] = state(
      new URLSearchParams(location.search).has("chat") ? "chat" : "",
    ),
    [win, platform] = state(
      new URLSearchParams(location.search).get("os") === "windows",
    ),
    [mode, changeMode] = state(() => {
      const m = new URLSearchParams(location.search).get("mode");
      return ["window", "overlay"].includes(m) ? m : win ? "window" : "overlay";
    }),
    [playing, play] = state(false),
    [query, type] = state(
      initial === "AI search"
        ? sampleQuestion
        : initial === "No results"
          ? "airport"
          : initial === "Search"
            ? "invoice"
            : "",
    ),
    [audio, mic] = state(true),
    [screen, allow] = state(!["Welcome", "Blocked"].includes(initial)),
    [tool, choose] = state(defaultAssistant),
    [assistant, setAssistant] = state(defaultAssistant),
    [clients, link] = state(() =>
      approvedPage(initial) ? [defaultAssistant] : [],
    ),
    [full, setFull] = state(initial === "Storage full"),
    [paused, pause] = state(
      initial === "Paused" || initial === "Capture paused",
    ),
    [plan, upgrade] = state(initial === "Devices"),
    [hidden, hide] = state(initial === "Desktop"),
    [dateIndex, setDateIndex] = state(startDay),
    [callId, pickCall] = state(null),
    [entries, updateEntries] = state({}),
    [section, changeSection] = state(
      initial === "Transcript" ? "Transcript" : "Recap",
    ),
    [copied, copy] = state(false);
  const flow = useSetupFlow({
    page,
    initial,
    go,
    assistant,
    setAssistant,
    clients,
    link,
    audio,
    screen,
    allow,
    paused,
    pause,
    full,
    setFull,
    menu,
    shortcut: quick,
  });
  const items = days[dateIndex],
    emptyDay = !items.length,
    anchors = items.map((x) => x[7]),
    last = (anchors.at(-1) ?? 2) + (dateIndex ? 15 : 40),
    at = (m) =>
      Math.max(
        0,
        anchors.findLastIndex((n) => n <= m),
      ),
    call =
      page === "Transcript"
        ? meetings[dateIndex][0]
        : meetings[dateIndex].find((m) => m.id === callId);
  function changeDay(d, stay = false) {
    reset();
    play(false);
    type("");
    pickCall(null);
    setDateIndex(d);
    setMinute(startTime(d));
    go(
      stay
        ? "Meetings"
        : days[d].length
          ? paused
            ? "Paused"
            : "Timeline"
          : "Empty day",
    );
  }
  const id = at(minute),
    onboarding = steps.includes(page) || page === "Blocked";
  const [filters, filter] = state({}),
    [review, reviewing] = state(""),
    [zoom, setZoom] = state(12),
    [captions, caption] = state(true),
    [range, selectRange] = state(null),
    [allTags, setAllTags] = state(() =>
      days.map((rows, d) =>
        rows.map((x) => [
          x[9]
            ? x[9].name
            : !d && x[8] != null
              ? [
                  "Purchasing",
                  "Purchasing",
                  "Purchasing",
                  "Finance",
                  "Finance",
                  "Follow-up",
                  "Follow-up",
                ][x[8]]
              : x[6]
                ? "Meeting"
                : "Studio",
        ]),
      ),
    ),
    [notice, notify] = state(""),
    [selected, selectText] = state(""),
    [taskbar, setTaskbar] = state(
      new URLSearchParams(location.search).get("taskbar") !== "hide",
    ),
    [dock, setDock] = state(
      new URLSearchParams(location.search).get("dock") !== "hide",
    );
  const timer = React.useRef(null);
  const mod = win ? "Ctrl" : "⌘",
    invoke = win ? "Alt S" : "⌃ ⌘ S";
  const [miss, setMiss] = state("");
  const pauseTimer = React.useRef(null);
  useEffect(() => {
    if (!paused) clearTimeout(pauseTimer.current);
  }, [paused]);
  useEffect(() => () => clearTimeout(pauseTimer.current), []);
  const tags = allTags[dateIndex],
    tag = (value) =>
      setAllTags(allTags.map((a, i) => (i === dateIndex ? value : a)));
  const activeCall = items[id]?.[6],
    line = activeCall && currentLine(activeCall, minute);
  function describe(items, i, day) {
    const x = items[i];
    return {
      App: [appName(items[i], win)],
      Display: [x[6] || x[8] === 2 ? "External display" : "Built-in display"],
      Website: x[6]
        ? [x[1].toLowerCase() + ".example"]
        : x[8] === 2
          ? ["orders.studio.example"]
          : [],
      Speaker: x[6]?.names || [],
      Tag: allTags[day][i],
      Meeting: x[6] ? [x[2]] : [],
      Source: [
        x[6]
          ? "Speech"
          : ["Messages", "Notes", "Teams", "Word", "To Do"].includes(x[1])
            ? "Typed text"
            : "Screen",
      ],
      Time: [x[7] < 180 ? "Morning" : "Afternoon"],
    };
  }
  const fields = items.map((_, i) => describe(items, i, dateIndex));
  const active = Object.keys(filters).length;
  const available = (i, f = filters) =>
    Object.entries(f).every(([key, v]) => fields[i][key].includes(v));
  const filtered = items.map((_, i) => i).filter((i) => available(i));
  const [recent, rememberRecent] = state([]),
    reviewIds = React.useRef(new Map());
  function searchIndex() {
    return days.flatMap((rows, day) =>
      rows.map((x, index) => {
        const fields = describe(rows, index, day),
          notes = entries[x[6]?.id]?.notes;
        const body = [
          x[0],
          x[2],
          x[5],
          x[9]?.name,
          x[9] && x[1] === "Teams" ? x[9].person : "",
          ...Object.values(fields).flat(),
          x[6]?.turns.map((t) => t.text).join(" "),
          entries[x[6]?.id]?.notes,
          [
            "",
            "Do we pay freight on this order? I’ll check Northstar against 4821.",
            "Purchase order #4821 Total approved Studio equipment × 4 Northstar Supply / Studio West approved freight $0.00 $1,200.00",
            "Invoice 4821.pdf",
            "Invoice #4821 Dec 15, 2026 Total due Studio equipment × 4 Northstar Supply / Studio West $1,200.00 $50.00 $1,250.00",
            "Did the Northstar shipment clear?",
            "",
          ][x[8]],
        ].join(" ");
        return {
          day,
          index,
          fields,
          notes,
          body,
          row: x,
          id: day + "-" + index,
        };
      }),
    );
  }
  const visible = review
    ? filtered.filter((i) => reviewIds.current.has(i))
    : filtered;
  const constrained = active || review;
  const onTimeline = ["Timeline", "Paused"].includes(page) && !emptyDay;
  function flash(message) {
    clearTimeout(timer.current);
    notify(message);
    timer.current = setTimeout(() => notify(""), 1900);
  }
  function reset() {
    filter({});
    reviewing("");
    selectRange(null);
  }
  function updateFilter(k, v) {
    const next = { ...filters };
    if (v) next[k] = v;
    else delete next[k];
    const found = items.findIndex((_, i) => available(i, next));
    if (found < 0) return;
    filter(next);
    reviewing("");
    play(false);
    selectRange(null);
    if (!available(id, next)) pick(found);
  }
  function jump(n) {
    if (!constrained) return Math.max(2, Math.min(last, n));
    if (visible.includes(at(n))) return Math.max(2, Math.min(last, n));
    const next =
      n > minute
        ? visible.find((i) => anchors[i] >= n)
        : visible.findLast((i) => anchors[i] <= n);
    return next === undefined ? minute : anchors[next];
  }
  function searchFor(q = "") {
    if (q) reset();
    type(q);
    go("Search");
  }
  function textOfFrame() {
    return (
      document
        .querySelector(".snapshot .native:last-child")
        ?.innerText.trim() || ""
    );
  }
  async function copyText(t) {
    if (!t) return;
    try {
      await navigator.clipboard.writeText(t);
      flash("Copied text");
    } catch {
      window.prompt("Copy text", t);
    }
  }
  async function copyImage() {
    const frame = document.querySelector(".captureLayer");
    if (!frame) return;
    try {
      const image = toBlob(frame, {
        pixelRatio: 1,
        skipFonts: true,
        backgroundColor: "#273561",
      });
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": image }),
      ]);
      flash("Copied frame");
    } catch {
      flash("Couldn’t copy the image");
    }
  }
  function toggleTimeline() {
    if (hidden) go(emptyDay ? "Empty day" : paused ? "Paused" : "Timeline");
    else go("Desktop");
  }
  useEffect(() => {
    function selection() {
      const s = window.getSelection();
      const text =
        s?.anchorNode?.parentElement?.closest(".snapshot") &&
        s.focusNode?.parentElement?.closest(".snapshot")
          ? s.toString().trim()
          : "";
      selectText(text);
      if (text) play(false);
    }
    document.addEventListener("selectionchange", selection);
    return () => document.removeEventListener("selectionchange", selection);
  }, []);
  useEffect(() => {
    if (!CSS.highlights || !window.Highlight) return;
    const q = review.toLowerCase(),
      root = document.querySelector(".snapshot .native:last-child");
    if (!q || !root) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT),
      ranges = [];
    while (walker.nextNode()) {
      const n = walker.currentNode,
        start = n.textContent.toLowerCase().indexOf(q);
      if (start < 0) continue;
      const r = new Range();
      r.setStart(n, start);
      r.setEnd(n, start + q.length);
      ranges.push(r);
    }
    CSS.highlights.set("hit", new Highlight(...ranges));
    return () => CSS.highlights.delete("hit");
  }, [review, id, mode, page, win]);
  const hotkeys = [
    ["Show or hide timeline", invoke],
    ["Search", "/"],
    ["Find with AI in search", mod + " Enter"],
    ["Settings", mod + " ,"],
    ["Filter moments", "F"],
    ["Play or pause", "Space"],
    ["Previous / next moment", "←  →"],
    ["Previous / next app", win ? "Alt + ←  →" : "⌥ ←  →"],
    ["Next / previous match", mod + " G / ⇧ G"],
    ["Copy selection or frame text", mod + " C"],
    ["Copy frame image", mod + " ⇧ C"],
    ["Select a time range", "Shift + drag"],
    ["Zoom timeline", "−  +"],
    ["Show or hide captions", "C"],
    ["Go to latest", "End"],
    ["Close or clear", "Esc"],
    ["Keyboard shortcuts", "?"],
  ];
  function facets() {
    if (emptyDay) return <p>No captures on this day.</p>;
    return (
      <>
        <div className="facetgrid">
          {Object.keys(fields[0] || {}).map((k) => (
            <label key={k}>
              <span>
                {React.createElement(facetIcons[k])}
                {k}
              </span>
              <select
                aria-label={"Filter " + k}
                value={filters[k] || ""}
                onChange={(e) => updateFilter(k, e.target.value)}
              >
                <option value="">All</option>
                {[...new Set(fields.flatMap((f) => f[k]))].map((v) => (
                  <option
                    key={v}
                    disabled={
                      !items.some((_, i) =>
                        available(i, { ...filters, [k]: v }),
                      )
                    }
                  >
                    {v}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <div className="split">
          <small>
            {filtered.length} OF {items.length} MOMENTS
          </small>
          <button onClick={reset} disabled={!active}>
            Clear filters
          </button>
        </div>
      </>
    );
  }
  function toolsPanel() {
    return (
      <div className="toolpanel">
        <div className="split">
          <b>Timeline</b>
          <button aria-label="Close timeline tools" onClick={() => setMenu("")}>
            <X />
          </button>
        </div>
        <button
          onClick={() => {
            setMenu("");
            transport();
          }}
          aria-keyshortcuts="Space"
        >
          {playing ? <Pause /> : <Play />}
          {playing ? "Pause" : "Play"}
          <kbd>Space</kbd>
        </button>
        <button onClick={() => go("Filters")} aria-keyshortcuts="F">
          <SlidersHorizontal />
          Filters{active ? " (" + active + ")" : ""}
          <kbd>F</kbd>
        </button>
        <div className="split">
          <button
            onClick={() => setZoom(Math.max(6, zoom - 3))}
            aria-label="Zoom out"
          >
            <Minus />
          </button>
          {Math.round((zoom / 12) * 100)}%
          <button
            aria-label="Zoom in"
            onClick={() => setZoom(Math.min(30, zoom + 3))}
          >
            <Plus />
          </button>
        </div>
        <button
          onClick={() => {
            reset();
            seek(last);
            setMenu("");
          }}
        >
          <Clock3 />
          Jump to now
        </button>
        <button
          onClick={() => {
            caption(!captions);
            setMenu("");
          }}
        >
          <Captions />
          {captions ? "Hide" : "Show"} captions
        </button>
        <button
          onClick={() => {
            copyText(textOfFrame());
            setMenu("");
          }}
        >
          <Copy />
          Copy frame text
        </button>
        <button
          onClick={() => {
            copyImage();
            setMenu("");
          }}
        >
          <ImageIcon />
          Copy frame image
        </button>
        <button
          onClick={() => {
            selectRange([minute, Math.min(last, minute + 5)]);
            setMenu("");
          }}
        >
          <Tag />
          Select range
        </button>
        <button onClick={() => go("Daily summary")}>
          <BookOpen />
          Daily summary
        </button>
        <button onClick={() => go("Shortcuts")}>
          <Keyboard />
          Keyboard shortcuts <kbd>?</kbd>
        </button>
        <button onClick={() => go("Settings")}>
          <Settings2 />
          Settings
        </button>
      </div>
    );
  }
  const rangeIds = range
    ? filtered.filter(
        (i) =>
          anchors[i] <= range[1] && (anchors[i + 1] ?? last + 1) > range[0],
      )
    : [];
  function rangeText() {
    return rangeIds
      .map(
        (i) =>
          items[i][0] + " · " + appName(items[i], win) + " · " + items[i][5],
      )
      .join("\n");
  }
  function tagRange() {
    const name = tagName.trim();
    edit(false);
    if (!name) return;
    tag(
      tags.map((a, i) =>
        rangeIds.includes(i) ? [...new Set([...a, name.slice(0, 40)])] : a,
      ),
    );
    selectRange(null);
    flash("Tagged " + rangeIds.length + " moments");
  }
  function bar() {
    if (!onTimeline) return null;
    if (selected)
      return (
        <div className="contextbar" onMouseDown={(e) => e.preventDefault()}>
          <button onClick={() => copyText(selected)}>
            <Copy />
            Copy
          </button>
          <button
            onClick={() => {
              const q = selected;
              window.getSelection().removeAllRanges();
              searchFor(q);
            }}
          >
            <Search />
            Search selection
          </button>
        </div>
      );
    if (range && editing)
      return (
        <form
          className="contextbar"
          onSubmit={(e) => {
            e.preventDefault();
            tagRange();
          }}
        >
          <input
            autoFocus
            aria-label="Tag name"
            value={tagName}
            onChange={(e) => nameTag(e.target.value)}
            maxLength={40}
          />
          <button type="submit" disabled={!tagName.trim()}>
            Apply tag
          </button>
          <button type="button" onClick={() => edit(false)}>
            Cancel
          </button>
        </form>
      );
    if (range)
      return (
        <div className="contextbar">
          <span>
            {stamp(range[0])} – {stamp(range[1])}
          </span>
          <button disabled={!rangeIds.length} onClick={() => edit(true)}>
            <Tag />
            Tag
          </button>
          <button
            disabled={!rangeIds.length}
            onClick={() => copyText(rangeText())}
          >
            <Copy />
            Copy
          </button>
          <button aria-label="Clear range" onClick={() => selectRange(null)}>
            <X />
          </button>
        </div>
      );
    if (constrained)
      return (
        <div className="contextbar">
          <button aria-label="Previous match" onClick={() => step(-1)}>
            <ChevronLeft />
          </button>
          <span>{review || Object.values(filters).join(" · ")}</span>
          <b>
            {visible.indexOf(id) + 1}/{visible.length}
          </b>
          <button aria-label="Next match" onClick={() => step(1)}>
            <ChevronRight />
          </button>
          <button aria-label="Clear review" onClick={reset}>
            <X />
          </button>
        </div>
      );
    if (activeCall)
      return (
        <div className="contextbar">
          <button
            onClick={() => {
              go("Meetings");
              pickCall(activeCall.id);
              changeSection("Transcript");
            }}
          >
            <Video />
            <span>{activeCall.title}</span> · Transcript <ChevronRight />
          </button>
        </div>
      );
  }
  const wheelTime = React.useRef(0);
  function seek(n) {
    setMinute(Math.max(2, Math.min(last, n)));
  }
  function pick(i) {
    seek((review && reviewIds.current.get(i)) || anchors[i]);
  }
  useEffect(() => {
    if (!playing) return;
    if (minute >= last || jump(minute + 1) === minute) {
      play(false);
      return;
    }
    const timer = setTimeout(() => seek(jump(minute + 1)), 225);
    return () => clearTimeout(timer);
  }, [playing, minute]);
  useEffect(() => {
    const url = new URL(pendingLocation ?? location.href);

    url.searchParams.set("day", dates[dateIndex].num);
    if (!taskbar) url.searchParams.set("taskbar", "hide");
    else url.searchParams.delete("taskbar");
    if (!dock) url.searchParams.set("dock", "hide");
    else url.searchParams.delete("dock");
    if (win) url.searchParams.set("os", "windows");
    else url.searchParams.delete("os");
    url.searchParams.set("mode", mode);
    if (assistant !== "Claude")
      url.searchParams.set("assistant", assistant.toLowerCase());
    else url.searchParams.delete("assistant");

    if (location.protocol !== "file:") updateLocation(url);
  }, [win, mode, dock, taskbar, dateIndex, assistant]);
  useEffect(() => {
    function wheel(e) {
      if (
        !e.target.closest(".canvas") ||
        !["Timeline", "Paused"].includes(page) ||
        emptyDay ||
        menu ||
        e.ctrlKey
      )
        return;
      // Consume every scrub gesture, including throttled events and the ends of the strip.
      if (e.cancelable) e.preventDefault();
      const now = performance.now();
      if (now - wheelTime.current < 45) return;
      wheelTime.current = now;
      play(false);
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      seek(
        jump(minute + Math.sign(d) * Math.ceil(Math.min(3, Math.abs(d) / 40))),
      );
    }
    window.addEventListener("wheel", wheel, { passive: false });
    return () => window.removeEventListener("wheel", wheel);
  }, [page, dateIndex, menu, minute, filters, review]);
  const [prefs, setPrefs] = state(defaults);
  const stack = React.useRef([]);
  const prefPage = page === "Settings" || sections.includes(page);
  React.useLayoutEffect(() => {
    const entry = stack.current.at(-1);
    if (entry?.page === page) {
      document.querySelector(".panel .content")?.scrollTo(0, entry.scroll);
      stack.current.pop();
    }
  }, [page]);
  function backPref() {
    go(stack.current.at(-1).page, true);
  }
  function go(p, back = false) {
    event("");
    if (p !== "Desktop") minimizedPage.current = null;
    if (p === "Connections" && stack.current.at(-1)?.page === "Advanced")
      stack.current.pop();
    if (!back) {
      if (
        p === "Settings" ||
        ![
          ...sections,
          "Shortcuts",
          "Connections",
          "API",
          "Business",
          "Devices",
        ].includes(p)
      )
        stack.current = [];
      else if (prefPage || (page === "Connections" && p === "API"))
        stack.current.push({
          page,
          scroll: document.querySelector(".panel .content")?.scrollTop || 0,
        });
    }
    if (p === "Connect AI" || p === "First answer" || flowPages.includes(p)) {
      hide(false);
      reset();
      setDateIndex(0);
      setMinute(438);
    }
    if (p === "Meetings") pickCall(null);
    if (p === "Transcript") changeSection("Transcript");

    edit(false);
    if (p !== "Timeline") window.getSelection()?.removeAllRanges();
    if (p === "Desktop") hide(true);
    if (["Timeline", "Paused", "Empty day", "Welcome"].includes(p)) hide(false);
    setMenu("");
    play(false);
    set(p);
    copy(false);
    updateLocation("#" + encodeURIComponent(p));
    document.querySelector("main")?.scrollTo(0, 0);
    document.querySelector(".form")?.scrollTo(0, 0);
    document.querySelector(".setup")?.scrollTo(0, 0);
  }
  function select(p) {
    flow.preset(p);
    if (
      p === "Empty day" ||
      steps.includes(p) ||
      p === "Blocked" ||
      (emptyDay &&
        ["Paused", "Timeline", "Filters", "AI search", "Search"].includes(p)) ||
      (p === "Transcript" && !meetings[dateIndex].length)
    )
      changeDay(p === "Empty day" ? 2 : 0);

    reset();
    hide(p === "Desktop");
    if (p === "Shortcuts" || p === "Filters" || p === "Daily summary") {
      go(p);
      return;
    }
    setFull(p === "Storage full");

    if (p === "AI search") type(sampleQuestion);
    else if (p === "No results" || p === "Search")
      type(p === "Search" ? "invoice" : "airport");
    if (p === "Welcome") {
      mic(true);
      link([]);
      upgrade(false);
      pause(false);
      choose("Claude");
    }
    if (["Welcome", "Blocked"].includes(p)) allow(false);
    if (
      [
        "Timeline",
        "Permissions",
        "First capture",
        "Paused",
        "Connect AI",
        "First answer",
      ].includes(p)
    )
      allow(true);
    if (p === "Devices") upgrade(true);
    if (p === "Timeline" || p === "Paused" || p === "Empty day") {
      pause(p === "Paused");
    }
    go(p);
  }
  function open(i) {
    reset();
    pick(i);
    go(emptyDay ? "Empty day" : paused ? "Paused" : "Timeline");
  }
  function openHit(r, scope, hits) {
    reset();
    filter(scope);
    setDateIndex(r.day);
    setMinute(r.time);
    reviewIds.current = new Map(hits.map((hit) => [hit.index, hit.time]));
    reviewing(query.trim());
    go(paused ? "Paused" : "Timeline");
  }
  function step(n) {
    if (!visible.length) return;
    const idx = visible.indexOf(id) + n;
    pick(
      visible[
        constrained
          ? (idx + visible.length) % visible.length
          : Math.max(0, Math.min(visible.length - 1, idx))
      ],
    );
  }
  useEffect(() => {
    function key(e) {
      const k = e.key.toLowerCase(),
        cmd = e.metaKey || e.ctrlKey;
      if (e.key === "Escape") {
        e.preventDefault();
        if (menu) setMenu("");
        else if (eventId) go("Desktop");
        else if (stack.current.length) backPref();
        else if (page === "First answer") flow.back();
        else if (flow.work) flow.back();
        else if (page === "Setup complete") {
          flow.resume(null);
          close();
        } else if (page === "Gathering context") {
          flow.resume("Working");
          go("Working");
        } else if (flowPages.includes(page)) go("Desktop");
        else if (page === "Connect AI" || page === "First capture")
          go("Permissions");
        else if (page === "Permissions") go("Welcome");
        else if ((page === "Meetings" || page === "Transcript") && call)
          go("Meetings");
        else if (editing && range) edit(false);
        else if (selected) window.getSelection().removeAllRanges();
        else if (onTimeline && range) selectRange(null);
        else if (onTimeline && constrained) reset();
        else if (onTimeline || (emptyDay && page === "Empty day"))
          go("Desktop");
        else close();
        return;
      }
      if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || onboarding) return;
      if (!cmd && !e.altKey && k === quick.toLowerCase() && !e.repeat) {
        e.preventDefault();
        toggleTimeline();
        return;
      }
      const trigger = win ? e.altKey && !cmd : e.ctrlKey && e.metaKey;
      if (trigger && ["s", "k"].includes(k)) {
        e.preventDefault();
        if (k === "s") toggleTimeline();
        else searchFor();
        return;
      }
      if (cmd && k === ",") {
        e.preventDefault();
        go("Settings");
        return;
      }
      if (cmd && k === "k") {
        e.preventDefault();
        searchFor();
        return;
      }
      if (k === "?") {
        e.preventDefault();
        go("Shortcuts");
        return;
      }
      if (!onTimeline) return;
      if (
        !cmd &&
        !e.altKey &&
        (!menu || menu === "tools") &&
        e.code === "Space" &&
        !selected &&
        (!e.target.closest("button") || !e.target.matches(":focus-visible"))
      ) {
        e.preventDefault();
        if (!e.repeat) {
          setMenu("");
          transport();
        }
        return;
      }
      if (menu === "tools" && !cmd && k === "f") go("Filters");
      if (menu) return;
      if (cmd) {
        if (k === "c" && (e.shiftKey || !window.getSelection()?.toString())) {
          e.preventDefault();
          if (e.shiftKey) copyImage();
          else copyText(range ? rangeText() : textOfFrame());
        }
        if (k === "g" && constrained) {
          e.preventDefault();
          step(e.shiftKey ? -1 : 1);
        }
        return;
      }
      if (selected) return;
      if (k === "/") {
        e.preventDefault();
        searchFor();
      }
      if (k === "f") go("Filters");
      if (k === "c") caption(!captions);
      if (k === "end") {
        e.preventDefault();
        reset();
        seek(last);
      }
      if (["+", "=", "-"].includes(k))
        setZoom(Math.min(30, Math.max(6, zoom + (k === "-" ? -3 : 3))));
      if (k === "arrowleft" || k === "arrowright") {
        e.preventDefault();
        play(false);
        step(k === "arrowleft" ? -1 : 1);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const group =
    page === "Paused" || page === "Empty day"
      ? "Timeline"
      : page === "No results" || page === "AI search"
        ? "Search"
        : page === "Transcript"
          ? "Meetings"
          : ["Access", "API", "Offline"].includes(page)
            ? "Connections"
            : ["Storage full", "Business", "Devices", ...sections].includes(
                  page,
                )
              ? "Settings"
              : page;
  function btn(label, action, Icon = ArrowRight, cls = "primary") {
    return (
      <button className={cls} onClick={action}>
        {label}
        <Icon />
      </button>
    );
  }
  function row(Icon, title, detail, action) {
    return (
      <div className="row">
        <Icon />
        <div className="grow">
          <b>{title}</b>
          <p>{detail}</p>
        </div>
        {action}
      </div>
    );
  }
  function change(label, on, fn) {
    return (
      <button
        role="switch"
        aria-label={label}
        aria-checked={on}
        className="toggle"
        onClick={() => fn(!on)}
      />
    );
  }
  function access(t) {
    choose(t);
    go("Access");
  }
  const permissions = (
    <>
      {row(
        Monitor,
        "Screen recording",
        "Find text and images from your apps.",
        change("Screen recording", screen, (v) => {
          allow(v);
          pause(!v);
        }),
      )}
      {row(
        Mic,
        "Microphone & system audio",
        "Include spoken words in search and meeting notes.",
        change("Audio", audio, mic),
      )}
    </>
  );
  function setup() {
    if (page === "Connect AI" || flowPages.includes(page)) return flow.setup();
    switch (page) {
      case "Welcome":
        return (
          <>
            <h1>Ask your AI about your day.</h1>
            <p>
              Screenpipe remembers what you saw and heard. Ask Claude or ChatGPT
              what you promised in a meeting, even if you never took notes.
            </p>
            {btn("Get started", () => {
              allow(true);
              go("Permissions");
            })}
          </>
        );
      case "Permissions":
        return (
          <>
            <h1>What should Screenpipe remember?</h1>
            <p>
              Choose what goes into your timeline. You decide separately what
              your AI can read.
            </p>
            {permissions}
            {btn(screen ? "Continue" : "Review screen access", () => {
              pause(!screen);
              go(screen ? "Connect AI" : "Blocked");
            })}
          </>
        );
      case "Blocked":
        return (
          <>
            <h1>Screen access is off.</h1>
            <p>
              Nothing is recording.{" "}
              {win
                ? "Review screen capture permissions in Windows Settings, then return to Screenpipe."
                : "In System Settings, open Privacy & Security → Screen & System Audio Recording and enable Screenpipe."}
            </p>
            {btn("Check permissions again", () => {
              allow(true);
              pause(false);
              go("Permissions");
            })}
          </>
        );
      case "First capture":
        return (
          <>
            <h1>Your timeline has started.</h1>
            <p>
              Screenpipe found this invoice in Preview. Your AI can look up
              details like the total without a file upload.
            </p>
            <div className="mini">
              <Paper id={4} />
            </div>
            {btn("Choose your AI", () => go("Connect AI"))}
          </>
        );
    }
  }
  function content() {
    if (prefPage)
      return (
        <div className="preferences">
          <Preferences
            page={page}
            go={go}
            p={prefs}
            set={setPrefs}
            choices={choices}
            change={change}
            win={win}
            showIcon={win ? taskbar : dock}
            setShowIcon={win ? setTaskbar : setDock}
            invoke={invoke}
            clients={clients}
            screen={screen}
            setScreen={(v) => {
              allow(v);
              pause(!v);
            }}
            audio={audio}
            mic={mic}
            plan={plan}
          />
        </div>
      );
    switch (page) {
      case "Filters":
        return (
          <>
            {facets()}
            {btn(
              "Show " +
                filtered.length +
                (filtered.length === 1 ? " moment" : " moments"),
              () => {
                go(paused ? "Paused" : "Timeline");
              },
            )}
          </>
        );
      case "Shortcuts":
        return (
          <>
            <p>
              Press {quick} while Screenpipe is active or {invoke} from another
              app.
            </p>
            <label className="keyline split">
              Timeline key
              <select
                aria-label="Timeline key"
                value={quick}
                onChange={(e) => bind(e.target.value)}
              >
                {["T", "R", "Y", "V"].map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            {hotkeys.map(([a, b]) => (
              <div key={a} className="keyline split">
                {a}
                <kbd>{b}</kbd>
              </div>
            ))}
          </>
        );
      case "Daily summary":
        return (
          <>
            <small>{dates[dateIndex].label} · DAILY SUMMARY</small>
            {emptyDay ? (
              <p>No captures this day.</p>
            ) : meetings[dateIndex].length ? (
              meetings[dateIndex].map((m) => (
                <div key={m.id}>
                  <h2>{m.title}</h2>
                  <p>{m.summary}</p>
                  <button
                    className="outline"
                    onClick={() => {
                      go("Meetings");
                      pickCall(m.id);
                      changeSection("Recap");
                    }}
                  >
                    {stamp(m.start)} View meeting <ArrowRight />
                  </button>
                </div>
              ))
            ) : (
              <p>{items.map((x) => x[2]).join(" · ")}</p>
            )}
          </>
        );
      case "AI search":
      case "Search":
      case "No results":
        return (
          <SearchPane
            helpSearch={
              emptyDay
                ? null
                : (q) => {
                    go(paused ? "Paused" : "Timeline");
                    setMiss(q);
                    setMenu("chat");
                  }
            }
            catalog={searchIndex()}
            initialDay={dateIndex}
            query={query}
            type={type}
            win={win}
            icons={facetIcons}
            filters={filters}
            Frame={Frame}
            open={openHit}
            close={close}
            aiStart={page === "AI search"}
            recent={recent}
            remember={(q) =>
              rememberRecent((old) =>
                [q, ...old.filter((t) => t !== q)].slice(0, 4),
              )
            }
          />
        );
      case "Meetings":
      case "Transcript":
        return (
          <MeetingPane
            key={call?.id || dateIndex}
            day={dateIndex}
            changeDay={(d) => changeDay(d, true)}
            call={call}
            back={() => go("Meetings")}
            close={close}
            onPick={(m) => {
              pickCall(m.id);
              changeSection("Recap");
              document.querySelector("main")?.scrollTo(0, 0);
            }}
            jump={(t) => {
              reset();
              seek(t);
              go(paused ? "Paused" : "Timeline");
            }}
            section={section}
            changeSection={changeSection}
            copy={copyText}
            entries={entries}
            update={updateEntries}
            minute={minute}
          />
        );
      case "Connections":
        return (
          <>
            <h1>AI connections</h1>
            {clients.includes(tool) && assistants.includes(tool) ? (
              <p>
                In your next {tool} chat, ask “Use Screenpipe to find what I
                worked on this morning.”
              </p>
            ) : (
              <p>Choose which tools can search your captures via MCP.</p>
            )}
            {tools.map((t) => (
              <React.Fragment key={t}>
                {row(
                  Terminal,
                  t,
                  clients.includes(t)
                    ? "Connected · " + (flow.scope[t] || "Today’s screens")
                    : "No access",
                  clients.includes(t)
                    ? btn(
                        "Disconnect",
                        () => flow.disconnect(t),
                        Unplug,
                        "outline",
                      )
                    : btn("Connect", () => access(t), Plug, "outline"),
                )}
              </React.Fragment>
            ))}
            {row(
              Command,
              "Developer API",
              "Local service and permissions",
              btn("Inspect", () => go("API"), ChevronRight, ""),
            )}
            {btn("Try a question", () => {
              flow.preset("Connect AI");
              go("Connect AI");
            })}
          </>
        );
      case "Access":
        return (
          <>
            <h1>
              Allow {tool === "Another AI" ? "another AI" : tool} to search?
            </h1>

            {tool === "Another AI" && (
              <>
                <p>
                  Add Screenpipe as an MCP server in your assistant. Return here
                  to approve access.
                </p>

                <p>
                  Once connected, ask “What changed on invoice 4821? Show the
                  source.”
                </p>
              </>
            )}
            <p>
              Only today’s screen captures on this computer. No audio, other
              devices or future days. Results may be processed by{" "}
              {tool === "Another AI" ? "your assistant" : tool} outside
              Screenpipe. Disconnecting stops future reads.
            </p>
            {btn(
              "Allow for today",
              () => {
                link([...new Set([...clients, tool])]);
                go("Connections");
              },
              Check,
            )}
            {btn("Cancel", () => go("Connections"), ArrowLeft, "")}
          </>
        );
      case "API":
      case "Offline":
        return (
          <>
            <h1>Local API</h1>
            {row(
              Radio,
              page === "Offline"
                ? "Service unavailable"
                : "Ready on this computer",
              "http://localhost:3030",
              page === "Offline"
                ? btn("Retry", () => go("API"))
                : btn(
                    copied ? "Copied" : "Copy",
                    async () => {
                      try {
                        await navigator.clipboard.writeText(
                          "http://localhost:3030",
                        );
                        copy(true);
                      } catch {
                        window.prompt(
                          "Copy the local API address",
                          "http://localhost:3030",
                        );
                      }
                    },
                    Copy,
                    "outline",
                  ),
            )}
            <p>
              {page === "Offline"
                ? "Search from external apps is paused. Saved moments are still available."
                : "Paste the base URL into your API client. Use its bearer token field for authentication. Each assistant needs its own approval."}
            </p>
            {btn("Connections", () => go("Connections"), ArrowLeft, "")}
          </>
        );
      case "Storage full":
        return (
          <>
            <h1>Storage is full.</h1>
            <p>
              Capture stopped. Free space on this computer to resume. Your saved
              moments remain searchable.
            </p>
            {btn("Check again", () => {
              setFull(false);
              open(
                Math.max(
                  0,
                  items.findIndex((x) => x[8] === 4),
                ),
              );
            })}
          </>
        );
      case "Business":
        return (
          <>
            <h1>Switch to Business?</h1>
            <p>
              This changes where new captures go. Review the differences before
              continuing.
            </p>
            {row(
              HardDrive,
              "Personal",
              "Capture history on this computer. No team access.",
            )}
            {row(
              Cloud,
              "Business · Shared Team Data",
              "New captures sync to a company workspace. Workspace access and retention policies apply. Previous history stays on this computer.",
            )}
            {btn("View Business devices", () => {
              upgrade(true);
              go("Devices");
            })}
            {btn(
              "Keep Personal",
              () => {
                upgrade(false);
                go("Settings");
              },
              ArrowLeft,
              "",
            )}
          </>
        );
      case "Devices":
        return (
          <>
            <small>BUSINESS · STUDIO WEST</small>
            <h1>Devices</h1>
            {row(
              Monitor,
              win ? "Surface Laptop" : "MacBook Pro",
              "This computer · " + (stopped ? "Paused" : "Synced"),
            )}
            {row(
              Monitor,
              "Office desktop",
              "Offline · Last sync yesterday at 17:20",
            )}
            <p>
              New captures sync to Studio West. Offline devices catch up when
              they reconnect.
            </p>
            {btn(
              "Return to Personal",
              () => {
                upgrade(false);
                go("Settings");
              },
              ArrowLeft,
              "",
            )}
          </>
        );
    }
  }
  const stopped = paused || !screen || full;
  const desktop = page === "Desktop",
    chatting = page === "First answer";
  const isWindow = mode === "window";
  const fullscreen = !hidden && !onboarding && !isWindow;
  const minimizedPage = React.useRef(null);
  function taskbarClick() {
    if (flow.work || chatting) return flow.back();
    if (desktop) {
      if (flow.pending) return flow.back();
      const restore = minimizedPage.current;
      minimizedPage.current = null;
      if (restore) {
        hide(false);
        go(restore);
      } else toggleTimeline();
    } else {
      minimizedPage.current = page;
      go("Desktop");
    }
  }
  function switchMode(next) {
    changeMode(next);
    setMenu("");
    play(false);
  }
  function choices() {
    return (
      <div className="platform modes" aria-label="Timeline mode">
        {["overlay", "window"].map((m) => (
          <button
            key={m}
            aria-pressed={mode === m}
            className={m === mode ? "selected" : ""}
            onClick={() => switchMode(m)}
          >
            {m === "overlay" ? <Maximize2 /> : <Minimize2 />}
            {m === "overlay" ? "Overlay" : "Window"}
          </button>
        ))}
      </div>
    );
  }

  const overlay = !onboarding && !desktop && group !== "Timeline";
  const status = full
    ? "Storage full"
    : !screen
      ? "Screen off"
      : paused
        ? "Paused"
        : "Recording";
  function close() {
    setMenu("");
    go(
      hidden && !desktop
        ? "Desktop"
        : emptyDay
          ? "Empty day"
          : paused
            ? "Paused"
            : "Timeline",
    );
  }
  function toggle(which) {
    if (which === "chat") setMiss("");
    edit(false);
    setMenu(menu === which ? "" : which);
    if (which !== "tools") play(false);
  }
  function transport() {
    if (minute === last || jump(minute + 1) === minute) pick(visible[0] ?? 0);
    play(!playing);
  }
  function captureControl() {
    if (onboarding && !full && screen) {
      pause(!paused);
      setMenu("");
      return;
    }
    if (full) return go("Storage full");
    if (!screen) return go("Settings");
    pause(!paused);
    if (!hidden && !emptyDay) go(paused ? "Timeline" : "Paused");
    else setMenu("");
  }
  const files = (
    <div className="files">
      <Folder />
      Projects
      <FileText />
      Invoice 4821.pdf
    </div>
  );
  const dialog = (
    <>
      {" "}
      {overlay && (
        <div
          className={"veil " + group}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label={group}
            className="panel"
            key={page}
          >
            {group !== "Search" && !(group === "Meetings" && call) && (
              <div className="panelTitle">
                {[
                  ...sections,
                  "Connections",
                  "Shortcuts",
                  "Business",
                  "Devices",
                  "Storage full",
                  "Access",
                  "API",
                  "Offline",
                ].includes(page) && (
                  <button
                    aria-label="Back"
                    onClick={() =>
                      stack.current.length
                        ? backPref()
                        : go(
                            ["Access", "API", "Offline"].includes(page)
                              ? "Connections"
                              : "Settings",
                          )
                    }
                  >
                    <ArrowLeft />
                  </button>
                )}
                {page === "API"
                  ? "Developer API"
                  : sections.includes(page)
                    ? page
                    : group === "Connections"
                      ? "Settings / Connections"
                      : group}
                <button aria-label="Close overlay" onClick={close}>
                  <X />
                </button>
              </div>
            )}
            <main className="content">{content()}</main>
          </section>
        </div>
      )}
    </>
  );
  const surface =
    hidden || onboarding ? null : (
      <>
        {" "}
        {!emptyDay && (
          <div className="captureLayer" onPointerDown={() => play(false)}>
            <Frame row={items[id]} minute={minute} win={win} />
          </div>
        )}
        <div className="shade" />
        {!emptyDay && (
          <>
            {bar()}
            {menu === "tools" && toolsPanel()}
            {captions && line && !selected && !range && (
              <div className="subtitles">
                {line.name} · {line.text}
              </div>
            )}
          </>
        )}
        {menu === "dates" && (
          <div className="toolpanel dates">
            <small>DECEMBER 2026</small>
            {dates.map((d, i) => (
              <button
                key={i}
                aria-pressed={i === dateIndex}
                onClick={() => changeDay(i)}
              >
                {d.label}
                <span>
                  {!days[i].length
                    ? "No captures"
                    : meetings[i].length === 1
                      ? "1 meeting"
                      : meetings[i].length + " meetings"}
                </span>
              </button>
            ))}
          </div>
        )}
        <div
          className="toolbar"
          onMouseDown={(e) => {
            if (e.button === 0) e.preventDefault();
          }}
        >
          <button
            aria-label="Previous day"
            disabled={dateIndex === dates.length - 1}
            onClick={() => changeDay(dateIndex + 1)}
          >
            <ChevronLeft />
          </button>
          <button
            className="dateButton"
            aria-label="Choose date"
            onClick={() => toggle("dates")}
          >
            <CalendarDays />
            Dec {dates[dateIndex].num}
          </button>
          <button
            aria-label="Next day"
            disabled={!dateIndex}
            onClick={() => changeDay(dateIndex - 1)}
          >
            <ChevronRight />
          </button>
          <button
            aria-label="Search"
            title="Search (/)"
            onClick={() => searchFor()}
          >
            <Search />
          </button>
          <button
            aria-label="Meetings"
            title="Meetings"
            onClick={() => go("Meetings")}
          >
            <Video />
          </button>
          {!emptyDay && (
            <button
              title="Timeline tools"
              aria-label="Timeline tools"
              aria-expanded={menu === "tools"}
              className={"toolsButton" + (active ? " filterOn" : "")}
              onClick={() => toggle("tools")}
            >
              <Ellipsis />
            </button>
          )}
          {!isWindow && (
            <button
              aria-label="Switch to window"
              title="Switch to window"
              onClick={() => switchMode("window")}
            >
              <Minimize2 />
            </button>
          )}
          {!isWindow && (
            <button
              title="Hide timeline"
              aria-label="Hide timeline"
              onClick={() => go("Desktop")}
            >
              <X />
            </button>
          )}
        </div>
        {emptyDay ? (
          <div className="empty">
            <CalendarDays />
            <h2>No captures on December 13</h2>
            {btn("Return to today", () => changeDay(0))}
          </div>
        ) : (
          <Strip
            playing={playing}
            key={"strip-" + dateIndex}
            items={items}
            anchors={anchors}
            last={last}
            at={at}
            zoom={zoom}
            visible={visible}
            range={range}
            selectRange={(r) => {
              edit(false);
              play(false);
              selectRange(r);
            }}
            minute={minute}
            seek={(m) => {
              play(false);
              seek(jump(m));
            }}
            win={win}
          />
        )}
        {(onTimeline || page === "Empty day") && (!menu || menu === "chat") && (
          <TimelineChat
            key={"chat-" + dateIndex}
            open={menu === "chat"}
            toggle={() => toggle("chat")}
            minute={minute}
            day={dates[dateIndex].num}
            range={range}
            last={last}
            calls={meetings[dateIndex]}
            items={items}
            Frame={Frame}
            miss={miss}
            paused={paused}
            full={full}
            filtered={constrained}
            win={win}
            changeCapture={(value) => {
              clearTimeout(pauseTimer.current);
              pause(value);
              if (value)
                pauseTimer.current = setTimeout(() => pause(false), 1800000);
            }}
            preview={(m) =>
              items[at(m)]?.slice(1, 3) ?? ["Timeline", "No captures"]
            }
            jumpTo={(m) => {
              reset();
              seek(m);
              setMenu("");
            }}
          />
        )}
        {dialog}
      </>
    );
  return (
    <div
      data-scene={page}
      data-event={eventId}
      className={
        "app " +
        (light ? "light " : "") +
        (win ? "win" : "mac") +
        (fullscreen ? " immersive" : "")
      }
      onPointerDown={(e) => {
        if (
          !e.target.closest(
            ".popup,.system,.floatingLab,.toolpanel,.toolsButton,.dateButton",
          )
        )
          setMenu("");
      }}
    >
      <Wallpaper win={win} />
      {notice && (
        <div role="status" className="notice">
          {notice}
        </div>
      )}
      {!win && !fullscreen && (!onboarding || chatting || flow.work) && (
        <div className="simDock" aria-label="macOS Dock">
          <i>
            <Folder />
          </i>
          <i>
            <Compass />
          </i>
          <i>
            <Mail />
          </i>
          <i>
            <MessageCircle />
          </i>
          {chatting && (
            <i className="dockAI">
              <AssistantIcon name={assistant} />
            </i>
          )}
          {dock && (
            <button
              title="Screenpipe"
              aria-label="Screenpipe Dock icon"
              onClick={() =>
                flow.pending ? flow.back() : hidden ? toggleTimeline() : close()
              }
            >
              <img

                src="mark.svg"
                alt=""
              />
            </button>
          )}
          <i>
            <Trash2 />
          </i>
        </div>
      )}
      {fullscreen ? (
        <button
          className="floatingLab lab"
          aria-label="Lab"
          onClick={() => toggle("lab")}
        >
          <Layers /> Lab <ChevronDown />
        </button>
      ) : (
        <div className="system">
          {win ? (
            <>
              <span className="windowsLogo">⊞</span>
              <span className="taskapps">
                <Folder />
                <Mail />
                <Compass />
                {chatting && <AssistantIcon name={assistant} />}
              </span>
              {taskbar && (!onboarding || chatting || flow.work) && (
                <button
                  className="taskPipe"
                  title="Screenpipe"
                  aria-label="Screenpipe taskbar icon"
                  aria-pressed={!desktop && !chatting && !flow.work}
                  onClick={taskbarClick}
                >
                  <img

                    src="mark.svg"
                    alt=""
                  />
                </button>
              )}
            </>
          ) : (
            <>
              <svg viewBox="0 0 24 24" fill="currentColor" stroke="none">
                <path d="M17 12c0-2 1-3 3-4-1-2-4-3-6-2l-2 1-3-1c-4-1-7 3-6 8 1 4 4 9 6 8l3-1 3 1c2 1 5-4 6-7-2 0-4-2-4-3M12 5c0-3 2-5 5-5 0 3-2 5-5 5" />
              </svg>
              <b>
                {chatting
                  ? assistant
                  : flow.work
                    ? "Notes"
                    : desktop
                      ? "Finder"
                      : "Screenpipe"}
              </b>
              <span className="syslabels">
                File　 Edit　 View　 Window　 Help
              </span>
            </>
          )}
          <div className="grow" />
          <button className="lab" onClick={() => toggle("lab")}>
            <Layers /> Lab <ChevronDown />
          </button>
          <button
            aria-label="Screenpipe tray"
            title={"Screenpipe · " + status}
            className={
              "tray " +
              (stopped ? "off" : "") +
              (flow.pending && flow.done ? " setupReady" : "")
            }
            onClick={() => toggle("tray")}
          >
            <img alt="" src="mark.svg" />
            <u />
          </button>
          <Wifi />
          <BatteryFull />
          <span>
            {win ? "" : "Tue Dec 15　"}
            {eventId ? eventClock : "5:30 PM"}
          </span>
        </div>
      )}
      {menu === "lab" && (
        <div className="popup labmenu">
          <small>PRODUCT LAB</small>
          <div className="platform">
            {["macOS", "Windows"].map((p, i) => (
              <button
                key={p}
                className={+win === i ? "selected" : ""}
                onClick={() => {
                  reset();
                  platform(!!i);
                  changeMode(i ? "window" : "overlay");
                  setMenu("");
                }}
              >
                {p}
              </button>
            ))}
          </div>
          {choices()}
          <EventPicker trigger={trigger} />
          <label>
            App state{" "}
            <select
              aria-label="App state"
              value={page}
              onChange={(e) => select(e.target.value)}
            >
              {["Setup", "Readiness and recovery", "Desktop"].map(
                (group, i) => (
                  <optgroup label={group} key={group}>
                    {scenes
                      .filter((p) =>
                        flowPages.includes(p)
                          ? i === 1
                          : steps.includes(p) || p === "Blocked"
                            ? i === 0
                            : i === 2,
                      )
                      .map((p) => (
                        <option key={p}>{p}</option>
                      ))}
                  </optgroup>
                ),
              )}
            </select>
          </label>
          {flow.lab}
          {win ? (
            <button aria-pressed={taskbar} onClick={() => setTaskbar(!taskbar)}>
              <Monitor />
              {taskbar ? "Hide taskbar icon" : "Show taskbar icon"}
            </button>
          ) : (
            <button aria-pressed={dock} onClick={() => setDock(!dock)}>
              <Monitor />
              {dock ? "Hide Dock icon" : "Show Dock icon"}
            </button>
          )}
          <button onClick={() => go("Shortcuts")}>
            <Keyboard />
            Keyboard shortcuts
          </button>
          <button onClick={() => theme(!light)}>
            {light ? <Moon /> : <Sun />}
            {light ? "Dark" : "Light"} theme
          </button>
          <button onClick={() => select("Welcome")}>
            <ArrowLeft />
            Restart setup
          </button>
        </div>
      )}
      {menu === "tray" && (
        <div className="popup traymenu">
          <div className="split">
            <Brand />
            <small>{status}</small>
          </div>
          {flow.pending && (
            <button className="resumeSetup" onClick={flow.back}>
              <ArrowRight />
              {flow.answered || flow.pending === "Setup complete"
                ? "Finish setup"
                : flow.done && flow.canRead
                  ? "Ready to try " + assistant
                  : "Resume setup"}
            </button>
          )}
          <button
            onClick={() =>
              hidden
                ? go(emptyDay ? "Empty day" : paused ? "Paused" : "Timeline")
                : go("Desktop")
            }
          >
            <Clock3 />
            {hidden ? "Show timeline" : "Hide timeline"} <small>{invoke}</small>
          </button>
          <button onClick={captureControl}>
            {stopped ? <Play /> : <Pause />}
            {full
              ? "Manage storage"
              : !screen
                ? "Review access"
                : paused
                  ? "Resume recording"
                  : "Pause recording"}
          </button>
          <button onClick={() => go("Settings")}>
            <Settings2 />
            Settings… <small>{win ? "Ctrl" : "⌘"} ,</small>
          </button>
        </div>
      )}
      {eventId && (
        <DesktopEvent
          key={run}
          id={eventId}
          clock={clock}
          entries={entries}
          update={updateEntries}
          route={follow}
          icon="mark.svg"
          exit={() => go("Desktop")}
        />
      )}
      {flow.notification}
      {flow.answered && onTimeline && !menu && flow.pending && (
        <div className="returnPill sourceReturn">
          <button onClick={flow.finish}>
            <img src="mark.svg" alt="" />
            Finish setup <ArrowRight />
          </button>
        </div>
      )}
      {flow.work ? (
        flow.workView
      ) : chatting ? (
        <AssistantDemo
          name={assistant}
          audio={flow.withTranscript}
          win={win}
          onBack={flow.back}
          onReply={flow.reply}
          finish={flow.finish}
          automatic={flow.automatic}
          menuOpen={!!menu}
          onSource={(time) => {
            reset();
            setMinute(time);
            go(paused ? "Paused" : "Timeline");
          }}
        />
      ) : onboarding ? (
        <div className="setup">
          <div className="hero">
            <Brand />
            <small>SCREENPIPE &nbsp; / &nbsp; 3.0</small>
          </div>
          <div className="form">
            <section>
              <div className="progress" aria-hidden="true">
                {["Welcome", "Permissions", "Connect AI", "Ready"].map(
                  (s, i) => (
                    <span
                      key={s}
                      className={
                        i <=
                        (page === "Welcome"
                          ? 0
                          : page === "Connect AI"
                            ? 2
                            : flowPages.includes(page)
                              ? 3
                              : 1)
                          ? "filled"
                          : ""
                      }
                    />
                  ),
                )}
              </div>
              {setup()}
            </section>
          </div>
        </div>
      ) : (
        <>
          {hidden ? (
            files
          ) : (
            <>
              {isWindow ? (
                <>
                  <div className="backdrop" />
                  {files}
                  <DesktopWindow
                    win={win}
                    hide={() => go("Desktop")}
                    expand={() => switchMode("overlay")}
                  >
                    {surface}
                  </DesktopWindow>
                </>
              ) : (
                <div className="canvas">{surface}</div>
              )}
            </>
          )}
          {hidden && dialog}
        </>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
