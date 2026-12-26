// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import { earlierCalls, copyReview } from "./history";
import React, { useState } from "react";
import {
  ArrowLeft,
  Ellipsis,
  NotebookPen,
  AudioLines,
  ArrowUp,
  Sparkles,
  X,
  ChevronRight,
  ChevronLeft,
  ArrowUpRight,
  Copy,
  Search,
  Video,
  Clock3,
  Download,
} from "lucide-react";

export const stamp = (m) =>
  String(9 + Math.floor(m / 60)).padStart(2, "0") +
  ":" +
  String(m % 60).padStart(2, "0");

const calls = [
  [
    [
      14,
      21,
      "Operations sync",
      "Sam Patel",
      "Meet",
      "Do we pay freight on this order?",
      "No. Hold invoices that include unapproved freight.",
      "I’ll check Northstar against order 4821.",
      "The purchase order covers four units at $300 each. Shipping isn’t on it.",
      "Hold any invoice that exceeds the approved order until the supplier confirms the difference in writing.",
      "Mia · Compare the invoice with the $1,200 order",
      "Sam · Request written approval for any freight",
    ],
    [
      120,
      32,
      "Spring campaign review",
      "Lena Park",
      "Zoom",
      "Which image should lead the spring launch?",
      "The greenhouse shot. On a phone the wide one loses the product.",
      "Could we keep the wide shot for the email?",
      "Yes, but use the tighter crop on the homepage. Leave room for the headline on the left.",
      "Lead the homepage with the greenhouse portrait and use the wide image in email.",
      "Mia · Send the mobile crop to design",
      "Lena · Check headline contrast before Thursday",
    ],
    copyReview,
    [
      270,
      24,
      "Northstar · Shipping charges",
      "Jamie Ross",
      "Meet",
      "We received invoice 4821 with a $50 freight line. Can you walk me through it?",
      "The warehouse applied expedited delivery when the truck missed pickup.",
      "We never approved express delivery. Can you reissue at the original amount?",
      "Yes. I’ll remove the charge rather than issue a separate credit.",
      "Northstar will replace the $1,250 invoice with a $1,200 version. Keep payment on hold until it arrives.",
      "Jamie · Send the revised PDF today",
      "Mia · Release payment after matching the replacement",
    ],
    [
      420,
      18,
      "Studio handoff",
      "Noah Ellis",
      "Teams",
      "Can the install team still get into Studio B tomorrow?",
      "The lift is booked until ten. The side entrance is clear after that.",
      "Let’s move load-in to 10:30 and keep the client review at two.",
      "I can have the lights ready by noon if we use the east wall.",
      "Move Wednesday’s load-in to 10:30 and keep the 2 PM client review.",
      "Noah · Update the crew calendar",
      "Mia · Confirm access with reception",
    ],
  ],
  [
    [
      30,
      25,
      "Monday planning",
      "Sam Patel",
      "Meet",
      "What needs to be done before the holiday break?",
      "Close the outstanding orders and approve the spring shoot.",
      "Can we move the archive work to January?",
      "Yes. Nobody needs those assets for launch.",
      "Prioritize open purchase orders and spring production. Defer archive work until January.",
      "Mia · Review all outstanding orders",
      "Sam · Reserve January archive time",
    ],
    [
      150,
      45,
      "Site walkthrough",
      "Noah Ellis",
      "Teams",
      "Will the freight elevator fit the new backdrop?",
      "It’s too short by eight inches. We need two panels.",
      "Can we hide the seam behind the shelf?",
      "Yes, if the shelf moves thirty centimeters left.",
      "Split the backdrop into two panels and hide the seam behind the shelving.",
      "Noah · Revise the floor plan",
      "Mia · Order the second panel",
    ],
    [
      330,
      28,
      "Casting shortlist",
      "Lena Park",
      "Zoom",
      "Which of the test reels should go to the client?",
      "Alex and Jo have the most natural movement.",
      "Do we have usage rights for both?",
      "Social is covered. Print needs a separate quote.",
      "Send two reels for digital approval. Hold print until licensing is priced.",
      "Lena · Share Alex and Jo’s reels",
      "Mia · Get a print usage quote",
    ],
  ],
  [],
  [],
  [
    [
      45,
      30,
      "Budget close",
      "Sam Patel",
      "Meet",
      "Do the studio rentals reconcile?",
      "December is $320 over because the weekend hours posted late.",
      "Can we use the unspent travel allowance?",
      "Yes. Keep the original estimate in the report.",
      "Move $320 from travel to studio rentals and retain the original estimate.",
      "Sam · Update the ledger",
      "Mia · Approve the revised forecast",
    ],
    [
      210,
      35,
      "Lighting test",
      "Noah Ellis",
      "Zoom",
      "How did the matte finish look in camera?",
      "It killed the glare but the shadows were too hard.",
      "Could we soften the key light?",
      "A larger silk worked best in take four.",
      "Use take four as the reference and rent the larger silk.",
      "Noah · Add diffusion to the rental list",
      "Mia · Share take four with the client",
    ],
    [
      390,
      20,
      "Weekly wrap",
      "Lena Park",
      "Meet",
      "What should we show on Monday?",
      "The revised boards and a single motion test.",
      "Should we include the old route?",
      "No, it distracts from the approved concept.",
      "Present the revised boards and one motion test on Monday.",
      "Mia · Archive the previous route",
      "Lena · Export a short motion clip",
    ],
  ],
  [
    [
      60,
      22,
      "Supplier check-in",
      "Jamie Ross",
      "Teams",
      "Can you deliver all four units together?",
      "Yes, if we dispatch from the west warehouse.",
      "Is standard delivery included?",
      "It is. Expedited service would need written approval.",
      "Order four units with standard delivery included. No expedited freight is authorized.",
      "Jamie · Confirm warehouse availability",
      "Mia · Issue purchase order 4821",
    ],
    [
      240,
      40,
      "Brand direction",
      "Lena Park",
      "Zoom",
      "What made the outdoor concept feel stronger?",
      "Natural texture. The white studio setup feels too clinical.",
      "What if we bring plants into the studio?",
      "That would keep the light consistent and still feel organic.",
      "Bring greenhouse textures indoors for the spring shoot.",
      "Lena · Build a plant reference board",
      "Mia · Check availability with the florist",
    ],
  ],
  [
    [
      15,
      20,
      "Studio stand-up",
      "Noah Ellis",
      "Meet",
      "Do we have both rooms next week?",
      "Studio A is booked on Wednesday. B is open.",
      "Will the smaller room work?",
      "Yes, if we move the monitors outside.",
      "Reserve Studio B and use the corridor for monitors.",
      "Noah · Place the room hold",
      "Mia · Confirm the monitor cart",
    ],
    [
      180,
      38,
      "Client kickoff",
      "Alex Rivera",
      "Zoom",
      "What should the first release include?",
      "We need a landing page and three launch emails.",
      "Does the film have to ship at the same time?",
      "No. Give it another week for finishing.",
      "Launch the site and three emails first. Release the film one week later.",
      "Alex · Share approved copy",
      "Mia · Send a revised schedule",
    ],
    [
      350,
      25,
      "Production estimates",
      "Sam Patel",
      "Meet",
      "How much room is left for equipment?",
      "We have $1,200 after location fees.",
      "Can we get four units within that?",
      "Northstar quoted $300 per unit with standard shipping.",
      "Cap the equipment purchase at $1,200 including delivery.",
      "Sam · Confirm the approved cap",
      "Mia · Ask Northstar about stock",
    ],
  ],
  ...earlierCalls,
];
export const dates = calls.map((_, i) => {
  const name = ["Tue", "Mon", "Sun", "Sat", "Fri", "Thu", "Wed"][i % 7];
  return { name, label: name + ", Dec " + (15 - i), num: 15 - i };
});
export const meetings = calls.map((list, day) =>
  list.map(
    ([start, duration, title, guest, app, q, a, b, c, summary, ...tasks]) => {
      const names = ["Mia Chen", guest];
      const lines = [
        q,
        a,
        b,
        c,
        summary,
        ...tasks.map(
          (t) =>
            "I’ll " +
            t.split(" · ")[1].replace(/^./, (x) => x.toLowerCase()) +
            ".",
        ),
      ];
      const offsets = [
        0,
        1,
        2,
        Math.floor(duration * 0.35),
        Math.floor(duration * 0.6),
        duration - 4,
        duration - 1,
      ];
      const turns = lines.map((text, i) => ({
        text,
        time: start + offsets[i],
        name:
          i < 5
            ? names[i % 2]
            : names.find((n) => n.startsWith(tasks[i - 5].split(" ")[0])),
      }));
      return {
        id: day + "-" + start,
        start,
        duration,
        end: start + duration,
        title,
        guest,
        app,
        summary,
        tasks,
        turns,
        names,
      };
    },
  ),
);
export function currentLine(call, m) {
  return call.turns.findLast((x) => x.time <= m) || call.turns[0];
}
export function MeetingPane({
  day,
  changeDay,
  call,
  back,
  close,
  onPick,
  jump,
  section,
  changeSection,
  copy,
  entries,
  update,
  minute,
}) {
  const [query, search] = useState("");
  const [speaker, choose] = useState("");
  const [question, ask] = useState("");
  const [filter, setFilter] = useState("");
  const data = entries[call?.id] || { notes: "", done: [] };
  const save = (patch) =>
    update({ ...entries, [call.id]: { ...data, ...patch } });
  const list = meetings[day];
  const adjacent = (d) => (
    <button
      aria-label={d < 0 ? "Newer meeting day" : "Older meeting day"}
      disabled={!dates[day + d]}
      onClick={() => {
        setFilter("");
        changeDay(day + d);
      }}
    >
      {d < 0 ? <ChevronRight /> : <ChevronLeft />}
    </button>
  );
  const visible = list.filter((m) =>
    [
      m.title,
      m.guest,
      m.app,
      m.summary,
      entries[m.id]?.notes,
      ...m.turns.map((t) => t.text),
    ]
      .join(" ")
      .toLowerCase()
      .includes(filter.trim().toLowerCase()),
  );
  if (!call)
    return (
      <div className="meetList">
        <div className="dateNav">
          {adjacent(1)}
          <b>{dates[day].label}</b>
          {adjacent(-1)}
        </div>
        {list.length > 0 && (
          <label className="findCall">
            <Search />
            <input
              placeholder="Find a call, person or phrase"
              aria-label="Find a meeting"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </label>
        )}
        {visible.length > 0 ? (
          <>
            <small className="countCalls">
              {visible.length} {visible.length === 1 ? "MEETING" : "MEETINGS"}
              　·　{visible.reduce((n, m) => n + m.duration, 0)} MIN
            </small>
            {visible.map((m) => (
              <div
                key={m.id}
                className={
                  "meetingRow " +
                  (minute >= m.start && minute < m.end ? "here" : "")
                }
              >
                <button className="openCall" onClick={() => onPick(m)}>
                  <span className="when">
                    {stamp(m.start)}
                    <small>{m.duration}m</small>
                  </span>
                  <span className="who">
                    <b>{m.title}</b>
                    <span>
                      {m.guest} · {m.app}
                    </span>
                    {entries[m.id]?.notes && <small>My notes</small>}
                  </span>
                  <ChevronRight />
                </button>
                <button
                  className="timeLink"
                  onClick={() => jump(m.start)}
                  aria-label={"Show " + m.title + " in timeline"}
                  title="Show in timeline"
                >
                  <Clock3 />
                </button>
              </div>
            ))}
          </>
        ) : (
          <div className="quietDay">
            <Video />
            <h2>{filter ? "No matches" : "No meetings"}</h2>
            <p>
              {filter
                ? "Try a name or a different phrase."
                : day === 2
                  ? "There are no captures for this day."
                  : "This day has screen captures but no calls."}
            </p>
            <button
              className="outline"
              onClick={() => (filter ? setFilter("") : changeDay(0))}
            >
              {filter ? "Clear search" : "Back to today"}
            </button>
          </div>
        )}
      </div>
    );
  const turns = call.turns.filter(
    (t) =>
      (!speaker || t.name === speaker) &&
      [t.name, t.text]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const markdown = [
    "# " + call.title,
    dates[day].label + " · " + stamp(call.start) + " – " + stamp(call.end),
    call.names.join(", "),
    "",
    call.summary,
    "",
    ...call.tasks.map(
      (t, i) => "- [" + (data.done.includes(i) ? "x" : " ") + "] " + t,
    ),
    "",
    data.notes,
    "",
    "## Transcript excerpts",
    ...call.turns.map((t) => stamp(t.time) + " " + t.name + " — " + t.text),
  ].join("\n");
  function download() {
    const url = URL.createObjectURL(
      new Blob([markdown], { type: "text/markdown" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download =
      "2026-12-" +
      dates[day].num +
      "-" +
      call.title.replace(/[^A-Za-z0-9]+/g, "-") +
      ".md";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  const transcript = section === "Transcript";
  const summary = [
    call.title,
    call.summary,
    ...call.tasks.map((t, i) => (data.done.includes(i) ? "✓ " : "• ") + t),
  ].join("\n");
  const source = (i) => (
    <button
      className="noteSource"
      title="Show in timeline"
      aria-label={"Jump to " + stamp(call.turns[i].time)}
      onClick={() => jump(call.turns[i].time)}
    >
      {stamp(call.turns[i].time)} <ArrowUpRight />
    </button>
  );
  const initials = (name) =>
    name
      .split(" ")
      .map((w) => w[0])
      .join("");
  return (
    <>
      <header className="noteBar">
        <button onClick={back} aria-label="All meetings">
          <ArrowLeft /> Meetings
        </button>
        <button
          title="Copy summary"
          aria-label="Copy summary"
          onClick={() => copy(summary)}
        >
          <Copy />
        </button>
        <details
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget))
              e.currentTarget.open = false;
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape" && e.currentTarget.open) {
              e.stopPropagation();
              e.currentTarget.open = false;
            }
          }}
        >
          <summary aria-label="Meeting actions">
            <Ellipsis />
          </summary>
          <div
            className="noteMenu"
            onClick={(e) => (e.currentTarget.parentElement.open = false)}
          >
            <button onClick={() => copy(markdown)}>
              <Copy />
              Copy all
            </button>
            <button disabled={!data.notes} onClick={() => copy(data.notes)}>
              <NotebookPen />
              Copy my notes
            </button>
            <button onClick={download}>
              <Download />
              Export Markdown
            </button>
          </div>
        </details>
        <button aria-label="Close overlay" onClick={close}>
          <X />
        </button>
      </header>
      <div className="callView">
        <h1>{call.title}</h1>
        <div className="noteMeta">
          {dates[day].label} · {stamp(call.start)} – {stamp(call.end)} ·{" "}
          {call.duration} min
        </div>
        <div className="notePeople">
          {call.names.map((name) => (
            <span key={name} title={name}>
              {initials(name)}
            </span>
          ))}
          <div>
            {call.names.join(", ")} · {call.app}
          </div>
        </div>
        <div className="callTabs">
          <button
            aria-pressed={!transcript}
            onClick={() => changeSection("Recap")}
          >
            <NotebookPen />
            Notes
          </button>
          <button
            aria-pressed={transcript}
            onClick={() => changeSection("Transcript")}
          >
            <AudioLines />
            Transcript
          </button>
          <button
            title="Show in timeline"
            aria-label="Show in timeline"
            onClick={() => jump(call.start)}
          >
            <Clock3 />
            Timeline
            <ArrowUpRight />
          </button>
        </div>
        {!transcript ? (
          <>
            <h2>Decision {source(4)}</h2>
            <p className="recapText">{call.summary}</p>
            <blockquote>
              {call.turns[3].text}
              <footer>
                {call.guest} {source(3)}
              </footer>
            </blockquote>
            <h2>
              Next steps{" "}
              <span>
                {data.done.length}/{call.tasks.length}
              </span>
            </h2>
            {call.tasks.map((task, i) => {
              const [owner, text] = task.split(" · ");
              return (
                <div key={task} className="actionLine">
                  <label className="todo">
                    <input
                      type="checkbox"
                      checked={data.done.includes(i)}
                      onChange={(e) =>
                        save({
                          done: e.target.checked
                            ? [...data.done, i]
                            : data.done.filter((n) => n !== i),
                        })
                      }
                    />
                    <span>{text}</span>
                    <b>{owner}</b>
                  </label>
                  {source(i + 5)}
                </div>
              );
            })}
            <h2>My notes</h2>
            <textarea
              aria-label="My meeting notes"
              value={data.notes}
              onChange={(e) => save({ notes: e.target.value })}
              placeholder="Add a note…"
            />
          </>
        ) : (
          <>
            <label className="findCall">
              <Search />
              <input
                aria-label="Search transcript"
                value={query}
                onChange={(e) => search(e.target.value)}
                placeholder="Find a phrase"
              />
            </label>
            <div className="speakerLine">
              <small>EXCERPTS</small>
              <select
                aria-label="Speaker"
                value={speaker}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="">All speakers</option>
                {call.names.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </div>
            {turns.map((t) => (
              <div className="turn" key={t.time}>
                <button
                  className="timeLink"
                  title="Jump to this moment"
                  onClick={() => jump(t.time)}
                >
                  {stamp(t.time)} <ArrowUpRight />
                </button>
                <div>
                  <b>{t.name}</b>
                  <p>{t.text}</p>
                </div>
              </div>
            ))}
            {!turns.length && (
              <p>
                No excerpts match.{" "}
                <button
                  onClick={() => {
                    choose("");
                    search("");
                  }}
                >
                  Reset
                </button>
              </p>
            )}
          </>
        )}
      </div>
      <div className="askDock">
        {question && (
          <div className="answerExcerpt">
            <button aria-label="Dismiss answer" onClick={() => ask("")}>
              <X />
            </button>
            <b>{question}</b>
            <MeetingAnswer question={question} call={call} source={source} />
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const field = e.currentTarget.elements.question;
            if (field.value.trim()) {
              ask(field.value.trim());
              field.value = "";
            }
          }}
        >
          <Sparkles />
          <input
            name="question"
            aria-label="Ask about this meeting"
            placeholder="Ask about this meeting…"
            required
          />
          <button aria-label="Ask">
            <ArrowUp />
          </button>
        </form>
      </div>
    </>
  );
}

function MeetingAnswer({ question, call, source }) {
  const q = question.toLowerCase();
  const person = /\b(i|my|me)\b/.test(q)
    ? call.names[0]
    : call.names.find((n) =>
        q.split(/[^a-z]+/).includes(n.split(" ")[0].toLowerCase()),
      );
  if (
    /next|follow|task|promise|action|responsible|to.do|will |should i|do i|needs? to|going to|agreed to/.test(
      q,
    )
  ) {
    return call.tasks.map((t, i) =>
      person && !person.startsWith(t.split(" ")[0]) ? null : (
        <p key={t}>
          {t} {source(i + 5)}
        </p>
      ),
    );
  }
  if (/decid|decision|summary|summar|agreed|recap/.test(q))
    return (
      <p>
        {call.summary} {source(4)}
      </p>
    );
  const terms =
    q
      .match(/[a-z0-9]{3,}/g)
      ?.filter(
        (w) =>
          !"what who was did the for and how can you why about that this meeting said does"
            .split(" ")
            .includes(w),
      ) || [];
  const best = call.turns
    .map((t, i) => ({
      t,
      i,
      score:
        terms.filter((w) => t.text.toLowerCase().includes(w)).length +
        (person && /say|said/.test(q) ? 1 : 0),
    }))
    .filter((r) => r.score && (!person || r.t.name === person))
    .sort((a, b) => b.score - a.score)[0];
  return best ? (
    <p>
      {best.t.name} · “{best.t.text}” {source(best.i)}
    </p>
  ) : (
    <p>I couldn’t find that in the transcript. Try “What did we decide?”</p>
  );
}
