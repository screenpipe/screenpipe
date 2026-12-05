// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
"use client";

import { useState } from "react";
import { ArrowUpRight, Bot } from "lucide-react";
import { GrokLogo } from "@/components/settings/tool-logos";
import { Button } from "@/components/ui/button";
import { type AssistantChoice, type CloudAssistantChoice } from "@/lib/first-run/assistant-choice";
import type { CloudAssistantBilling } from "@/lib/first-run/cloud-assistant-account";
import { openExternalUrl } from "@/lib/open-external-url";
import { openBusinessUpgradeSurface, openBusinessPlanReview } from "@/lib/upgrade-flow";
import { commands } from "@/lib/utils/tauri";
import { openSettingsWindow } from "@/lib/utils/window";
import { useGT } from "gt-react";

// Published Screenpipe Cloud listings in the providers’ directories.
const CHATGPT_SCREENPIPE_CLOUD_URL =
  "https://chatgpt.com/plugins/plugin_asdk_app_6ab70cbb9f8c8191a7480706ad7f7c57";
const CLAUDE_SCREENPIPE_CLOUD_URL = "https://claude.ai/directory/screenpipe-cloud";

const ICON_CLASS = "size-3.5 shrink-0";
const ASSISTANTS = [
  { id: "grokbot", label: "Grok Bot", icon: <GrokLogo className={ICON_CLASS} /> },
  { id: "dots", label: "ChatGPT Dots", icon: <img src="/images/openai.svg" alt="" className={`${ICON_CLASS} dark:invert`} /> },
  { id: "duet", label: "Claude Duet", icon: <img src="/images/claude-ai.svg" alt="" className={ICON_CLASS} /> },
  { id: "muse", label: "Muse", icon: <img src="/images/muse.svg" alt="" className={ICON_CLASS} /> },
  // Instinct mark from https://instinct.com/redesign/favicon.ico
  { id: "instinct", label: "Instinct", icon: <img src="/images/instinct.png" alt="" className={`${ICON_CLASS} rounded-sm`} /> },
] as const;

export function UseWithAssistant({
  suggested,
  heading,
  providers,
  cloudAccess = false,
  billing = "plans",
  syncEnabled = false,
  onConnect,
  onCloudSetup,
}: {
  suggested?: AssistantChoice | null;
  heading?: string;
  providers?: readonly AssistantChoice[];
  cloudAccess?: boolean;
  billing?: CloudAssistantBilling;
  syncEnabled?: boolean;
  onConnect?: (provider: CloudAssistantChoice) => void;
  onCloudSetup?: (action: "sync" | "business") => void;
}) {
  const ui = useGT();
  const [selection, setSelection] = useState<AssistantChoice | null>(null);
  const [status, setStatus] = useState("");
  const assistant = selection ?? suggested ?? null;
  const dataSyncActive = cloudAccess && syncEnabled;
  const isCloudAssistant = assistant === "dots" || assistant === "duet";

  const reviewSubscription = billing === "upgrade" || billing === "trial-upgrade";
  const billingCopy = {
    plans: {
      label: ui("See Business plans"),
      description: ui("Searching synced history requires Business or higher."),
    },
    checkout: {
      label: ui("See checkout options"),
      description: ui("Business adds cloud sync. Choose a plan and review payment at checkout."),
    },
    upgrade: {
      label: ui("Review Business upgrade"),
      description: ui("Review the cost to add cloud sync to your subscription."),
    },
    "trial-upgrade": {
      label: ui("Review Business upgrade"),
      description: ui("Switching to Business ends your Basic trial and starts billing today."),
    },
  };
  const setup = cloudAccess
    ? {
        label: ui("Review cloud sync"),
        description: ui("Enable cloud sync to search this device’s history."),
      }
    : billingCopy[billing];

  function openCloudSetup() {
    if (cloudAccess) return openSettingsWindow("account");
    if (reviewSubscription) return openBusinessPlanReview("cloud-assistant-tip");
    return openBusinessUpgradeSurface("cloud-assistant-tip");
  }

  async function run(action: () => Promise<unknown>, success = "") {
    setStatus("");
    try {
      await action();
      if (success) setStatus(success);
    } catch {
      setStatus(ui("Couldn't complete that action. Try again."));
    }
  }

  return (
    <div className={heading ? "px-4 py-3" : "border-t border-border px-4 py-4"} aria-label={heading ?? ui("Use with your AI")}>
      <div className="flex items-center gap-2">
        <Bot className="size-4" aria-hidden="true" />
        <h3 className="text-xs font-medium">{heading ?? ui("Use with your AI")}</h3>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={ui("Choose an assistant")}>
        {ASSISTANTS.filter(({ id }) => !providers || providers.includes(id)).map(({ id, label, icon }) => {
          const connector = id === "dots"
            ? { provider: id, label: ui("Connect ChatGPT Dots"), url: CHATGPT_SCREENPIPE_CLOUD_URL }
            : id === "duet"
              ? { provider: id, label: ui("Connect Claude Duet"), url: CLAUDE_SCREENPIPE_CLOUD_URL }
              : null;
          return (
            <Button key={id} type="button" size="sm" variant="outline"
              aria-pressed={connector ? undefined : assistant === id}
              className="h-7 gap-1.5 px-2.5 text-[11px] normal-case aria-pressed:border-foreground aria-pressed:bg-muted"
              onClick={() => {
                setSelection(id);
                if (connector) {
                  onConnect?.(connector.provider);
                  void run(() => openExternalUrl(connector.url));
                } else setStatus("");
              }}>
              {icon}
              {connector?.label ?? label}
              {connector && <ArrowUpRight aria-hidden="true" className="size-3 shrink-0" />}
            </Button>
          );
        })}
      </div>
      {assistant === "grokbot" && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <p className="text-[11px] text-muted-foreground">{ui("Search Screenpipe while this computer is online.")}</p>
          <Button size="sm" variant="outline" className="h-7 normal-case" onClick={() => void run(() => openSettingsWindow("connections"))}>
            {ui("Open Connections")} <ArrowUpRight className="ml-1 size-3" aria-hidden="true" />
          </Button>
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
      {isCloudAssistant && (
        <div className="mt-3 space-y-2">
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            {assistant === "dots"
              ? ui("Approve Screenpipe Cloud in ChatGPT, then check whether it’s available in Dots.")
              : ui("Approve Screenpipe Cloud in Claude, then check whether it’s available in Duet.")}
          </p>
          {!dataSyncActive && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                {setup.description}
              </p>
              <Button type="button" size="sm" variant="outline" className="h-7 normal-case" onClick={() => {
                onCloudSetup?.(cloudAccess ? "sync" : "business");
                void run(openCloudSetup);
              }}>
                {setup.label}
              </Button>
            </div>
          )}
        </div>
      )}
      {status && <p role="status" className="mt-2 text-[11px] text-muted-foreground">{status}</p>}
    </div>
  );
}
