// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
"use client";

import { useState } from "react";
import { ArrowUpRight, Bot } from "lucide-react";
import { GrokLogo } from "@/components/settings/tool-logos";
import { Button } from "@/components/ui/button";
import { type AssistantChoice } from "@/lib/first-run/assistant-choice";
import { openExternalUrl } from "@/lib/open-external-url";
import { openBusinessUpgradeSurface } from "@/lib/upgrade-flow";
import { commands } from "@/lib/utils/tauri";
import { openSettingsWindow } from "@/lib/utils/window";
import { PROD_WEB_BASE, screenpipeWebUrl } from "@/lib/web-url";
import { useGT } from "gt-react";

const ICON_CLASS = "size-3.5 shrink-0";
const ASSISTANTS = [
  { id: "grokbot", label: "Grok Bot", icon: <GrokLogo className={ICON_CLASS} /> },
  { id: "dots", label: "ChatGPT Dots", icon: <img src="/images/openai.svg" alt="" className={`${ICON_CLASS} dark:invert`} /> },
  { id: "duet", label: "Claude Duet", icon: <img src="/images/claude-ai.svg" alt="" className={ICON_CLASS} /> },
  { id: "muse", label: "Muse", icon: <img src="/images/muse.svg" alt="" className={ICON_CLASS} /> },
  // Instinct mark from https://instinct.com/redesign/favicon.ico
  { id: "instinct", label: "Instinct", icon: <img src="/images/instinct.png" alt="" className={`${ICON_CLASS} rounded-sm`} /> },
] as const;

export function UseWithAssistant({ suggested, cloudAccess, syncEnabled }: {
  suggested?: AssistantChoice | null;
  cloudAccess: boolean;
  syncEnabled: boolean;
}) {
  const ui = useGT();
  const [selection, setSelection] = useState<AssistantChoice | null>(null);
  const [away, setAway] = useState(false);
  const [status, setStatus] = useState("");
  const assistant = selection ?? suggested ?? null;
  const dataSyncActive = cloudAccess && syncEnabled;
  const usesCloudGuide = assistant === "dots" || assistant === "duet";
  const guide = screenpipeWebUrl(
    assistant === "dots" ? "/integrations/chatgpt-dots" : "/integrations/claude-duet",
    PROD_WEB_BASE,
  );

  async function run(action: () => Promise<unknown>, success = "") {
    setStatus("");
    try {
      await action();
      setStatus(success);
    } catch {
      setStatus(ui("Couldn't complete that action. Try again."));
    }
  }

  return (
    <div className="border-t border-border px-4 py-4" aria-label={ui("Use with your AI")}>
      <div className="flex items-center gap-2">
        <Bot className="size-4" aria-hidden="true" />
        <h3 className="text-xs font-medium">{ui("Use with your AI")}</h3>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={ui("Choose an assistant")}>
        {ASSISTANTS.map(({ id, label, icon }) => (
          <Button key={id} type="button" size="sm" variant="outline"
            aria-pressed={assistant === id}
            className="h-7 gap-1.5 px-2.5 text-[11px] normal-case aria-pressed:border-foreground aria-pressed:bg-muted"
            onClick={() => { setSelection(id); setAway(false); setStatus(""); }}>
            {icon}
            {label}
          </Button>
        ))}
      </div>
      {assistant === "grokbot" && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <p className="text-[11px] text-muted-foreground">{ui("Search Screenpipe while this computer is online.")}</p>
          <Button size="sm" variant="outline" className="h-7 normal-case" onClick={() => void run(() => openSettingsWindow("connections"))}>
            {ui("Open Connections")} <ArrowUpRight className="ml-1 size-3" aria-hidden="true" />
          </Button>
        </div>
      )}
      {usesCloudGuide && (
        <div className="mt-3">
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            {ui("Try Screenpipe Cloud in a regular chat first. Then check whether the connector is available in your assistant.")}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" variant="outline" className="h-7 normal-case" onClick={() => void run(() => openExternalUrl(guide))}>
              {ui("Open setup guide")} <ArrowUpRight className="ml-1 size-3" aria-hidden="true" />
            </Button>
            {!away && (
              <Button size="sm" variant="ghost" className="h-7 normal-case" onClick={() => setAway(true)}>
                {ui("Search across devices")}
              </Button>
            )}
          </div>
        </div>
      )}
      {(assistant === "muse" || assistant === "instinct") && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <p className="text-[11px] text-muted-foreground">{ui("Open the summary and choose the context to paste into your assistant.")}</p>
          <Button size="sm" variant="outline" className="h-7 normal-case" onClick={() => void run(async () => {
            const result = await commands.copyTextToClipboard(
              ui("Help me decide what to follow up on from the work summary I paste below."),
            );
            if (result.status === "error") throw new Error(result.error);
          }, ui("Prompt copied."))}>{ui("Copy a prompt")}</Button>
        </div>
      )}
      {usesCloudGuide && away && (
        <div className="mt-3 rounded-lg border border-border bg-muted/25 p-3">
          <p className="text-xs font-medium">{ui("Search your work across devices")}</p>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
            {dataSyncActive
              ? ui("Cloud sync is on. Follow the setup guide to connect your assistant and test a search.")
              : ui("Cloud sync uploads screen text, transcripts, and periodic screenshot thumbnails. After you grant access, a supported connector can search synced text and transcripts.")}
          </p>
          {!dataSyncActive && (
            <Button size="sm" className="mt-2 h-7 normal-case" onClick={() => void run(() => cloudAccess
              ? openSettingsWindow("account")
              : openBusinessUpgradeSurface("first-run-assistant-sync"))}>
              {cloudAccess ? ui("Review cloud sync") : ui("See Business plans")}
            </Button>
          )}
        </div>
      )}
      {status && <p role="status" className="mt-2 text-[11px] text-muted-foreground">{status}</p>}
    </div>
  );
}
