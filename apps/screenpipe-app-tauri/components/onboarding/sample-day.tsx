// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
"use client";

import { useState } from "react";
import { useGT } from "gt-react";
import { ArrowLeft, ArrowRight, Mail, Video } from "lucide-react";

// Deliberately isolated from capture, account state and model providers.
// This walkthrough is safe to open before giving Screenpipe permissions.
export function SampleDay({ back, start }: { back: () => void; start: () => void }) {
  const ui = useGT();
  const [answer, setAnswer] = useState(false);
  const [source, setSource] = useState<"call" | "mail">("call");
  return (
    <div className="space-y-4 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200">
      <button type="button" data-testid="sample-back" className="flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground" onClick={back}>
        <ArrowLeft size={14} />{ui("Back to setup")}
      </button>
      <h1 className="text-2xl font-semibold tracking-tight">{ui("What did I promise Sam?")}</h1>
      <p className="text-xs text-muted-foreground">{ui("Sample day · No recording or AI connection needed")}</p>
      {answer && (
        <p role="status" className="text-sm leading-relaxed motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200">
          {ui("You promised to check invoice 4821 before Friday. Sam’s email confirms the extra $80 freight charge still needs approval.")}
        </p>
      )}
      <div className="overflow-hidden rounded-lg border">
        <div className="grid grid-cols-2 border-b">
          <button type="button" data-testid="sample-call" aria-pressed={source === "call"} onClick={() => setSource("call")}
            className="flex items-center justify-center gap-2 py-2.5 text-xs transition-colors hover:bg-muted/60 aria-pressed:bg-foreground aria-pressed:text-background">
            <Video size={14} />{ui("9:14 · Meeting")}
          </button>
          <button type="button" data-testid="sample-mail" aria-pressed={source === "mail"} onClick={() => setSource("mail")}
            className="flex items-center justify-center gap-2 py-2.5 text-xs transition-colors hover:bg-muted/60 aria-pressed:bg-foreground aria-pressed:text-background">
            <Mail size={14} />{ui("9:46 · Email")}
          </button>
        </div>
        <p key={source} aria-live="polite" className="min-h-20 p-4 text-sm leading-relaxed motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200">
          {source === "call"
            ? ui("You said “I’ll check invoice 4821 before Friday and get back to you, Sam.”")
            : ui("Sam wrote “The invoice includes $80 for freight. Please hold it until we have approval.”")}
        </p>
      </div>
      <button type="button" data-testid="sample-answer" onClick={answer ? start : () => setAnswer(true)}
        className="flex w-full items-center justify-center gap-2 rounded-md bg-primary py-3 text-sm font-medium text-primary-foreground hover:bg-primary/90">
        {answer ? ui("Get started") : ui("Show sample answer")} <ArrowRight size={15} />
      </button>
    </div>
  );
}
