// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
  CalendarDays,
  ArrowUpRight,
  History,
  ChevronDown,
  Check,
} from "lucide-react";
import { dates, stamp } from "./meetings";

export const sampleQuestion = "Why was the Northstar invoice on hold?";
const suggestions = [
  sampleQuestion,
  "What did I promise Noah?",
  "Which photo did we pick for the homepage?",
];
const words = (s) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
const ignore = new Set(
  words(
    "a an and are as at be by can did do does for from get had has have how i in is it last me my of on or our please show that the this to today was we were what when where which who why with would you your find search tell",
  ),
);
const concepts = [
  "invoice payment supplier northstar freight shipping charge charges bill 4821 hold paid",
  "photo photos image campaign homepage greenhouse portrait crop picture mobile",
  "reception access load setup studio handoff crew tomorrow noah",
  "budget estimate estimates cost spend equipment",
  "meeting meetings sync calls call transcript meet zoom teams",
].map(words);
function terms(q, ai) {
  const exact = q.toLowerCase().trim();
  if (!ai) return exact ? [exact] : [];
  const keys = words(q)
    .filter((k) => !ignore.has(k))
    .slice(0, 20);
  return keys.length ? keys : [exact];
}
function selectHits(records, q, ai) {
  const keys = terms(q, ai);
  const aliases = ai
    ? concepts.filter((c) => c.some((k) => keys.includes(k))).flat()
    : [];
  const task = ai && /promise|follow.up|action items|to.do|commitment/i.test(q);
  const hits = [];
  for (const r of records) {
    const { row, fields, notes, body } = r,
      c = row[6];
    const text = body.toLowerCase();
    let score = 0;
    if (ai) {
      const vocabulary = new Set(words(body));
      score =
        keys.reduce((s, k) => s + (vocabulary.has(k) ? 6 : 0), 0) +
        new Set(aliases.filter((k) => vocabulary.has(k))).size;
      if (task && c) score += 3;
      if (c) score *= 1.25;
      if (!score) continue;
    } else if (q.trim().startsWith("@") || q.trim().startsWith("#")) {
      const values =
        q.trim()[0] === "#" ? fields.Tag : [...fields.App, ...fields.Speaker];
      if (
        !values.some((v) =>
          v.toLowerCase().includes(q.trim().toLowerCase().slice(1)),
        )
      )
        continue;
    } else if (keys.length && !text.includes(keys[0])) continue;
    if (!ai && q) {
      const title = row[2].toLowerCase();
      score = title.startsWith(keys[0]) ? 2 : title.includes(keys[0]) ? 1 : 0;
    }
    const turn =
      task && c
        ? c.turns.findLast((t) => t.name === "Mia Chen")
        : ai && c
          ? c.turns[4]
          : c?.turns.find((t) =>
              keys.some((k) => t.text.toLowerCase().includes(k)),
            );
    const time = turn?.time ?? row[7];
    const noteHit = notes && keys.some((k) => notes.toLowerCase().includes(k));
    hits.push({
      ...r,
      time,
      score,
      snippet: noteHit ? notes : turn ? turn.name + " · " + turn.text : row[5],
    });
  }
  return hits.sort(
    (a, b) => b.score - a.score || a.day - b.day || b.time - a.time,
  );
}
// The Lab uses the selected sample records only. No model or external search requests.
function summary(hits, q) {
  const pick = (predicate) => hits.find(predicate);
  const meeting = pick((r) => r.row[6]);
  const proof = pick((r) => r.row[6]?.id === "0-270");
  const invoice = pick((r) => r.row[8] === 4);
  const order = pick((r) => r.row[8] === 2);
  if (/freight|shipping|payment|northstar|invoice|4821|charge/i.test(q)) {
    if (proof && invoice && order)
      return [
        "Northstar billed $1,250 against a $1,200 order. The extra $50 for freight wasn’t approved. Jamie agreed to send a corrected invoice before payment.",
        [order, invoice, proof],
      ];
    if (proof) return [proof.row[6].summary, [proof]];
    if (order && invoice)
      return [
        "The invoice adds $50 in freight to the approved $1,200 order.",
        [order, invoice],
      ];
  }
  if (/promise|follow.up|commitment|to.do|action items/i.test(q) && meeting)
    return [meeting.snippet, [meeting]];
  const lead = hits[0];
  return [lead.row[6]?.summary || lead.snippet, [lead]];
}
function Highlight({ text, keys }) {
  const phrase = keys
    .filter(Boolean)
    .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
  if (!phrase) return text;
  return text
    .split(new RegExp("(" + phrase + ")", "ig"))
    .map((s, i) => (i % 2 ? <mark key={i}>{s}</mark> : s));
}
const Thumbnail = React.memo(function Thumbnail({ Frame, row, time, win }) {
  return (
    <div aria-hidden="true" className="thumb">
      <div className="miniFrame">
        <Frame row={row} minute={time} win={win} />
      </div>
    </div>
  );
});
export function SearchPane({
  helpSearch,
  catalog,
  initialDay,
  query,
  type,
  win,
  icons,
  filters,
  Frame,
  open,
  close,
  aiStart,
  recent,
  remember,
}) {
  const [day, changeDay] = useState(initialDay),
    [scope, setScope] = useState(filters),
    [expanded, expand] = useState(false);
  const [ai, ask] = useState(aiStart),
    [loading, load] = useState(aiStart),
    [cursor, move] = useState(0),
    [limit, more] = useState(12);
  const input = useRef(),
    grid = useRef(),
    scroll = useRef();
  const q = query.trim();
  const active = Object.entries(scope);
  const available = catalog.filter((r) => day === -1 || r.day === day);
  const records = available.filter((r) =>
    active.every(([k, v]) => r.fields[k].includes(v)),
  );
  const ranked = selectHits(records, q, ai),
    keys = terms(q, ai);
  const answer = ai && ranked.length ? summary(ranked, q) : null;
  const hits = answer
    ? [...answer[1], ...ranked.filter((r) => !answer[1].includes(r))]
    : ranked;
  const selected = hits[cursor] || hits[0];
  const shortcut = win ? "Ctrl ↵" : "⌘ ↵";
  function restart() {
    move(0);
    more(12);
    if (scroll.current) scroll.current.scrollTop = 0;
  }
  function edit(v) {
    ask(false);
    load(false);
    type(v);
    restart();
    input.current?.focus();
  }
  function run(v = query) {
    if (!v.trim()) v = examples[0] || records[0]?.row[2] || sampleQuestion;
    type(v);
    remember(v);
    expand(false);
    restart();
    ask(true);
    load(true);
    input.current?.focus();
  }
  useEffect(() => {
    if (!loading) return;
    const t = setTimeout(() => load(false), 480);
    return () => clearTimeout(t);
  }, [loading, query]);
  function choose(r) {
    if (!r || loading) return;
    if (q) remember(q);
    open(
      r,
      scope,
      hits.filter((x) => x.day === r.day),
    );
  }
  function filter(k, v) {
    const next = { ...scope };
    if (v) next[k] = v;
    else delete next[k];
    setScope(next);
    restart();
  }
  useLayoutEffect(() => {
    const node = grid.current;
    if (!node) return;
    const size = () => {
      const el = node.querySelector(".thumb");
      if (el) node.style.setProperty("--miniScale", el.clientWidth / 1200);
    };
    const observer = new ResizeObserver(size);
    observer.observe(node);
    size();
    return () => observer.disconnect();
  }, [loading, !!hits.length]);
  useLayoutEffect(() => {
    if (!grid.current || !q || !window.Highlight || !CSS.highlights) return;
    const ranges = [];
    for (const frame of grid.current.querySelectorAll(
      ".snapshot .native:last-child",
    )) {
      const walker = document.createTreeWalker(frame, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode,
          text = node.data.toLowerCase();
        for (const term of keys) {
          const index = text.indexOf(term);
          if (index < 0 || index + term.length > node.length) continue;
          const range = new Range();
          range.setStart(node, index);
          range.setEnd(node, index + term.length);
          ranges.push(range);
        }
      }
    }
    CSS.highlights.set("searchMatch", new window.Highlight(...ranges));
    return () => CSS.highlights.delete("searchMatch");
  }, [loading, q, limit, scope, day, ai, win]);
  function key(e) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape" && (expanded || ai)) {
      e.stopPropagation();
      e.preventDefault();
      if (expanded) expand(false);
      else edit(query);
      input.current.focus();
      return;
    }
    if (e.target !== input.current) return;
    if (e.key === "Enter") {
      e.preventDefault();
      if (e.metaKey || e.ctrlKey) run();
      else if (selected) choose(selected);
      else if (!ai && q) run();
      return;
    }
    if (!hits.length || !grid.current) return;
    const cols = getComputedStyle(grid.current).gridTemplateColumns.split(
      " ",
    ).length;
    const n = { ArrowUp: -cols, ArrowDown: cols, ArrowRight: 1, ArrowLeft: -1 }[
      e.key
    ];
    if (
      !n ||
      ((e.key === "ArrowLeft" || e.key === "ArrowRight") &&
        input.current.selectionStart !== (n > 0 ? query.length : 0))
    )
      return;
    e.preventDefault();
    const i = Math.max(0, Math.min(hits.length - 1, cursor + n));
    move(i);
    if (i >= limit) more(limit + 12);
    requestAnimationFrame(() =>
      grid.current?.children[i]?.scrollIntoView({ block: "nearest" }),
    );
  }
  const examples =
    day === 0 || day === -1
      ? suggestions
      : available
          .filter((r) => r.row[6])
          .map((r) => "What happened in " + r.row[2] + "?")
          .slice(0, 2);
  const options = (k) => [...new Set(available.flatMap((r) => r.fields[k]))];
  const tokens = /^[@#]/.test(q)
    ? (q[0] === "#"
        ? options("Tag")
        : [...options("App"), ...options("Speaker")]
      )
        .filter((v) => v.toLowerCase().includes(q.slice(1).toLowerCase()))
        .map((v) => q[0] + v)
        .slice(0, 6)
    : [];
  return (
    <div className="finder" onKeyDown={key}>
      <div className="findHead">
        <Search />
        <input
          autoFocus
          ref={input}
          aria-label="Search captures"
          autoComplete="off"
          placeholder="Search screens, speech or notes"
          value={query}
          onChange={(e) => edit(e.target.value)}
        />
        {query && (
          <button aria-label="Clear search" onClick={() => edit("")}>
            <X />
          </button>
        )}
        <button
          className="aiSearch"
          title={"Find with AI (" + shortcut + ")"}
          aria-label="Find with AI"
          aria-pressed={ai}
          onClick={() => run()}
        >
          <Sparkles />
          <span>Find with AI</span>
          <kbd>{shortcut}</kbd>
        </button>
        <button aria-label="Close overlay" onClick={close}>
          <X />
        </button>
      </div>
      <div className="findScope">
        <label>
          <CalendarDays />
          {day < 0 ? `All ${dates.length} days` : dates[day].label}
          <ChevronDown />
          <select
            aria-label="Search date"
            value={day}
            onChange={(e) => {
              changeDay(+e.target.value);
              restart();
            }}
          >
            <option value="-1">All {dates.length} days</option>
            {dates.map((d, i) => (
              <option value={i} key={i}>
                {d.label}
              </option>
            ))}
          </select>
        </label>
        <button aria-expanded={expanded} onClick={() => expand(!expanded)}>
          <SlidersHorizontal />
          Filters {active.length || ""}
        </button>
        {active.map(([k, v]) => (
          <button
            key={k}
            className="chosenFilter"
            onClick={() => filter(k, "")}
          >
            {v}
            <X />
          </button>
        ))}
      </div>
      <div className="findScroll" ref={scroll}>
        {expanded && (
          <div className="findFilters">
            <div className="facetgrid">
              {Object.entries(icons).map(([k, Icon]) => (
                <label key={k}>
                  <span>
                    <Icon />
                    {k}
                  </span>
                  <select
                    aria-label={"Filter " + k}
                    value={scope[k] || ""}
                    onChange={(e) => filter(k, e.target.value)}
                  >
                    <option value="">All</option>
                    {[
                      ...new Set([
                        ...(scope[k] ? [scope[k]] : []),
                        ...options(k),
                      ]),
                    ].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <div className="split">
              <button
                onClick={() => {
                  setScope({});
                  restart();
                }}
              >
                Clear filters
              </button>
              <button
                onClick={() => {
                  expand(false);
                  input.current.focus();
                }}
              >
                <Check />
                Show {hits.length} {hits.length === 1 ? "moment" : "moments"}
              </button>
            </div>
          </div>
        )}
        {!expanded && !q && (
          <div className="findIdeas">
            {recent.slice(0, 2).map((v) => (
              <button
                key={v}
                onClick={() => (v.endsWith("?") ? run(v) : edit(v))}
              >
                <History />
                {v}
              </button>
            ))}
            {examples
              .filter((v) => !recent.includes(v))
              .slice(0, recent.length ? 1 : 2)
              .map((v) => (
                <button key={v} onClick={() => run(v)}>
                  <Sparkles />
                  {v}
                </button>
              ))}
          </div>
        )}
        {!!tokens.length && (
          <div className="findIdeas">
            {tokens.map((v) => (
              <button key={v} onClick={() => edit(v)}>
                {v}
              </button>
            ))}
          </div>
        )}
        {loading ? (
          <div className="autoSummary" role="status">
            <Sparkles />
            Finding related moments…
          </div>
        ) : (
          <>
            {answer && (
              <div className="autoSummary">
                <div>
                  <Sparkles />
                  Screenpipe Auto
                  <button onClick={() => edit(query)}>Keyword search</button>
                </div>
                <p>{answer[0]}</p>
                <div>
                  {answer[1].map((r) => (
                    <button key={r.id} onClick={() => choose(r)}>
                      {r.row[2]} · {stamp(r.time)}
                      <ArrowUpRight />
                    </button>
                  ))}
                </div>
              </div>
            )}
            {hits.length ? (
              <>
                <div className="findCount" role="status">
                  {q || active.length
                    ? hits.length + (hits.length === 1 ? " moment" : " moments")
                    : "Recent moments"}
                  <small>{q ? "Relevance" : "Newest first"}</small>
                </div>
                <div ref={grid} className="findGrid">
                  {hits.slice(0, limit).map((r, i) => {
                    const Glyph = r.row[3];
                    return (
                      <div
                        key={r.id}
                        className={
                          "findItem " + (selected === r ? "current" : "")
                        }
                        onMouseMove={() => {
                          if (i !== cursor) move(i);
                        }}
                      >
                        <button
                          onClick={() => choose(r)}
                          title={r.row[2] + " · " + stamp(r.time)}
                          aria-label={
                            "Open " + r.row[2] + " at " + stamp(r.time)
                          }
                        >
                          <Thumbnail
                            Frame={Frame}
                            row={r.row}
                            time={r.time}
                            win={win}
                          />
                          <span className="findCaption">
                            <Glyph style={{ color: r.row[4] }} />
                            <strong>
                              <Highlight text={r.row[2]} keys={keys} />
                            </strong>
                            <time>
                              {day === -1 ? dates[r.day].num + " Dec · " : ""}
                              {stamp(r.time)}
                            </time>
                          </span>
                        </button>
                        {q && (
                          <div className="findSnippet" title={r.snippet}>
                            <Highlight text={r.snippet} keys={keys} />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                {hits.length > limit && (
                  <button className="moreHits" onClick={() => more(limit + 12)}>
                    Show more moments
                  </button>
                )}
              </>
            ) : (
              <div className="nothingFound">
                <Search />
                <h2>
                  {available.length
                    ? "No matching moments"
                    : "No captures this day"}
                </h2>
                <p>
                  {ai
                    ? "Try a different question or broaden your filters."
                    : "Search another day or try different words."}
                </p>
                {day !== -1 && (
                  <button
                    onClick={() => {
                      changeDay(-1);
                      restart();
                    }}
                  >
                    Search all {dates.length} days
                  </button>
                )}
                {active.length > 0 && (
                  <button
                    onClick={() => {
                      setScope({});
                      restart();
                    }}
                  >
                    Clear filters
                  </button>
                )}
                {q && !ai && (
                  <button onClick={() => run()}>
                    <Sparkles />
                    Try related moments
                  </button>
                )}
                {q && helpSearch && (
                  <button onClick={() => helpSearch(q)}>
                    Ask Screenpipe why
                  </button>
                )}
                {q && <button onClick={() => edit("")}>Clear search</button>}
              </div>
            )}
          </>
        )}
      </div>
      <div className="findFoot">
        <span>@ apps &amp; people　 # tags</span>
        <span>
          ↑ ↓ Navigate　 ↵ Open　 Esc {ai || expanded ? "Back" : "Close"}
        </span>
      </div>
    </div>
  );
}
