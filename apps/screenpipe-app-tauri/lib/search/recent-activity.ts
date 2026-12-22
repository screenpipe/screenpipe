// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com

import { extractDomain } from "@/components/rewind/timeline/favicon-utils";

// Bound the scan *before* filtering, including on machines with no focused frames.
// SQLite's single MAX selects the accompanying timestamp from the same frame.
export const RECENT_ACTIVITY_SQL = `
  WITH recent_frames AS (
    SELECT id, timestamp, focused, substr(app_name,1,80) AS app,
           substr(window_name,1,180) AS title, substr(browser_url,1,320) AS browser_url
    FROM frames ORDER BY id DESC LIMIT 2048
  )
  SELECT MAX(id) AS frame_id, timestamp, app, title, browser_url
  FROM recent_frames
  WHERE focused = 1 AND app <> '' AND title <> ''
    AND timestamp >= date('now','-7 days')
  GROUP BY app, title, substr(timestamp,1,16)
  ORDER BY timestamp DESC LIMIT 512`;

export type ActivityMoment = { frame_id: number; timestamp: string; app: string; title: string; domain?: string };
export type ActivityList = { groups: ActivityMoment[][]; recent: ActivityMoment[] };

const ignored = new Set("the and for with from this that your you new tab home chat chrome google github slack microsoft notion calendar gmail inbox zoom app search untitled edit page https www com".split(" "));
const words = (value: string): string[] => value.toLowerCase().match(/[\p{L}][\p{L}\d]{2,}|\d+\.\d+|#\d+/gu) ?? [];
const fiveMinutes = 300_000;

export function groupActivity(rows: (ActivityMoment & { browser_url?: string | null })[]): ActivityList {
  const windows = new Map<string, { moment: ActivityMoment; times: number[]; terms: Set<string> }>();
  const frequency = new Map<string, number>();
  for (const row of rows) {
    if (!row || typeof row.app !== "string" || typeof row.title !== "string" ||
        typeof row.timestamp !== "string" || !Number.isSafeInteger(row.frame_id) || row.frame_id <= 0) continue;
    const time = Date.parse(row.timestamp);
    const app = row.app.trim();
    const title = row.title.replace(/ [-–—] (Google Chrome|Mozilla Firefox|Safari|Microsoft Edge)$/i, "").trim();
    if (!Number.isFinite(time) || !app || !title || /^screenpipe(-app)?$/i.test(app) ||
        /^(new tab|untitled|about:blank|unknown|\?)$/i.test(title) || title.toLowerCase() === app.toLowerCase()) continue;
    const key = app + "\n" + title;
    const existing = windows.get(key);
    if (existing) {
      existing.times.push(time);
      continue;
    }
    const appTerms = new Set(words(app));
    const terms = new Set(words(title).filter(term => !ignored.has(term) && !appTerms.has(term)));
    for (const term of terms) frequency.set(term, (frequency.get(term) ?? 0) + 1);
    const moment: ActivityMoment = { frame_id: row.frame_id, timestamp: row.timestamp, app, title };
    if (typeof row.browser_url === "string" && row.browser_url) {
      const domain = extractDomain(row.browser_url);
      if (domain) moment.domain = domain;
    }
    windows.set(key, { moment, times: [time], terms });
  }

  // Input is newest first. Compare distinct titles through rare words only.
  const items = [...windows.values()];
  const index = new Map<string, number[]>();
  const links = items.map(() => new Set<number>());
  items.forEach(({ terms, times, moment }, i) => {
    const matches = new Map<number, number>();
    for (const term of terms) {
      if ((frequency.get(term) ?? 0) > 12) continue;
      const previous = index.get(term) ?? [];
      for (const j of previous) matches.set(j, (matches.get(j) ?? 0) + 1);
      previous.push(i);
      index.set(term, previous);
    }
    for (const [j, count] of matches) {
      const other = items[j];
      if (count < 2 || other.moment.app === moment.app) continue;
      // Require a shared subject, not just two version/issue numbers.
      if (![...terms].some(term => /^\p{L}/u.test(term) && other.terms.has(term))) continue;
      let b = 0;
      for (const a of times) {
        while (b < other.times.length && other.times[b] > a + fiveMinutes) b++;
        if (b === other.times.length) break;
        if (Math.abs(other.times[b] - a) <= fiveMinutes) {
          links[i].add(j);
          links[j].add(i);
          break;
        }
      }
    }
  });

  // One anchor per group prevents weak chains joining unrelated projects.
  const used = new Set<number>();
  const groups: ActivityMoment[][] = [];
  const anchors = items.map((_, i) => i).sort((a,b) => links[b].size - links[a].size);
  for (const i of anchors) {
    if (used.has(i)) continue;
    const members = [i, ...[...links[i]].filter(j => !used.has(j)).slice(0, 4)].sort((a,b) => a-b);
    if (members.length < 2) continue;
    members.forEach(j => used.add(j));
    groups.push(members.map(j => items[j].moment));
  }
  groups.sort((a,b) => Date.parse(b[0].timestamp) - Date.parse(a[0].timestamp));
  return {
    groups: groups.slice(0, 3),
    recent: items.filter((_,i) => !used.has(i)).slice(0, 3).map(item => item.moment),
  };
}
