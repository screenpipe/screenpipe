// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

"use client";

import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { useGT } from "gt-react";
import { Button } from "@/components/ui/button";
import { openExternalUrl } from "@/lib/open-external-url";
import { openSettingsWindow } from "@/lib/utils/window";

export const CLOUD_AI_CONNECTIONS = [
  {
    id: "chatgpt-dots",
    name: "ChatGPT Dots",
    icon: "chatgpt",
    description: "Search synced history from ChatGPT",
    listing: "https://chatgpt.com/plugins/plugin_asdk_app_6ab70cbb9f8c8191a7480706ad7f7c57",
  },
  {
    id: "claude-duet",
    name: "Claude Duet",
    icon: "claude",
    description: "Search synced history from Claude",
    listing: "https://claude.ai/directory/screenpipe-cloud",
  },
  {
    id: "muse",
    name: "Muse",
    icon: "muse",
    description: "Provider review pending",
    listing: null,
  },
  {
    id: "instinct",
    name: "Instinct",
    icon: "instinct",
    description: "Custom MCP access required",
    listing: null,
  },
] as const;

type CloudAiApp = (typeof CLOUD_AI_CONNECTIONS)[number];

export function CloudAiPanel({
  app,
  syncEnabled,
}: {
  app: CloudAiApp;
  syncEnabled: boolean;
}) {
  const ui = useGT();
  const [error, setError] = useState(false);
  const { listing } = app;

  async function open(action: () => Promise<unknown>) {
    setError(false);
    try {
      await action();
    } catch {
      setError(true);
    }
  }

  if (!listing) {
    return (
      <p className="text-sm text-muted-foreground">
        {app.id === "muse"
          ? ui("Screenpipe’s Muse connector is awaiting provider review.")
          : ui("Instinct custom MCP access is required. Screenpipe setup in Instinct is still being verified.")}
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {ui("Approve Screenpipe Cloud in {value1}, then check whether it’s available in {value2}.", app.id === "chatgpt-dots"
          ? { value1: "ChatGPT", value2: "Dots" }
          : { value1: "Claude", value2: "Duet" })}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => void open(() => openExternalUrl(listing))}>
          {ui("Open provider listing")}
          <ExternalLink aria-hidden="true" className="ml-1.5 size-3" />
        </Button>
        {!syncEnabled && (
          <Button size="sm" variant="outline" onClick={() => void open(() => openSettingsWindow("account"))}>
            {ui("Review cloud sync")}
          </Button>
        )}
      </div>
      {!syncEnabled && (
        <p className="text-xs text-muted-foreground">{ui("Cloud sync must be enabled to search your recordings from this app.")}</p>
      )}
      {error && <p role="alert" className="text-xs text-destructive">{ui("Couldn’t open that page. Try again.")}</p>}
    </div>
  );
}
