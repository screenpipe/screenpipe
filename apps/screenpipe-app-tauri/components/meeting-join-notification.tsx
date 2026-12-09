// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Calendar, Check, ChevronDown, Video, X } from "lucide-react";
import { useGT } from "gt-react";
import type { NotificationAction } from "@/lib/notifications/actions";
import {
  meetingJoinChoices,
  meetingOpenNoteChoices,
  meetingProvider,
  normalizeMeetingJoinMode,
  type MeetingJoinChoice,
  type MeetingJoinMode,
} from "@/lib/notifications/meeting-join";

const MEETING_JOIN_CARD_WIDTH = 460;
const MEETING_JOIN_CARD_HEIGHT = 124;
const OVERLAP_ROW_HEIGHT = 56;
const STACK_MOTION_MS = 220;
const STACK_PEEK = 5;
const RECORDING_OPTIONS_WIDTH = 276;

interface Props {
  title: string;
  body: string;
  actions: NotificationAction[];
  scale?: number;
  meetingJoinMode?: MeetingJoinMode;
  meetingJoinLastChoice?: MeetingJoinChoice;
  onOptionsChange?: (open: boolean) => void;
  onStackResize?: (width: number, height: number) => void;
  onAction: (action: NotificationAction) => Promise<void>;
  onDismiss: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

/** Shared meeting card for join reminders and detected-meeting open-note alerts. */
export function MeetingJoinNotification(props: Props) {
  const ui = useGT();
  const scale = props.scale ?? 1;
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const optionsId = useId();
  const stackId = useId();
  const [stackExpanded, setStackExpanded] = useState(false);
  const stackButton = useRef<HTMLButtonElement>(null);
  const collapseTimer = useRef<ReturnType<typeof setTimeout> | undefined>();
  useEffect(() => () => clearTimeout(collapseTimer.current), []);
  const optionsButton = useRef<HTMLButtonElement>(null);
  const firstOption = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (optionsOpen) firstOption.current?.focus(); }, [optionsOpen]);
  const setOptions = (open: boolean) => {
    setOptionsOpen(open);
    props.onOptionsChange?.(open);
  };
  const joinChoices = meetingJoinChoices(props.actions);
  const openNoteChoices = joinChoices ? null : meetingOpenNoteChoices(props.actions);
  const rows = joinChoices?.join.overlappingMeetings;
  const overlaps = Array.isArray(rows)
    ? rows.filter(row => row && typeof row.title === "string" && typeof row.detail === "string").slice(0, 2)
    : [];
  if (!joinChoices && !openNoteChoices) return null;
  const compactHeight = MEETING_JOIN_CARD_HEIGHT + overlaps.length * STACK_PEEK;
  const expandedHeight = MEETING_JOIN_CARD_HEIGHT + overlaps.length * OVERLAP_ROW_HEIGHT;
  function toggleStack(expanded: boolean) {
    clearTimeout(collapseTimer.current);
    setStackExpanded(expanded);
    const resize = (height: number) => props.onStackResize?.(MEETING_JOIN_CARD_WIDTH * scale, height * scale);
    if (expanded || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      resize(expanded ? expandedHeight : compactHeight);
    } else {
      collapseTimer.current = setTimeout(() => resize(compactHeight), STACK_MOTION_MS);
    }
  }
  const mode = normalizeMeetingJoinMode(props.meetingJoinMode);
  const prefersHD = mode === "always-hd" || (mode === "remember" && props.meetingJoinLastChoice === "hd");
  const hdSelected = Boolean(joinChoices?.hd && prefersHD);
  const canChoose = Boolean(joinChoices?.hd && mode !== "ask");
  const standardLabel = joinChoices?.join.label || ui("join and take notes");
  const hdLabel = ui("Join with HD");
  const hdHelp = ui("Smoother replay · more storage");
  const provider = joinChoices && meetingProvider(joinChoices.join.url!);
  const providerIcon = provider
    ? <img src={`/images/meeting-providers/${provider}.png`} width={18} height={18} alt="" />
    : <Video size={18} fill="currentColor" aria-hidden="true" />;
  const actionChoices = joinChoices
    ? [
        { action: joinChoices.join, label: standardLabel, provider },
        ...(joinChoices.hd ? [{ action: joinChoices.hd, label: hdLabel, provider: null }] : []),
      ]
    : [
        { action: openNoteChoices!.openNote, label: openNoteChoices!.openNote.label || ui("open note"), provider: null },
        ...(openNoteChoices!.hd ? [{ action: openNoteChoices!.hd, label: openNoteChoices!.hd.label || ui("open note + HD"), provider: null }] : []),
      ];
  const join = async (action: NotificationAction) => {
    if (busy.current) return;
    busy.current = true;
    if (optionsOpen) setOptions(false);
    setPending(true);
    try { await props.onAction(action); }
    finally { busy.current = false; setPending(false); }
  };
  const buttonStyle = {
    height: 36, padding: "0 12px", border: 0, background: "transparent",
    color: "#000", font: "inherit", fontSize: 13, fontWeight: 500,
    cursor: pending ? "wait" : "pointer", display: "flex", alignItems: "center", gap: 7,
    whiteSpace: "nowrap" as const,
  };
  const actionButtonStyle = (index: number) => ({
    ...buttonStyle,
    minWidth: 0,
    flex: index === 0 && actionChoices.length > 1 ? "1 1 0" : "0 1 auto",
  });
  return (
    <div style={{ position: "relative", width: MEETING_JOIN_CARD_WIDTH, height: stackExpanded ? expandedHeight : compactHeight,
      transform: `scale(${scale})`, transformOrigin: "top left" }}
      onKeyDown={event => {
        if (event.key === "Escape" && stackExpanded && !optionsOpen) {
          event.stopPropagation();
          toggleStack(false);
          stackButton.current?.focus();
        }
      }}
      onMouseEnter={props.onMouseEnter} onMouseLeave={props.onMouseLeave}>
    <section aria-label={joinChoices ? ui("Meeting starting") : ui("Meeting detected")} aria-busy={pending}
      style={{ position: "relative", zIndex: 3, boxSizing: "border-box", width: MEETING_JOIN_CARD_WIDTH, height: MEETING_JOIN_CARD_HEIGHT,
        background: "#000", color: "#f2f2f2", border: "1px solid #6b6b6b", borderRadius: 8,
        padding: 14, display: "flex", flexDirection: "column", gap: 8,
        fontFamily: '"IBM Plex Mono", monospace' }}>
      <style>{`
        .meeting-join-action, .meeting-join-dismiss { transition: background-color 150ms ease, color 150ms ease; }
        .meeting-join-action:hover:not(:disabled) { background: #d9d9d9 !important; }
        .meeting-join-action:active:not(:disabled) { background: #c9c9c9 !important; }
        .meeting-join-action:disabled { opacity: .58; cursor: wait; }
        .meeting-join-action:focus-visible { outline: 2px solid #111; outline-offset: -3px; border-radius: 5px; }
        .meeting-join-option { color: #f2f2f2; background: transparent; border: 0; border-radius: 4px;
          display: flex; align-items: center; gap: 6px; text-align: left; padding: 2px 6px;
          min-width: 0; cursor: pointer; font: inherit; }
        .meeting-join-option:hover, .meeting-join-option:focus-visible { background: #333; }
        .meeting-join-option:focus-visible { outline: 1px solid #f2f2f2; outline-offset: -2px; }
        .meeting-join-dismiss:hover { color: #f2f2f2 !important; background: #ffffff1a !important; }
        .meeting-join-dismiss:focus-visible { outline: 2px solid #f2f2f2; outline-offset: -2px; border-radius: 5px; }
        .meeting-overlap-row { transition: transform ${STACK_MOTION_MS}ms cubic-bezier(.2,.75,.25,1); }
        .meeting-overlap-content { transition: opacity 150ms ease; }
        .meeting-overlap-toggle:hover, .meeting-overlap-toggle:focus-visible { color: #f2f2f2 !important; }
        @media (prefers-reduced-motion: reduce) {
          .meeting-join-action, .meeting-join-dismiss, .meeting-overlap-row, .meeting-overlap-content { transition: none; }
        }
      `}</style>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 10, minWidth: 0, paddingRight: optionsOpen ? RECORDING_OPTIONS_WIDTH + 8 : 0 }}>
        <Video size={20} fill="currentColor" aria-hidden="true" style={{ color: "#bfbfbf", marginTop: 3, flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 600, lineHeight: "18px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{props.title}</div>
          <div style={{ color: "#999", fontSize: 12, lineHeight: "14px", marginTop: 4,
            display: "-webkit-box", WebkitLineClamp: optionsOpen ? 1 : 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{props.body}</div>
        </div>
        {!optionsOpen && <button type="button" aria-label={ui("Dismiss notification")} onClick={props.onDismiss}
          className="meeting-join-dismiss"
          style={{ background: "transparent", border: 0, color: "#999", padding: 4, cursor: "pointer", borderRadius: 5 }}><X size={16} /></button>}
      </div>
      <div style={{ marginTop: "auto", display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
        {overlaps.length > 0 && (
          <button type="button" ref={stackButton} className="meeting-overlap-toggle"
            aria-expanded={stackExpanded} aria-controls={stackId} onClick={() => toggleStack(!stackExpanded)}
            style={{ display: "flex", alignItems: "center", gap: 5, padding: "5px 0", border: 0,
              background: "transparent", color: "#bfbfbf", cursor: "pointer", font: "inherit", fontSize: 11 }}>
            <ChevronDown size={13} aria-hidden="true" style={{ transform: stackExpanded ? "rotate(180deg)" : undefined }} />
            {stackExpanded ? ui("Hide meetings") : overlaps.length === 1 ? ui("1 more meeting") : ui("2 more meetings")}
          </button>
        )}
        {overlaps.length === 0 && joinChoices && mode !== "ask" && (
          <span style={{ fontSize: 11, color: "#a8a8a8", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {!joinChoices.hd && prefersHD ? ui("HD unavailable")
              : mode === "remember" && props.meetingJoinLastChoice === "hd" ? ui("Last used: HD")
              : mode === "remember" && props.meetingJoinLastChoice === "standard" ? ui("Last used: standard")
              : null}
          </span>
        )}
        {canChoose && joinChoices ? (
          <div className="meeting-join-controls"
            onBlur={(event) => {
              if (optionsOpen && !event.currentTarget.contains(event.relatedTarget)) setOptions(false);
            }}
            onKeyDown={(event) => {
              if (optionsOpen && event.key === "Escape") {
                event.stopPropagation();
                optionsButton.current?.focus();
                setOptions(false);
              }
            }}
            style={{ marginLeft: "auto", display: "flex", alignItems: "center", borderRadius: 6, background: "#ebebeb", position: "relative", minWidth: 0, maxWidth: "100%" }}>
            <button type="button" className="meeting-join-action" disabled={pending}
              style={{ ...buttonStyle, minWidth: 0, borderRadius: "6px 0 0 6px" }}
              onClick={() => void join(hdSelected ? joinChoices.hd! : joinChoices.join)}>
              {providerIcon}
              <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{hdSelected ? hdLabel : standardLabel}</span>
            </button>
            <button type="button" ref={optionsButton} className="meeting-join-action" disabled={pending}
              aria-label={ui("Recording options")} aria-expanded={optionsOpen} aria-controls={optionsOpen ? optionsId : undefined}
              style={{ ...buttonStyle, width: 36, flexShrink: 0, justifyContent: "center", padding: 0, borderLeft: "1px solid #00000026", borderRadius: "0 6px 6px 0" }}
              onClick={() => setOptions(!optionsOpen)}><ChevronDown size={15} aria-hidden="true" /></button>
            {optionsOpen && (
              <div id={optionsId} role="group" aria-label={ui("Recording options")}
                style={{ position: "absolute", bottom: "calc(100% + 4px)", right: 0, width: RECORDING_OPTIONS_WIDTH, zIndex: 1, background: "#161616", border: "1px solid #555", borderRadius: 6, padding: 3, display: "grid" }}>
                <button ref={firstOption} type="button" className="meeting-join-option" aria-pressed={!hdSelected}
                  onClick={() => void join(joinChoices.join)}>
                  <span aria-hidden="true" style={{ flex: "0 0 14px" }}>{!hdSelected && <Check size={14} />}</span>
                  <span style={{ fontSize: 12, minWidth: 0, whiteSpace: "nowrap", textOverflow: "ellipsis", overflow: "hidden" }}>
                    {mode === "always-hd" ? ui("Join without HD") : standardLabel}
                    <span style={{ display: "block", color: "#aaa", fontSize: 10 }}>{ui("Standard screen capture")}</span>
                  </span>
                </button>
                <button type="button" className="meeting-join-option" aria-pressed={hdSelected}
                  onClick={() => void join(joinChoices.hd!)}>
                  <span aria-hidden="true" style={{ flex: "0 0 14px" }}>{hdSelected && <Check size={14} />}</span>
                  <span style={{ fontSize: 12, minWidth: 0, whiteSpace: "nowrap", textOverflow: "ellipsis", overflow: "hidden" }}>
                    {hdLabel}
                    <span style={{ display: "block", color: "#aaa", fontSize: 10, textOverflow: "ellipsis", overflow: "hidden" }} title={hdHelp}>{hdHelp}</span>
                  </span>
                </button>
              </div>
            )}
          </div>
        ) : (
      <div className="meeting-join-controls" style={{ marginLeft: "auto", display: "flex", alignItems: "center", borderRadius: 6, background: "#ebebeb", maxWidth: "100%", minWidth: 0 }}>
        {actionChoices.map(({ action, label, provider }, index) => <div key={action.id || action.action || index} style={{ display: "contents" }}>
          {index > 0 && <span aria-hidden="true" style={{ width: 1, height: 20, flexShrink: 0, background: "#00000026" }} />}
          <button type="button" className="meeting-join-action" disabled={pending} onClick={() => void join(action)} style={actionButtonStyle(index)}
            aria-label={joinChoices && index === 1 ? ui("Join and take notes with HD screen recording") : undefined}
            title={joinChoices && index === 1 ? ui("Join and take notes with HD screen recording: more frequent screenshots for smoother replay. Uses more storage.") : label}>
            {index === 0 && (provider ? <img src={`/images/meeting-providers/${provider}.png`} width={18} height={18} alt="" /> : <Video size={18} fill="currentColor" aria-hidden="true" />)}
            <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{label}</span>
          </button>
        </div>)}
      </div>
        )}
      </div>
    </section>
    <div id={stackId} aria-hidden={!stackExpanded} style={{ pointerEvents: stackExpanded ? undefined : "none" }}>
      {overlaps.map((row, index) => {
        const action = row.action;
        const y = stackExpanded
          ? MEETING_JOIN_CARD_HEIGHT + 6 + index * OVERLAP_ROW_HEIGHT
          : MEETING_JOIN_CARD_HEIGHT - (OVERLAP_ROW_HEIGHT - 6) + (index + 1) * STACK_PEEK;
        const widthScale = stackExpanded ? 1 : 1 - .045 * (index + 1);
        return (
          <section key={index} aria-label={row.title} className="meeting-overlap-row" style={{
            position: "absolute", inset: "0 0 auto", zIndex: overlaps.length - index,
            transform: `translateY(${y}px) scaleX(${widthScale})`,
            boxSizing: "border-box", height: OVERLAP_ROW_HEIGHT - 6,
            border: "1px solid #555", borderRadius: 8, background: "#171717",
            color: "#f2f2f2", fontFamily: '"IBM Plex Mono", monospace',
          }}>
            <div className="meeting-overlap-content" style={{ opacity: stackExpanded ? 1 : 0, display: "flex",
              alignItems: "center", gap: 10, padding: "0 12px", height: "100%" }}>
              <Calendar size={18} color="#bfbfbf" aria-hidden="true" style={{ flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div title={row.title} style={{ fontSize: 13, fontWeight: 600, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{row.title}</div>
                <div title={row.detail} style={{ fontSize: 11, color: "#b0b0b0", overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{row.detail}</div>
              </div>
              {action && (action.type === "meeting_join" || action.type === "link") && action.url && (
                <button type="button" disabled={pending || !stackExpanded} aria-label={`${action.label}: ${row.title}`}
                  className="meeting-join-action"
                  style={{ ...buttonStyle, height: 30, background: "#ebebeb", borderRadius: 5, flexShrink: 0 }}
                  onClick={() => void join(action)}>{action.label}</button>
              )}
            </div>
          </section>
        );
      })}
    </div>
    </div>
  );
}
