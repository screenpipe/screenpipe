// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
"use client";

import { AudioLines, ArrowUpRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { getMediaFile } from "@/lib/actions/video-actions";
import type { SearchMoment } from "@/lib/search/ai-search";
import { cn } from "@/lib/utils";
import { useGT } from "gt-react";

function AudioPreview({ moment }: { moment: Extract<SearchMoment, { kind: "audio" }> }) {
  const ui = useGT();
  const player = useRef<HTMLAudioElement>(null);
  const active = useRef(true);
  const media = useRef<string | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error">("idle");

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      if (media.current) URL.revokeObjectURL(media.current);
      media.current = null;
    };
  }, []);

  async function loadClip() {
    setState("loading");
    try {
      const { data, mimeType } = await getMediaFile(moment.filePath);
      if (!active.current) return;
      const bytes = Uint8Array.from(atob(data), char => char.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: mimeType }));
      media.current = url;
      const audio = player.current;
      if (!audio) {
        URL.revokeObjectURL(url);
        media.current = null;
        return;
      }
      audio.src = url + `#t=${moment.start}${moment.end == null ? "" : "," + moment.end}`;
      setState("ready");
      void audio.play().catch(() => {});
    } catch {
      if (active.current) setState("error");
    }
  }

  return <>
    <audio ref={player} hidden={state !== "ready"} className="w-full" controls
      aria-label={ui("Audio clip")} onError={() => setState("error")} />
    {state === "idle" && moment.filePath && <button type="button" onClick={() => void loadClip()}
      className="flex h-9 items-center gap-2 rounded-md border border-border px-3 text-xs hover:bg-muted">
      <AudioLines size={14}/>{ui("Play clip")}
    </button>}
    {state === "loading" && <p role="status" className="text-xs">{ui("Loading clip…")}</p>}
    {(state === "error" || !moment.filePath) && <p role="status" className="text-xs text-muted-foreground">{ui("Audio clip unavailable")}</p>}
  </>;
}

type AudioMoment = Extract<SearchMoment, { kind: "audio" }>;

export function SearchAudioResult({ moment, time, selected, expanded, onSelect, onOpen }: {
  moment: AudioMoment;
  time: string;
  selected: boolean;
  expanded: boolean;
  onSelect: () => void;
  onOpen: () => void;
}) {
  const ui = useGT();
  return (
    <div data-moment-id={moment.id} className={cn("rounded-md", selected && "bg-muted")}>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={onSelect}
        className="flex w-full items-start gap-2.5 rounded-md px-2 py-2 text-left hover:bg-muted/50"
      >
        <AudioLines className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm">{moment.title}</span>
          <span className={cn("block text-xs leading-relaxed text-muted-foreground", !expanded && "line-clamp-1")}>
            {moment.excerpt}
          </span>
        </span>
        <time dateTime={moment.timestamp} className="shrink-0 font-mono text-[11px] text-muted-foreground">{time}</time>
      </button>
      {expanded && (
        <div className="flex flex-wrap items-center gap-2 px-8 pb-2">
          <AudioPreview moment={moment} />
          <button type="button" onClick={onOpen}
            className="flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs hover:bg-background">
            {ui("Open in timeline")} <ArrowUpRight size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
