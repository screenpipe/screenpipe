// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Clock3,
  Mail,
  Mic,
  BookOpen,
  X,
  FastForward,
  ChevronDown,
  ShieldCheck,
} from "lucide-react";
import { AssistantIcon, question, assistants } from "./assistant-demo";

const waiting = ["Gathering context", "Working"];
const background = [
  "Working",
  "Ready notification",
  "Dismissed",
  "Notifications off",
];
const ready = [
  "Ready",
  "Ready notification",
  "Dismissed",
  "Notifications off",
  "First answer",
  "Setup complete",
  "Assistant unavailable",
  "Reply failed",
];
const issues = {
  "One source only": [
    "One more source needed",
    "Screenpipe found the handoff. Check your inbox for the access details.",
    "Check for new email",
    "Ready",
  ],
  "No activity": [
    "Waiting for new activity",
    "Keep working in your usual apps. Screenpipe will let you know when your first question is ready.",
    "Continue",
    "Gathering context",
  ],
  "Capture paused": [
    "Capture is paused",
    "Resume to collect the two sources for your first question.",
    "Resume capture",
    "Gathering context",
  ],
  "Connection denied": [
    "Access wasn’t granted",
    "No question was sent. You can review the scope or choose another assistant.",
    "Review connections",
    "Connect AI",
  ],
  "Access revoked": [
    "Reconnect your assistant",
    "Access ended before the question was sent. Choose which app can read your activity.",
    "Review connections",
    "Connect AI",
  ],
  "Assistant unavailable": [
    "The app didn’t open",
    "Your question hasn’t been sent. Your two sources are ready.",
    "Try opening again",
    "First answer",
  ],
  "Reply failed": [
    "No reply received",
    "Your assistant didn’t finish the request. Your sources are still available.",
    "Retry question",
    "First answer",
  ],
};
export const flowPages = [
  ...waiting,
  "Ready",
  ...background.slice(1),
  "Setup complete",
  ...Object.keys(issues),
];
const query = new URLSearchParams(location.search);
export const approvedPage = (p) =>
  ready.includes(p) ||
  waiting.includes(p) ||
  p === "Capture paused" ||
  p === "No activity" ||
  p === "One source only";
