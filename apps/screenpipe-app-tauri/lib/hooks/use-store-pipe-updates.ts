// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import { useEffect } from "react";
import posthog from "posthog-js";
import { localFetch } from "@/lib/api";
import { writeBrowserLogNow } from "@/lib/logging/browser-log";

export function storeUpdatesEnabled(
  loaded: boolean,
  error: string | null,
  enabled?: boolean,
) {
  return loaded && !error && enabled !== false;
}

type Update = {
  slug: string;
  pipe_name: string;
  from_version: number;
  to_version: number;
};

// Home and the installed tasks tab can mount together. Share one local request.
// The engine owns eligibility, local edit detection, backups and replacement.
let pending: Promise<Update[]> | undefined;
export function updateStorePipes(): Promise<Update[]> {
  if (!pending) {
    pending = check()
      .catch((error) => {
        writeBrowserLogNow(
          "warn",
          `Store task update failed: ${String(error)}`,
        );
        return [];
      })
      .finally(() => {
        pending = undefined;
      });
  }
  return pending;
}

async function check(): Promise<Update[]> {
  const response = await localFetch("/pipes/store/auto-update", {
    method: "POST",
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const { auto_updated, errors, skipped_modified } = await response.json();
  for (const item of errors ?? []) {
    writeBrowserLogNow(
      "warn",
      `Store task update failed for ${item.slug ?? "registry"}: ${item.error}`,
    );
  }
  for (const item of skipped_modified ?? []) {
    writeBrowserLogNow(
      "info",
      `Store task ${item.slug} v${item.installed_version} kept local edits`,
    );
  }
  for (const { slug, from_version, to_version } of auto_updated) {
    writeBrowserLogNow(
      "info",
      `Store task ${slug} updated v${from_version} to v${to_version}`,
    );
    posthog.capture("pipe_updated_from_store", {
      slug,
      from_version,
      to_version,
      automatic: true,
    });
  }
  return auto_updated;
}

export function useStorePipeUpdates(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    const run = () => {
      void updateStorePipes();
    };
    run();
    window.addEventListener("online", run);
    return () => window.removeEventListener("online", run);
  }, [ready]);
}
