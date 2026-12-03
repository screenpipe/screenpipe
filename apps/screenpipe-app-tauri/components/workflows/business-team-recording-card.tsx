// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
"use client";

import { ArrowUpRight, UsersRound } from "lucide-react";
import { useGT } from "gt-react";
import posthog from "posthog-js";
import { useToast } from "@/components/ui/use-toast";
import {
  hasBillingSubscriptionEntitlement,
  hasVerifiedPaidPlan,
  type AppUser,
} from "@/lib/app-entitlement";
import type { TeamEntry } from "@/lib/hooks/use-team-summary";
import { openExternalUrl } from "@/lib/open-external-url";
import { cn } from "@/lib/utils";
import { PROD_WEB_BASE, screenpipeWebUrl } from "@/lib/web-url";

const PRICING_PATH = "/onboarding?utm_source=screenpipe_desktop&utm_medium=in_app&utm_campaign=team_recording&utm_content=workflows_sidebar#business";
const SETUP_PATH = "/team-dashboard?setup=business";

function hasPaidBusinessSubscription(user: AppUser | null | undefined): boolean {
  const plan = user?.subscription_plan?.toLowerCase();
  const entitlement = user?.entitlement;
  return Boolean(
    user?.token &&
    (plan === "pro" || plan === "business" || plan === "team") &&
    entitlement && typeof entitlement === "object" && !Array.isArray(entitlement) &&
    entitlement.status === "active" &&
    hasBillingSubscriptionEntitlement(user) &&
    hasVerifiedPaidPlan(user),
  );
}

export function BusinessTeamRecordingCard({
  teamEntry,
  user,
  isTranslucent = false,
  openUrl = openExternalUrl,
}: {
  teamEntry?: TeamEntry;
  user?: AppUser | null;
  isTranslucent?: boolean;
  openUrl?: (url: string) => Promise<void>;
}) {
  const ui = useGT();
  const { toast } = useToast();
  if (!teamEntry || teamEntry.kind === "enterprise") return null;

  const hasWorkspace = teamEntry.kind === "team" && teamEntry.isBusiness;
  const destination = hasWorkspace ? "workspace" : hasPaidBusinessSubscription(user) ? "setup" : "pricing";
  const href = hasWorkspace
    ? teamEntry.href
    : screenpipeWebUrl(destination === "setup" ? SETUP_PATH : PRICING_PATH, PROD_WEB_BASE);

  const openTeamRecording = () => {
    // Browser fixtures must not enter production attribution.
    if (!process.env.NEXT_PUBLIC_SCREENPIPE_WEB_DEV) {
      posthog.capture("business_team_recording_cta_clicked", {
        surface: "desktop_workflows_sidebar",
        destination,
      });
    }
    void openUrl(href).catch(() => toast({
      title: ui("Could not open team recording"),
      description: ui("Please try again."),
      variant: "destructive",
    }));
  };

  return (
    <div
      data-testid="workflows-business-recording-card"
      className={cn(
        "mb-2 rounded-lg border px-3 py-2.5 text-left",
        isTranslucent
          ? "border-white/15 bg-white/10 text-white"
          : "border-border bg-card/50 text-foreground",
      )}
    >
      <div className="flex items-center gap-1.5 text-xs font-medium">
        <UsersRound className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
        <span>{ui("Share team recordings")}</span>
      </div>
      <p className="mt-1 text-[11px] leading-relaxed opacity-80">
        {ui("Bring your team’s screen text and meeting transcripts into one workspace. Search them with Claude, ChatGPT, or your own tools.")}
      </p>
      <button
        type="button"
        className="mt-2 inline-flex min-h-6 items-center gap-1 text-[11px] font-medium underline underline-offset-2 transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-current"
        onClick={openTeamRecording}
      >
        {hasWorkspace ? ui("Open team workspace") : ui("Set up team recording")}
        <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
      </button>
    </div>
  );
}