export function useSetupFlow({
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
  shortcut,
}) {
  const [chosen, pick] = useState([assistant]);
  const [elapsed, tick] = useState(ready.includes(initial) ? 180 : 0);
  const [speed, pace] = useState(20);
  const [quiet, mute] = useState(initial === "Notifications off");
  const [automatic, auto] = useState(query.get("return") === "auto");
  const [answered, reply] = useState(false);
  const [note, write] = useState(
    "Studio B   /   Wednesday\n\n10:30   Crew arrives\n12:00   Lights ready\n14:00   Client review\n\nConfirm access with reception.",
  );
  const [pending, resume] = useState(
    flowPages.includes(initial) || initial === "First answer" ? initial : null,
  );
  const [scope, setScope] = useState(() =>
    approvedPage(initial)
      ? {
          [assistant]: audio ? "Meeting transcript + email" : "Two screens",
        }
      : {},
  );
  const withTranscript =
    audio && scope[assistant] === "Meeting transcript + email";
  function disconnect(name) {
    link((old) => old.filter((x) => x !== name));
    setScope((old) => {
      const next = { ...old };
      delete next[name];
      return next;
    });
    if (name === assistant && pending) {
      resume("Access revoked");
      reply(false);
    }
  }

  const work = background.includes(page);
  const route = (p) => {
    resume(p);
    go(p);
  };
  const authorize = (names) => {
    link((old) => [...new Set([...old, ...names])]);
    setScope((old) => ({
      ...old,
      ...Object.fromEntries(
        names.map((n) => [
          n,
          audio ? "Meeting transcript + email" : "Two screens",
        ]),
      ),
    }));
  };
  function preset(p) {
    if (!flowPages.includes(p) && p !== "First answer") {
      resume(null);
      reply(false);
    }
    if (p === "Welcome") {
      resume(null);
      pick([assistant]);
      tick(0);
      setScope({});
      mute(false);
      reply(false);
    }
    if (p === "Connect AI") {
      pick([assistant]);
      resume(null);
    }
    if (!flowPages.includes(p) && p !== "First answer") return;
    allow(true);
    pause(p === "Capture paused");
    setFull(false);
    reply(false);
    mute(p === "Notifications off");
    tick(ready.includes(p) ? 180 : 0);
    if (approvedPage(p)) authorize([assistant]);
    else link((old) => old.filter((x) => x !== assistant));
    resume(p);
  }

  const underway = waiting.includes(pending);
  // Sample indexing events occur at 1:15 and 3:00. Idle and partial fixtures never auto-complete.
  const count =
    pending === "One source only"
      ? 1
      : Number(elapsed >= 75) + Number(elapsed >= 180);
  const done = count === 2;
  const canRead = clients.includes(assistant);
  const blocked = !screen || full || paused;
  useEffect(() => {
    if (!underway || blocked || done || !speed || !canRead) return;
    const id = setInterval(() => tick((t) => Math.min(180, t + speed)), 1000);
    return () => clearInterval(id);
  }, [underway, blocked, done, speed, canRead]);
  useEffect(() => {
    if (!underway || !done || blocked || !canRead || menu) return;
    const target =
      page === "Gathering context"
        ? "Ready"
        : quiet
          ? "Notifications off"
          : "Ready notification";
    resume(target);
    if (waiting.includes(page)) go(target);
  }, [underway, done, blocked, canRead, quiet, page, menu]);
  useEffect(() => {
    if (
      !pending ||
      page === "Setup complete" ||
      page === "First answer" ||
      !approvedPage(pending) ||
      canRead
    )
      return;
    resume("Access revoked");
    if (work || page === "Ready" || waiting.includes(page))
      go("Access revoked");
  }, [pending, canRead, page]);
  const finish = () => {
    reply(false);
    route("Setup complete");
  };
  const launch = () => {
    if (!canRead) return route("Access revoked");
    if (!done) return route("Gathering context");
    reply(false);
    route("First answer");
  };
  const back = () => {
    if (pending === "Access revoked") return route("Access revoked");
    if (answered || pending === "Setup complete") return finish();
    if (pending === "First answer") return route("Ready");
    if (
      pending === "Dismissed" ||
      pending === "Notifications off" ||
      pending === "Ready notification"
    )
      return route("Ready");
    if (pending === "Working") return route("Gathering context");
    if (pending) route(pending);
  };
  function approve() {
    authorize(chosen);
    tick(0);
    reply(false);
    route(blocked ? "Capture paused" : "Gathering context");
  }
  function fix() {
    const next = issues[page][3];
    if (next === "Connect AI") {
      pick([assistant]);
      resume(null);
      go(next);
      return;
    }
    if (next === "First answer") return launch();
    if (page === "One source only") tick(180);
    if (page === "No activity") tick(70);
    allow(true);
    pause(false);
    setFull(false);
    route(next);
  }
  const toggle = (name) => {
    const next = chosen.includes(name)
      ? chosen.filter((n) => n !== name)
      : [...chosen, name];
    pick(next);
    if (!chosen.includes(name)) setAssistant(name);
    else if (next.length && !next.includes(assistant)) setAssistant(next[0]);
  };
  const option = (name) => (
    <button
      key={name}
      aria-pressed={chosen.includes(name)}
      onClick={() => toggle(name)}
    >
      <AssistantIcon name={name} />
      {name}
      {chosen.includes(name) && <Check />}
    </button>
  );
  const selectAssistant = (
    <>
      <h1>Connect your AI.</h1>
      <p>
        Choose which apps can read{" "}
        {audio
          ? "one meeting transcript and one email"
          : "one note and one email"}
        . You can disconnect them in Settings.
      </p>
      <div className="aiChoices">{assistants.map(option)}</div>
      <details className="otherAI">
        <summary>
          Other assistants <ChevronDown />
        </summary>
        <div className="aiChoices">{["Codex", "OpenCode"].map(option)}</div>
      </details>
      {chosen.length > 1 && (
        <label className="firstAI">
          Try first{" "}
          <select
            value={assistant}
            onChange={(e) => setAssistant(e.target.value)}
          >
            {chosen.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      )}
      <button className="primary" disabled={!chosen.length} onClick={approve}>
        {chosen.length > 1
          ? "Allow " + chosen.length + " assistants"
          : chosen.length
            ? "Allow " + assistant
            : "Choose an assistant"}
        <ArrowRight />
      </button>
    </>
  );
  const sourceList = (
    <div className="gatherList">
      {[
        [
          withTranscript ? Mic : BookOpen,
          withTranscript ? "Meeting transcript" : "Handoff note",
          "Studio handoff",
        ],
        [Mail, "Email", "Studio B access"],
      ].map(([Icon, label, title], i) => (
        <div key={label} className={count > i ? "found" : ""}>
          <Icon />
          <span>{count > i ? title : label}</span>
          {count > i ? <Check /> : <Clock3 />}
        </div>
      ))}
    </div>
  );
  function setup() {
    if (page === "Connect AI") return selectAssistant;
    if (page === "Setup complete")
      return (
        <>
          <small className="successLabel">
            <ShieldCheck /> {assistant} connected
          </small>
          <h1>You’re all set.</h1>
          <p>
            In {assistant}, start with “Use Screenpipe” and ask about your work.
            Open a source to see the moment it happened.
          </p>
          <div className="demoPrompt">
            Use Screenpipe to find what I promised in my last{" "}
            {withTranscript ? "meeting" : "handoff note"}.
          </div>
          <p>
            Press <kbd>{shortcut}</kbd> to open your timeline in Screenpipe.
          </p>
          <button
            className="primary"
            onClick={() => {
              resume(null);
              go(paused ? "Paused" : "Timeline");
            }}
          >
            Open my timeline <ArrowRight />
          </button>
        </>
      );
    if (issues[page]) {
      const [title, text, action] = issues[page];
      return (
        <>
          <small>{assistant}</small>
          <h1>{title}</h1>
          <p>{text}</p>
          {page === "One source only" && sourceList}
          <button className="primary" onClick={fix}>
            {action}
            <ArrowRight />
          </button>
        </>
      );
    }
    if (page === "Ready")
      return (
        <>
          <small className="successLabel">
            <Check /> Two sources ready
          </small>
          <h1>Try {assistant}.</h1>
          <p>
            Screenpipe can now answer a question about your work. Open{" "}
            {assistant} to send this question.
          </p>
          <div className="demoPrompt">{question(withTranscript)}</div>
          {sourceList}
          <button className="primary" onClick={launch}>
            Try with {assistant} <ArrowUpRight />
          </button>
        </>
      );
    if (page === "Gathering context")
      return (
        <>
          <small className="successLabel">
            <AssistantIcon name={assistant} /> {assistant} connected
          </small>
          <h1>{blocked ? "Capture is paused." : "Keep working."}</h1>
          <p>
            {blocked
              ? "Resume capture to continue setup."
              : quiet
                ? "We’ll gather a few minutes of context. Check the tray when you’re ready."
                : "Screenpipe will let you know when there’s enough context to try your first question."}
          </p>
          <progress className="gatherMeter" max="180" value={elapsed} />
          {sourceList}
          <button
            className="primary"
            onClick={() => {
              if (blocked) {
                if (!screen) {
                  go("Blocked");
                  return;
                }
                if (full) {
                  go("Storage full");
                  return;
                }
                allow(true);
                pause(false);
                setFull(false);
              } else route("Working");
            }}
          >
            {blocked ? "Resume capture" : "Return to work"}
            <ArrowRight />
          </button>
          <small className="demoInfo">{count} of 2 sources ready</small>
        </>
      );
  }
  const workView = (
    <div className="demoDesktop">
      <section className="workWindow">
        <div>
          <BookOpen /> Notes
        </div>
        <textarea
          aria-label="Work notes"
          value={note}
          onChange={(e) => write(e.target.value)}
        />
      </section>
    </div>
  );
  const notify =
    page === "Ready notification" ||
    (!onboardingPage(page) && pending === "Ready notification");
  const notification =
    notify && !menu && canRead ? (
      <div role="status" className="setupToast">
        <button onClick={launch}>
          <img src="mark.svg" alt="Screenpipe" />
          <span>
            <b>Ready to try with {assistant}</b>
            <span>Open {assistant} and send your first question.</span>
          </span>
        </button>
        <button
          aria-label="Dismiss notification"
          onClick={() => {
            resume("Dismissed");
            if (work) go("Dismissed");
          }}
        >
          <X />
        </button>
      </div>
    ) : null;
  const lab = (
    <>
      <label>
        Setup clock
        <select
          aria-label="Setup clock"
          value={speed}
          onChange={(e) => pace(+e.target.value)}
        >
          <option value={20}>20× · 9 sec</option>
          <option value={1}>1× · 3 min</option>
          <option value={0}>Paused</option>
        </select>
      </label>
      {underway && (
        <button
          disabled={blocked || !canRead}
          onClick={() => {
            tick(180);
            go(page);
          }}
        >
          <FastForward />
          Skip to ready
        </button>
      )}
      <button aria-pressed={!quiet} onClick={() => mute(!quiet)}>
        <Mail />
        Notifications {quiet ? "off" : "on"}
      </button>
      <button aria-pressed={automatic} onClick={() => auto(!automatic)}>
        <Clock3 />
        Auto-return {automatic ? "on" : "off"}
      </button>
    </>
  );
  return {
    preset,
    disconnect,
    withTranscript,
    work,
    workView,
    setup,
    lab,
    scope,
    pending,
    back,
    answered,
    automatic,
    reply,
    finish,
    notification,

    done,
    canRead,

    resume,
  };
}
function onboardingPage(p) {
  return (
    flowPages.includes(p) ||
    [
      "Welcome",
      "Permissions",
      "First answer",
      "Connect AI",
      "Blocked",
      "First capture",
    ].includes(p)
  );
}
