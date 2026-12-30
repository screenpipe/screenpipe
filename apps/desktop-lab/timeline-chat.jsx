// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import { groups, tasksFor, ToolLog, ClipPreview } from "./timeline-tasks";
import React, { useState, useRef, useLayoutEffect } from "react";
import {
  X,
  ArrowUp,
  ArrowUpRight,
  AudioLines,
  Clock3,
  Plus,
  Square,
  LayoutGrid,
  ArrowLeft,
  MessageCircle,
} from "lucide-react";
import { stamp } from "./meetings";

export function TimelineChat({
  open,
  toggle,
  minute,
  day,
  range,
  last,
  calls,
  preview,
  jumpTo,
  items,
  paused,
  full,
  filtered,
  win,
  changeCapture,
  Frame,
  miss,
}) {
  const meeting =
    calls.find((m) => m.start <= minute && minute < m.end) ||
    calls.findLast((m) => m.start <= minute) ||
    calls[0];
  const sample =
    range || (last >= 75 ? [65, 75] : [Math.max(2, last - 10), last]);
  const interval = sample.map(stamp).join(" to ");
  const speakerPrompt =
    meeting && "I think the speakers are mixed up in " + meeting.title + ".";
  const starters = [
    speakerPrompt,
    "What was I doing at " + stamp(minute) + "?",
    "Delete recordings from " + interval,
  ].filter(Boolean);
  const [draft, type] = useState("");
  const [history, setHistory] = useState([]);
  const latest = history.at(-1);
  const { list, ids, context } = tasksFor({
    minute,
    day,
    range,
    items,
    calls,
    meeting,
    preview,
    paused,
    full,
    filtered,
    win,
    latest,
  });
  const [suggest, showSuggestions] = useState(false);
  const [browse, showBrowse] = useState(false);
  const [progress, advance] = useState(0);
  function scenario(task, q = task.label) {
    return { ...task, q, task: task.id };
  }
  function launch(task) {
    showSuggestions(false);
    showBrowse(false);
    follow.current = true;
    setPending(scenario(task));
    type("");
  }
  const [pending, setPending] = useState(() => {
    if (!open) return null;
    if (miss) {
      const terms = miss
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t.length >= 3);
      const hits = items.filter((x) =>
        terms.some((t) =>
          [x[1], x[2], x[5]].join(" ").toLowerCase().includes(t),
        ),
      );
      return {
        q: "Why couldn’t I find “" + miss + "”?",
        tools: [
          ["check-filters", "Dec " + day],
          ["search-content", hits.length + " related moments"],
          ["list-meetings", calls.length + " calls"],
        ],
        body: hits.length
          ? "I removed the filters and matched individual words. Try “" +
            hits[0][2] +
            "” in " +
            hits[0][1] +
            "."
          : "I checked this day’s screen text and meeting summaries without filters. No match for “" +
            miss +
            "”. Try another day or check whether another device is still syncing.",
        time: hits[0]?.[7],
      };
    }
    const demo = new URLSearchParams(location.search).get("chat");
    if (list[Number(demo) - 1]) return scenario(list[Number(demo) - 1]);
    if (demo === "delete") return respond(starters.at(-1));
    return demo === "speaker" && speakerPrompt
      ? speakerReply(speakerPrompt, meeting)
      : null;
  });
  const [partial, write] = useState("");
  const input = useRef(),
    log = useRef(),
    follow = useRef(true);
  React.useEffect(() => {
    if (!pending) return;
    // Deliver the local fixture in short bursts, pausing at punctuation.
    const chunks = pending.body.match(/\S+\s*/gu) || [];
    let index = 0,
      text = "",
      timer;
    function push() {
      const chunk = chunks[index++] || "";
      text += chunk;
      if (index === chunks.length || !chunk) {
        if (pending.capture !== undefined) changeCapture(pending.capture);
        advance(0);
        setHistory((prev) => [...prev, pending]);
        setPending(null);
        write("");
        return;
      }
      write(text);
      timer = setTimeout(
        push,
        /[.!?]$/.test(chunk.trim())
          ? 210
          : /[,;]$/.test(chunk.trim())
            ? 120
            : 42 + Math.min(68, chunk.length * 6),
      );
    }
    let done = 0;
    function step() {
      advance(++done);
      if (done < pending.tools.length) timer = setTimeout(step, 580);
      else timer = setTimeout(push, 120);
    }
    timer = pending.tools?.length
      ? setTimeout(step, 580)
      : setTimeout(push, 320);
    return () => clearTimeout(timer);
  }, [pending]);
  useLayoutEffect(() => {
    if (open) {
      if (pending || !history.length) follow.current = true;
      input.current.focus({ preventScroll: true });
    }
  }, [open, pending?.q, history.length === 0 && !pending]);
  useLayoutEffect(() => {
    if (open && follow.current)
      log.current.scrollTop = log.current.scrollHeight;
  }, [open, history, pending, partial, progress, browse]);
  function stop() {
    advance(0);
    setHistory([
      ...history,
      {
        q: pending.q,
        body: partial.trimEnd(),
        stopped: true,
        tools: pending.tools?.slice(0, progress),
      },
    ]);
    setPending(null);
    write("");
  }
  function speakerReply(q, m) {
    const line = m.turns[1];
    return {
      q,
      body:
        "I found this line under " +
        line.name +
        "’s name. Is this the one you meant?",
      line,
      m,
      choice: "speaker",
      tools: [
        ["get-meeting", m.title],
        ["search-speakers", line.name],
      ],
    };
  }
  function respond(q) {
    const prior = latest?.m || meeting;
    const times = Array.from(
      q.matchAll(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/g),
      (m) => (Number(m[1]) - 9) * 60 + Number(m[2]),
    );
    const task =
      !items.length && /empty|gap/i.test(q)
        ? list[0]
        : list.find((t) => t.label === q) || list.find((t) => t.match.test(q));
    if (
      task &&
      !/^(cancel|never mind|nevermind|no thanks)\b/i.test(q) &&
      !/delete|erase/i.test(q)
    )
      return scenario(task, q);
    if (/^(cancel|never mind|nevermind|no thanks|stop)\b/i.test(q))
      return { q, body: "Okay, I left everything as it was." };
    if (
      /delete|remove|erase|clear/i.test(q) ||
      (latest?.choice === "range" && times.length === 2)
    ) {
      const [a, b] = times;
      if (
        times.length !== 2 ||
        a < 2 ||
        b > last ||
        a >= b ||
        /\b(am|pm)\b|yesterday|tomorrow|\d{4}/i.test(q)
      )
        return {
          q,
          choice: "range",
          body:
            "Which part of Dec " +
            day +
            " should I remove? Give me a start and end time between 09:02 and " +
            stamp(last) +
            ".",
        };
      return {
        q,
        choice: "delete",
        tools: [
          ["activity-summary", stamp(a) + " – " + stamp(b)],
          ["preview-deletion", b - a + " minutes"],
        ],
        body:
          "That covers " +
          (b - a) +
          " minutes on Dec " +
          day +
          ", from " +
          stamp(a) +
          " to " +
          stamp(b) +
          ". Deleting it would permanently remove the screen recordings, audio and transcript. Want to preview the deletion?",
      };
    }
    if (
      times.length === 1 &&
      times[0] >= 2 &&
      times[0] <= last &&
      !/speaker|who said/i.test(q)
    ) {
      const time = times[0],
        [app, title] = preview(time);
      return {
        q,
        time,
        body:
          "At " + stamp(time) + " you had “" + title + "” open in " + app + ".",
      };
    }
    if (prior) {
      const m = prior,
        line = latest?.line || m.turns[1];
      const person = m.names.find((n) =>
        new RegExp("\\b" + n.split(" ")[0] + "\\b", "i").test(q),
      );
      if (
        latest?.choice === "scope" &&
        /just|only|this one|all|whole|every/i.test(q)
      ) {
        const all = /all|whole|every/i.test(q);
        return {
          q,
          m,
          line,
          person: latest.person,
          choice: "undo",
          body: all
            ? "In the preview, I relabeled all " +
              m.turns.filter((t) => t.name === line.name).length +
              " passages from " +
              line.name +
              " as " +
              latest.person +
              " in this meeting."
            : "I changed just that line to " +
              latest.person +
              " in the preview. The rest of the meeting is unchanged.",
        };
      }
      if (person && latest?.line) {
        if (person === line.name)
          return {
            q,
            m,
            body: "Got it. I’ll keep " + person + " on that line.",
          };
        return {
          q,
          m,
          line,
          person,
          choice: "scope",
          body:
            "Got it, that was " +
            person +
            ". Should I change just this line or every line labeled " +
            line.name +
            " in " +
            m.title +
            "?",
        };
      }
      if (/before|previous|earlier|after|next|later/i.test(q) && latest?.line) {
        const other =
          m.turns[
            m.turns.indexOf(line) +
              (/before|previous|earlier/i.test(q) ? -1 : 1)
          ];
        return other
          ? {
              q,
              m,
              line: other,
              choice: "speaker",
              body:
                "Here’s the adjacent line. It’s labeled " +
                other.name +
                ". Who was speaking?",
            }
          : {
              q,
              m,
              line,
              choice: "speaker",
              body: "That’s the end of the available transcript in that direction.",
            };
      }
      if (/summary|summarize|recap|decide|agreed|why|what happened/i.test(q))
        return { q, m, body: m.summary, time: m.start };
      if (/speaker|voice|who said|identif|wrong person|mixed up/i.test(q))
        return speakerReply(q, m);
      if (latest?.choice === "speaker")
        return {
          q,
          m,
          line,
          choice: "speaker",
          body:
            "Who should I credit for that line? I found " +
            m.names.join(" and ") +
            " in this meeting.",
        };
    }
    return {
      q,
      body:
        "I can look up a moment on Dec " +
        day +
        ", check a speaker label or preview a deletion. Try asking “What was on screen at " +
        stamp(minute) +
        "?”",
    };
  }
  async function apply(task, alt) {
    type("");
    const { action, outcome } = alt || task;
    const reply = {
      q: action,
      body: outcome,
      task: task.id,
      tools: [[task.tool, task.id === 18 ? "Guide" : "Preview"]],
    };
    if (task.tool === "control-recording") reply.capture = !paused;
    if (task.id === 19) reply.clip = task.time;
    if (task.id === 8) {
      jumpTo(task.time);
      return;
    }
    if (task.id === 18) {
      try {
        await navigator.clipboard.writeText(outcome);
        reply.body = "Copied the guide. You can paste it into your team docs.";
      } catch {
        reply.body =
          "Select the guide above to copy it. Clipboard access is unavailable.";
      }
    }
    follow.current = true;
    setPending(reply);
  }
  function send(text, answer) {
    const q = text.trim();
    if (!q || pending) return;
    showSuggestions(false);
    if (
      latest?.action &&
      [latest.action.toLowerCase(), "yes", "yes please", "go ahead"].includes(
        q.toLowerCase(),
      )
    )
      return apply(latest);
    if (latest?.alt && q.toLowerCase() === latest.alt.action.toLowerCase())
      return apply(latest, latest.alt);
    follow.current = true;
    const result = answer ? { q, body: answer } : respond(q);
    if (result.time != null && !result.tools)
      result.tools = [["frame-context", stamp(result.time)]];
    if (result.choice === "scope" || result.choice === "undo")
      result.tools = [
        ["get-meeting", result.m.title],
        ["preview-speaker", result.person],
      ];
    setPending(result);
    type("");
  }
  return (
    <div
      className="tc"
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape")
          browse ? showBrowse(false) : pending ? stop() : toggle();
      }}
    >
      {!open ? (
        <button
          className="tcBubble"
          aria-label="Ask Screenpipe"
          title="Ask Screenpipe"
          onClick={toggle}
        >
          <MessageCircle />
        </button>
      ) : (
        <section role="dialog" aria-label="Ask Screenpipe">
          <header>
            <img src="mark.svg" alt="" />
            Screenpipe
            <button
              className="tcLibrary"
              title="Browse all 20 tasks"
              aria-label="Browse all 20 tasks"
              disabled={!!pending}
              aria-expanded={browse}
              onClick={() => showBrowse(!browse)}
            >
              {browse ? <ArrowLeft /> : <LayoutGrid />}
              {browse ? "Back" : "20 tasks"}
            </button>
            <button
              title="New chat"
              aria-label="New chat"
              onClick={() => {
                showSuggestions(false);
                showBrowse(false);
                advance(0);
                setPending(null);
                write("");
                setHistory([]);
                type("");
              }}
            >
              <Plus />
            </button>
            <button aria-label="Close chat" onClick={toggle}>
              <X />
            </button>
          </header>
          {browse && (
            <div className="tcLibraryBody tcStart">
              {groups.map((g, i) => (
                <div key={g}>
                  <strong>{g}</strong>
                  {list
                    .filter((t) => t.group === i)
                    .map((t) => (
                      <button
                        key={t.id}
                        data-task={t.id}
                        onClick={() => launch(t)}
                      >
                        {t.label}
                        <ArrowUpRight />
                      </button>
                    ))}
                </div>
              ))}
            </div>
          )}
          <div
            hidden={browse}
            className="tcLog"
            ref={log}
            role="log"
            aria-busy={!!pending}
            onScroll={(e) => {
              const el = e.currentTarget;
              follow.current =
                el.scrollHeight - el.scrollTop - el.clientHeight < 24;
            }}
          >
            {!history.length && !pending && (
              <div className="tcStart">
                <small className="tcHint">{context}</small>
                {ids.map((id) => (
                  <button
                    key={id}
                    data-task={id}
                    onClick={() => launch(list[id - 1])}
                  >
                    {list[id - 1].label}
                    <ArrowUpRight />
                  </button>
                ))}
                {!!items.length &&
                  [
                    range
                      ? starters.at(-1)
                      : meeting &&
                          minute >= meeting.start &&
                          minute < meeting.end
                        ? speakerPrompt
                        : starters.at(-1),
                  ].map((q) => (
                    <button key={q} onClick={() => send(q)}>
                      {q}
                      <ArrowUpRight />
                    </button>
                  ))}
              </div>
            )}
            {history.map(
              (
                {
                  q,
                  body,
                  m,
                  line,
                  time,
                  choice,
                  stopped,
                  tools,
                  action,
                  alt,
                  clip,
                },
                i,
              ) => (
                <article key={i}>
                  <div className="tcQ">{q}</div>
                  <ToolLog steps={tools} stopped={stopped} />
                  <div className="tcReply">
                    {body}
                    {stopped && (
                      <span className="tcStopped">Response stopped</span>
                    )}
                  </div>
                  {clip != null && (
                    <ClipPreview
                      Frame={Frame}
                      row={items.findLast((x) => x[7] <= clip) || items[0]}
                      time={clip}
                      win={win}
                    />
                  )}
                  {line && choice === "speaker" && (
                    <button
                      className="tcQuote"
                      title="Jump to this moment"
                      onClick={() => jumpTo(line.time)}
                    >
                      <span>
                        <AudioLines />
                        {m.title} <time>{stamp(line.time)}</time>
                        <ArrowUpRight />
                      </span>
                      “{line.text}”
                    </button>
                  )}
                  {time != null && (
                    <button className="tcSource" onClick={() => jumpTo(time)}>
                      <Clock3 />
                      {stamp(time)} · {m?.title || preview(time)[0]}
                      <ArrowUpRight />
                    </button>
                  )}
                  {!pending && i === history.length - 1 && (
                    <div className="tcChoices">
                      {action && (
                        <button
                          className="tcAction"
                          onClick={() => apply(latest)}
                        >
                          {action}
                        </button>
                      )}
                      {latest.task === 18 && (
                        <button onClick={() => launch(list[19])}>
                          Every Friday
                        </button>
                      )}
                      {alt && (
                        <button onClick={() => apply(latest, alt)}>
                          {alt.action}
                        </button>
                      )}
                      {choice === "speaker" && (
                        <>
                          <button
                            onClick={() =>
                              send(
                                "That was " +
                                  m.names.find((n) => n !== line.name) +
                                  ".",
                              )
                            }
                          >
                            That was{" "}
                            {m.names.find((n) => n !== line.name).split(" ")[0]}
                          </button>
                          <button
                            onClick={() => send("What came before that?")}
                          >
                            Show previous line
                          </button>
                        </>
                      )}
                      {choice === "scope" && (
                        <>
                          <button onClick={() => send("Just this line")}>
                            Just this line
                          </button>
                          <button onClick={() => send("The whole meeting")}>
                            Whole meeting
                          </button>
                        </>
                      )}
                      {choice === "undo" && (
                        <button
                          onClick={() =>
                            send(
                              "Undo",
                              "I restored the original speaker labels.",
                            )
                          }
                        >
                          Undo
                        </button>
                      )}
                      {choice === "delete" && (
                        <>
                          <button onClick={() => send("Cancel")}>Cancel</button>
                          <button
                            className="tcDanger"
                            onClick={() =>
                              send(
                                "Preview deletion",
                                "That interval would now be gone from the timeline. This preview leaves the recordings intact.",
                              )
                            }
                          >
                            Preview deletion
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </article>
              ),
            )}
            {pending && (
              <article>
                <div className="tcQ">{pending.q}</div>
                <ToolLog live steps={pending.tools} progress={progress} />
                {(!pending.tools || progress >= pending.tools.length) && (
                  <div className="tcReply tcStreaming">{partial}</div>
                )}
              </article>
            )}
          </div>
          {suggest && !pending && !browse && history.length > 0 && (
            <div className="tcStart tcInline">
              <small className="tcHint">{context}</small>
              {ids.map((id) => (
                <button
                  type="button"
                  key={id}
                  onClick={() => launch(list[id - 1])}
                >
                  {list[id - 1].label}
                  <ArrowUpRight />
                </button>
              ))}
            </div>
          )}
          <form
            style={browse ? { display: "none" } : undefined}
            onSubmit={(e) => {
              e.preventDefault();
              send(draft);
            }}
          >
            <textarea
              ref={input}
              rows={1}
              placeholder={
                history.length || pending
                  ? "Reply to Screenpipe…"
                  : "Ask Screenpipe…"
              }
              aria-label="Ask about your timeline"
              value={draft}
              onChange={(e) => type(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  send(draft);
                }
              }}
            />
            <footer>
              <Clock3 />
              Dec {day} · {range ? interval : stamp(minute)}
              {history.length > 0 && !pending && (
                <button
                  type="button"
                  className="tcSuggest"
                  aria-expanded={suggest}
                  onClick={() => showSuggestions(!suggest)}
                >
                  {suggest ? "Hide ideas" : "Ideas here"}
                </button>
              )}
              {pending ? (
                <button
                  key="stop"
                  type="button"
                  aria-label="Stop generating"
                  title="Stop generating"
                  onClick={stop}
                >
                  <Square
                    fill="currentColor"
                    style={{ width: 11, height: 11 }}
                  />
                </button>
              ) : (
                <button key="send" disabled={!draft.trim()} aria-label="Send">
                  <ArrowUp />
                </button>
              )}
            </footer>
          </form>
        </section>
      )}
    </div>
  );
}
