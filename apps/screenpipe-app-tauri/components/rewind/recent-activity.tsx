// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import { SearchSourceIcon } from "./search-source-icon";
import { useGT } from "gt-react";
import { localFetch } from "@/lib/api";
import { useSettings } from "@/lib/hooks/use-settings";
import { useManagedPolicy } from "@/lib/hooks/use-managed-policy";
import { RECENT_ACTIVITY_SQL, groupActivity, type ActivityList, type ActivityMoment } from "@/lib/search/recent-activity";

type Props = {
  onOpen: (timestamp: string, frameId: number) => void;
  compact: boolean;
  active: boolean;
};

const row = "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-ring";
const label = "px-3 pb-1 text-xs font-medium text-muted-foreground";
const stamp = (value: string) => new Date(value).toLocaleString(undefined, {
  month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
});

export function RecentActivity(props: Props) {
  const { settings, isSettingsLoaded } = useSettings();
  const { isManagedDeployment, isManagedDeploymentResolved, isSectionHidden } = useManagedPolicy();
  const ui = useGT();
  if (!isSettingsLoaded || !isManagedDeploymentResolved) return null;
  if (settings.dataSyncEnabled || isManagedDeployment || settings.disableTimeline || isSectionHidden("timeline")) {
    return !props.active || props.compact ? null : <p className={label}>{ui("Start typing to search")}</p>;
  }
  return <LocalActivity key={JSON.stringify([settings.user?.id, settings.dataDir])} {...props} />;
}

function LocalActivity({ onOpen, compact, active }: Props) {
  const ui = useGT();
  const [list, setList] = useState<ActivityList>();
  const [expanded, setExpanded] = useState<number>();
  useEffect(() => {
    // Keep only the displayed rows, for the lifetime of this search session.
    if (!active || list) return;
    const controller = new AbortController();
    // Give initial focus and immediate typing priority over the metadata read.
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const timer = setTimeout(async () => {
      timeout = setTimeout(() => {
        controller.abort();
        setList({ groups: [], recent: [] });
      }, 2500);
      try {
        const response = await localFetch("/raw_sql", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: RECENT_ACTIVITY_SQL }), signal: controller.signal,
        });
        const rows = response.ok ? await response.json() : [];
        if (!controller.signal.aborted) setList(groupActivity(Array.isArray(rows) ? rows : []));
      } catch {
        if (!controller.signal.aborted) setList({ groups: [], recent: [] });
      } finally {
        clearTimeout(timeout);
      }
    }, 100);
    return () => { clearTimeout(timer); clearTimeout(timeout); controller.abort(); };
  }, [active, list]);

  if (!active) return null;

  if (!list || (!list.groups.length && !list.recent.length)) {
    if (compact) return null;
    return <p className="px-3 py-3 text-sm text-muted-foreground">
      {list ? ui("Start typing to search") : ui("Loading windows and tabs…")}
    </p>;
  }

  function momentButton(m: ActivityMoment) {
    return <button key={m.frame_id} type="button" className={row}
      onClick={() => onOpen(m.timestamp, m.frame_id)}>
      <SearchSourceIcon app={m.app} domain={m.domain} />
      <span className="min-w-0 flex-1 truncate" title={m.title}>{m.title}</span>
      <span className="max-w-[22%] truncate text-xs text-muted-foreground">{m.domain || m.app}</span>
      <time dateTime={m.timestamp} className="shrink-0 text-xs text-muted-foreground">{stamp(m.timestamp)}</time>
    </button>;
  }

  return <div className="space-y-3 pt-3">
    {!!list.groups.length && <section>
      <h3 className={label}>{ui("Pick up where you left off")}</h3>
      {list.groups.map(group => {
        const first = group[0];
        const open = expanded === first.frame_id;
        return <div key={first.frame_id} className={open ? "rounded-xl bg-muted/50" : ""}>
          <button type="button" className={row} aria-expanded={open}
            onClick={() => setExpanded(open ? undefined : first.frame_id)}>
            <ChevronRight className={open ? "rotate-90" : ""} size={15}/>
            <span className="flex shrink-0 -space-x-1">
              {group.filter((m, i) => group.findIndex(other => other.app === m.app) === i).slice(0, 2).map(m =>
                <SearchSourceIcon key={m.frame_id} app={m.app} domain={m.domain} />
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{first.title}</span>
              <span className="block truncate text-xs text-muted-foreground">{Array.from(new Set(group.map(m => m.domain || m.app))).join(" · ")}</span>
            </span>
            <time className="text-xs text-muted-foreground" dateTime={first.timestamp}>{stamp(first.timestamp)}</time>
          </button>
          {open && <div className="ml-5 border-l pl-1">{group.map(momentButton)}</div>}
        </div>;
      })}
    </section>}
    {!!list.recent.length && <section>
      <h3 className={label}>{ui("Recent windows & tabs")}</h3>
      {list.recent.map(momentButton)}
    </section>}
  </div>;
}
