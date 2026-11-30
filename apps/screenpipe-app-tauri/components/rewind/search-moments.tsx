// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
"use client";

import { ArrowLeft, ArrowUpRight, AudioLines, Loader2, Monitor, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { getMediaFile } from "@/lib/actions/video-actions";
import { getFramePreviewThumbnailUrl } from "@/lib/frame-thumbnails";
import type { SearchMoment } from "@/lib/search/ai-search";
import { cn } from "@/lib/utils";
import { useGT } from "gt-react";

export type MomentSearchState = {
  phase: "finding" | "ranking" | "ranked" | "related" | "fallback" | "error";
  moments: SearchMoment[];
  partial?: boolean;
};

function FramePreview({ frameId }: { frameId: number }) {
  const ui = useGT();
  const [missing, setMissing] = useState(false);
  return <div className="flex aspect-video items-center justify-center overflow-hidden rounded-md border border-border bg-background">
    {missing ? <p className="text-xs text-muted-foreground">{ui("Frame preview unavailable")}</p> : (
      // eslint-disable-next-line @next/next/no-img-element
      <img className="h-full w-full object-contain" alt={ui("Captured screen")} onError={() => setMissing(true)}
        src={getFramePreviewThumbnailUrl(frameId)} />
    )}
  </div>;
}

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

  return <div className="min-h-40">
    <audio ref={player} hidden={state !== "ready"} className="w-full" controls
      aria-label={ui("Audio clip")} onError={() => setState("error")} />
    {state === "idle" && moment.filePath && <button type="button" onClick={() => void loadClip()}
      className="flex h-9 items-center gap-2 rounded-md border border-border px-3 text-xs hover:bg-muted">
      <AudioLines size={14}/>{ui("Play clip")}
    </button>}
    {state === "loading" && <p role="status" className="text-xs">{ui("Loading clip…")}</p>}
    {(state === "error" || !moment.filePath) && <p role="status" className="text-xs text-muted-foreground">{ui("Audio clip unavailable")}</p>}
    <p className="mt-4 text-[11px] text-muted-foreground">{ui("Transcript excerpt")}</p>
    <blockquote className="mt-1.5 line-clamp-5 text-sm leading-relaxed">{moment.excerpt}</blockquote>
  </div>;
}

export function SearchMoments({ state, scope, selected, onSelect, onBack, onOpen }: {
  state: MomentSearchState;
  scope: string[];
  selected: SearchMoment | undefined;
  onSelect: (id: string) => void;
  onBack: () => void;
  onOpen: (moment: SearchMoment) => void;
}) {
  const ui = useGT();
  const active = useRef<HTMLButtonElement>(null);
  useEffect(() => { active.current?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [selected?.id]);
  const busy = state.phase === "finding" || state.phase === "ranking";
  const label = {
    finding: ui("Finding moments…"), ranking: ui("Ranking on device…"), ranked: ui("AI results"),
    related: ui("Related matches"), fallback: ui("Local ranking unavailable"), error: ui("Search unavailable"),
  }[state.phase];

  const time = (value: string) => new Date(value).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

  return <section aria-label={ui("Find with AI")} className="text-foreground">
    <div className="flex min-h-10 items-center justify-between gap-3 border-b border-border px-4 text-xs">
      <button type="button" onClick={onBack} className="flex shrink-0 items-center gap-1.5 rounded px-1 py-1 hover:bg-muted">
        <ArrowLeft size={14}/>{ui("Keyword search")}
      </button>
      {scope.length > 0 && <span className="truncate text-muted-foreground" title={scope.join(" · ")}>{scope.join(" · ")}</span>}
      <span role="status" className="ml-auto flex shrink-0 items-center gap-1.5 text-muted-foreground">
        {busy ? <Loader2 size={13} className={cn("motion-safe:animate-spin", state.phase === "ranking" && "text-[hsl(var(--phosphor-mark))]")}/> : <Sparkles size={13}/>}
        {label}
      </span>
    </div>
    {state.partial && <p role="status" className="border-b border-border px-4 py-2 text-xs text-muted-foreground">{ui("Some captures could not be searched")}</p>}
    {!busy && !state.moments.length && <div className="px-5 py-7">
      <h2 className="text-base font-semibold">{state.phase === "error" ? ui("Could not search captures") : ui("No strong matches")}</h2>
      <p className="mt-1 text-xs text-muted-foreground">{state.phase === "error" ? ui("Your query is still available in keyword search.") : ui("Try a wider date range or a detail you remember.")}</p>
    </div>}
    {selected && (
      <div className="grid min-h-[304px] grid-cols-[minmax(210px,2fr)_minmax(0,3fr)]">
        <div className="max-h-[350px] overflow-y-auto border-r border-border px-2.5 py-3">
          <p className="mb-2 px-1.5 text-[11px] text-muted-foreground">{ui("Matching moments")}</p>
          <div id="search-moment-listbox" role="listbox" aria-label={ui("Matching moments")}>
            {state.moments.map(moment => {
              const picked = selected.id === moment.id;
              const Icon = moment.kind === "screen" ? Monitor : AudioLines;
              return <button type="button" id={`search-moment-${moment.id}`} key={moment.id} ref={picked ? active : undefined} role="option"
                aria-selected={picked} onClick={() => onSelect(moment.id)}
                className={cn("flex min-h-[52px] w-full items-center gap-2 overflow-hidden rounded-md border border-transparent p-1.5 text-left hover:bg-muted/50", picked && "border-border bg-muted")}>
                <span className="flex size-7 shrink-0 items-center justify-center rounded border border-border text-muted-foreground"><Icon size={14}/></span>
                <span className="min-w-0 flex-1">
                  <strong className="block truncate text-xs font-medium">{moment.title}</strong>
                  <small className="block truncate text-[10px] text-muted-foreground">{moment.source} · {moment.kind === "screen" ? ui("Screen") : ui("Audio")}</small>
                </span>
                <time dateTime={moment.timestamp} className="shrink-0 font-mono text-[10px] text-muted-foreground">{time(moment.timestamp)}</time>
              </button>;
            })}
          </div>
        </div>
        <div className="min-w-0 bg-muted/20 p-3.5" key={selected.id}>
          <div className="mb-2.5 flex items-center justify-between gap-2 text-xs">
            <span className="flex min-w-0 items-center gap-1.5 font-medium">
              {selected.kind === "screen" ? <Monitor size={14} className="shrink-0"/> : <AudioLines size={14} className="shrink-0"/>}
              <span className="truncate">{selected.kind === "screen" ? ui("Screen capture") : ui("Audio clip")} · {selected.source}</span>
            </span>
            <time dateTime={selected.timestamp} className="shrink-0 font-mono text-[10px] text-muted-foreground">{time(selected.timestamp)}</time>
          </div>
          {selected.kind === "screen" ? <FramePreview frameId={selected.frameId}/> : <AudioPreview moment={selected}/>}
          <div className="mt-3 flex justify-end">
            <button type="button" onClick={() => onOpen(selected)} className="flex h-8 items-center gap-1.5 rounded border border-border px-2.5 text-xs font-medium hover:bg-muted">
              {ui("Open in timeline")} <ArrowUpRight size={14}/>
            </button>
          </div>
        </div>
      </div>
    )}
  </section>;
}
