// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { type AppUser } from "@/lib/app-entitlement";
import { BusinessTeamRecordingCard } from "./business-team-recording-card";

vi.mock("gt-react", () => ({ useGT: () => (value: string) => value }));
vi.mock("@/lib/open-external-url", () => ({ openExternalUrl: vi.fn() }));
vi.mock("posthog-js", () => ({ default: { capture: vi.fn() } }));

const signedOut = { kind: "signed-out", label: "Invite your team", href: "https://screenpipe.com/team-dashboard" } as const;
const noTeam = { ...signedOut, kind: "no-team" } as const;
const paidEntitlement = {
  source: "subscription", plan: "pro", active: true, status: "active",
  checked_at: new Date().toISOString(),
  current_period_end: new Date(Date.now() + 86_400_000).toISOString(),
  features: { app: true },
};
const paid = {
  id: "fixture-user",
  token: "fixture-token",
  app_entitled: true,
  subscription_plan: "pro",
  entitlement: paidEntitlement,
} as AppUser;

afterEach(cleanup);

it("sends a signed-out visitor to the Business seat picker", () => {
  const openUrl = vi.fn().mockResolvedValue(undefined);
  render(<BusinessTeamRecordingCard teamEntry={signedOut} openUrl={openUrl} />);
  expect(screen.getByTestId("workflows-business-recording-card")).toHaveTextContent("Share team recordings");
  fireEvent.click(screen.getByRole("button", { name: "Set up team recording" }));
  const destination = new URL(openUrl.mock.calls[0][0]);
  expect(destination.origin + destination.pathname).toBe("https://screenpipe.com/onboarding");
  expect(destination.hash).toBe("#business");
  expect(destination.searchParams.get("utm_content")).toBe("workflows_sidebar");
});

it("routes an active Business buyer without a team to setup", () => {
  const openUrl = vi.fn().mockResolvedValue(undefined);
  render(<BusinessTeamRecordingCard teamEntry={noTeam} user={paid} openUrl={openUrl} />);
  fireEvent.click(screen.getByRole("button", { name: "Set up team recording" }));
  expect(openUrl).toHaveBeenCalledWith("https://screenpipe.com/team-dashboard?setup=business");
});

it.each([
  { status: "trialing", source: "subscription" },
  { status: "active", source: "manual" },
  { status: "past_due", source: "subscription" },
])("routes $source / $status to pricing without assuming paid seats", ({ status, source }) => {
  const openUrl = vi.fn().mockResolvedValue(undefined);
  const user = { ...paid, entitlement: { ...paidEntitlement, source, status } };
  render(<BusinessTeamRecordingCard teamEntry={noTeam} user={user} openUrl={openUrl} />);
  fireEvent.click(screen.getByRole("button", { name: "Set up team recording" }));
  expect(openUrl).toHaveBeenCalledWith(expect.stringMatching(/\/onboarding\?.*#business$/));
});

it("opens the resolved Business workspace and preserves the translucent surface", () => {
  const openUrl = vi.fn().mockResolvedValue(undefined);
  const teamEntry = { kind: "team", label: "Northstar", isBusiness: true, href: "https://screenpipe.com/team-dashboard?team_id=studio" } as const;
  render(<BusinessTeamRecordingCard teamEntry={teamEntry} isTranslucent openUrl={openUrl} />);
  expect(screen.getByTestId("workflows-business-recording-card").className).toContain("bg-white/10");
  fireEvent.click(screen.getByRole("button", { name: "Open team workspace" }));
  expect(openUrl).toHaveBeenCalledWith(teamEntry.href);
});

it("omits the card when the account surface is gated or belongs to Enterprise", () => {
  const { rerender } = render(<BusinessTeamRecordingCard />);
  expect(screen.queryByTestId("workflows-business-recording-card")).toBeNull();
  rerender(<BusinessTeamRecordingCard teamEntry={{ ...signedOut, kind: "enterprise" }} />);
  expect(screen.queryByTestId("workflows-business-recording-card")).toBeNull();
});
