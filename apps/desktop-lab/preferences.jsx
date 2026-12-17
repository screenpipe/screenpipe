// screenpipe — AI that knows everything you’ve seen, said, or heard
// https://screenpipe.com
import React from "react";
import {
  Power,
  PanelsTopLeft,
  Keyboard,
  Dock,
  Plug,
  Monitor,
  Mic,
  Languages,
  ShieldCheck,
  HardDrive,
  SlidersHorizontal,
  CircleUser,
  ChevronRight,
  X,
  Lock,
  Clipboard,
  EyeOff,
  AudioLines,
  Volume2,
  Timer,
  Cpu,
  Sparkles,
  Gauge,
  Settings2,
  AppWindow,
} from "lucide-react";

export const sections = [
  "Screen recording",
  "Audio recording",
  "Languages",
  "Exclusions",
  "Storage & retention",
  "Advanced",
  "Account",
];
export const defaults = {
  startup: true,
  display: "All displays",
  source: "System default",
  system: true,
  language: "Automatic",
  private: true,
  keyboard: false,
  clipboard: false,
  excluded: [],
  retention: "30 days",
  quality: "Standard",
  power: "Balanced",
  interval: "30 seconds",
  transcription: "Automatic",
  preset: "Default",
};

export function Preferences({
  page,
  go,
  p,
  set,
  choices,
  change,
  win,
  showIcon,
  setShowIcon,
  invoke,
  clients,
  screen,
  setScreen,
  audio,
  mic,
  plan,
}) {
  const update = (key, value) => set((prev) => ({ ...prev, [key]: value }));
  const toggle = (key, title) => change(title, p[key], (v) => update(key, v));
  function item(Icon, title, value, target, control) {
    const label = (
      <>
        <Icon />
        <strong>{title}</strong>
        {value && <span>{value}</span>}
        {target && <ChevronRight />}
      </>
    );
    return (
      <div className="prefLine">
        {target ? (
          <button type="button" onClick={() => go(target)}>
            {label}
          </button>
        ) : (
          <div>{label}</div>
        )}
        {control}
      </div>
    );
  }
  function select(Icon, title, key, values) {
    return item(
      Icon,
      title,
      null,
      null,
      <select
        aria-label={title}
        value={p[key]}
        onChange={(e) => update(key, e.target.value)}
      >
        {values.map((v) => (
          <option key={v}>{v}</option>
        ))}
      </select>,
    );
  }
  const iconLabel = win ? "Show on taskbar" : "Show in Dock";
  const count = p.excluded.length + Number(p.private);
  switch (page) {
    case "Settings":
      return (
        <>
          <h2>Desktop</h2>
          {item(
            Power,
            win ? "Launch at startup" : "Launch at login",
            null,
            null,
            toggle("startup", win ? "Launch at startup" : "Launch at login"),
          )}
          {item(
            PanelsTopLeft,
            "Timeline mode",
            null,
            null,
            <div className="prefMode">{choices()}</div>,
          )}
          {item(Keyboard, "Keyboard shortcuts", invoke, "Shortcuts")}
          {item(
            Dock,
            iconLabel,
            null,
            null,
            change(iconLabel, showIcon, setShowIcon),
          )}
          <h2>Connections</h2>
          {item(
            Plug,
            "AI assistants",
            clients.join(", ") || "Connect",
            "Connections",
          )}
          <h2>Capture & privacy</h2>
          {item(
            Monitor,
            "Screen recording",
            screen ? p.display : "Off",
            "Screen recording",
            change("Screen recording", screen, setScreen),
          )}
          {item(
            Mic,
            "Audio recording",
            !audio
              ? "Off"
              : p.source !== "Off"
                ? p.source
                : p.system
                  ? "System audio only"
                  : "No sources",
            "Audio recording",
            change("Audio recording", audio, mic),
          )}
          {item(Languages, "Languages", p.language, "Languages")}
          {item(
            ShieldCheck,
            "Exclusions",
            count ? count + " rule" + (count === 1 ? "" : "s") : "None",
            "Exclusions",
          )}
          {item(
            HardDrive,
            "Storage & retention",
            "8.6 GB · " + p.retention,
            "Storage & retention",
          )}
          <div className="prefFoot">
            {item(SlidersHorizontal, "Advanced", null, "Advanced")}
            {item(
              CircleUser,
              "Account",
              plan ? "Business" : "Personal",
              "Account",
            )}
          </div>
        </>
      );
    case "Screen recording":
      return (
        <>
          {item(
            Monitor,
            "Screen recording",
            null,
            null,
            change("Screen recording", screen, setScreen),
          )}
          {select(PanelsTopLeft, "Record", "display", [
            "All displays",
            "Built-in display",
            "External display",
          ])}
          {item(ShieldCheck, "Exclusions", "Apps & websites", "Exclusions")}
          <p>
            Changes apply to new recordings. Your existing timeline stays
            available.
          </p>
        </>
      );
    case "Audio recording":
      return (
        <>
          {item(
            Mic,
            "Audio recording",
            null,
            null,
            change("Audio recording", audio, mic),
          )}
          {select(AudioLines, "Microphone", "source", [
            "System default",
            "Built-in microphone",
            "AirPods Pro",
            "Off",
          ])}
          {item(
            Volume2,
            "System audio",
            null,
            null,
            toggle("system", "System audio"),
          )}
          {!p.system && p.source === "Off" && (
            <p>
              No audio sources selected. Choose a microphone or turn on system
              audio.
            </p>
          )}
          {item(Languages, "Languages", p.language, "Languages")}
        </>
      );
    case "Languages":
      return (
        <>
          {select(Languages, "Spoken language", "language", [
            "Automatic",
            "English",
            "French",
            "Spanish",
            "German",
            "Italian",
            "Portuguese",
            "Japanese",
            "Mandarin",
            "Korean",
            "Hindi",
          ])}
          <p>
            Use Automatic if you switch languages. Choose a language to improve
            transcription when you usually speak just one.
          </p>
        </>
      );
    case "Exclusions":
      return (
        <>
          {item(
            EyeOff,
            "Exclude private windows",
            null,
            null,
            toggle("private", "Exclude private windows"),
          )}
          <h2>Apps & websites</h2>
          <p>
            Skip these windows in future screen recordings. Audio is controlled
            separately.
          </p>
          <form
            className="addRule"
            onSubmit={(e) => {
              e.preventDefault();
              const field = e.currentTarget.elements.rule;
              const value = field.value.trim();
              if (
                value &&
                !p.excluded.some((x) => x.toLowerCase() === value.toLowerCase())
              )
                update("excluded", [...p.excluded, value]);
              field.value = "";
            }}
          >
            <input
              name="rule"
              aria-label="App or website"
              required
              maxLength={70}
              placeholder="App name or domain"
            />
            <button className="outline">Add</button>
          </form>
          {p.excluded.map((name) => (
            <React.Fragment key={name}>
              {item(
                AppWindow,
                name,
                null,
                null,
                <button
                  aria-label={"Remove " + name}
                  onClick={() =>
                    update(
                      "excluded",
                      p.excluded.filter((x) => x !== name),
                    )
                  }
                >
                  <X />
                </button>,
              )}
            </React.Fragment>
          ))}
          <h2>Additional capture</h2>
          {item(
            Keyboard,
            "Keyboard input",
            null,
            null,
            toggle("keyboard", "Keyboard input"),
          )}
          {item(
            Clipboard,
            "Clipboard",
            null,
            null,
            toggle("clipboard", "Clipboard"),
          )}
        </>
      );
    case "Storage & retention":
      return (
        <>
          {item(HardDrive, "On this computer", "8.6 GB used")}
          <div className="usage">
            <div />
            <div />
          </div>
          <div className="usageKey">
            <span>Screen · 6.4 GB</span>
            <span>Audio · 1.8 GB</span>
            <span>Index · 0.4 GB</span>
          </div>
          {select(Timer, "Keep history", "retention", [
            "7 days",
            "14 days",
            "30 days",
            "90 days",
            "Forever",
          ])}
          <p>
            {p.retention === "Forever"
              ? "History stays on this computer until you delete it."
              : "Screenpipe automatically removes local history older than " +
                p.retention +
                " during daily cleanup."}
          </p>
        </>
      );
    case "Advanced":
      return (
        <>
          <h2>Quality & performance</h2>
          {select(Monitor, "Recording quality", "quality", ["Standard", "HD"])}
          {select(Timer, "Capture when idle", "interval", [
            "10 seconds",
            "30 seconds",
            "1 minute",
            "5 minutes",
          ])}
          {select(Gauge, "Power mode", "power", [
            "Balanced",
            "Battery saver",
            "Performance",
          ])}
          <h2>AI & transcription</h2>
          {select(Cpu, "Transcription engine", "transcription", [
            "Automatic",
            "Whisper",
            "Deepgram",
          ])}
          {select(Sparkles, "AI preset", "preset", [
            "Default",
            "Local model",
            "Custom",
          ])}
          {p.preset === "Custom" && (
            <label className="addRule">
              Model
              <input
                value={p.model || ""}
                placeholder="Model ID"
                onChange={(e) => update("model", e.target.value)}
              />
            </label>
          )}
          {item(Settings2, "Developer API", "Permissions", "API")}
        </>
      );
    case "Account":
      return (
        <>
          {item(CircleUser, "Current plan", plan ? "Business" : "Personal")}
          {item(
            Lock,
            plan ? "Manage devices" : "Compare Business",
            plan ? "Workspace" : "Shared team data",
            plan ? "Devices" : "Business",
          )}
        </>
      );
  }
}
