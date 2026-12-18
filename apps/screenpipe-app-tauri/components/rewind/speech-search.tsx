// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
"use client";

import { useEffect, useState } from "react";
import { useGT } from "gt-react";
import { localFetch } from "@/lib/api";
import { useUiLocale } from "@/lib/i18n/provider";

type Speech = { timestamp: string; transcription: string; speaker_name?: string; speaker?: { name?: string } | null; device_type?: string };
type Page = { rows: Speech[]; more: boolean; loading: boolean; error: boolean };
const size = 30;

export function SpeechSearch({ query, date, navigate }: {
  query: string;
  date: string | null;
  navigate: (timestamp: string) => void;
}) {
  const ui = useGT();
  const locale = useUiLocale();
  const [offset, setOffset] = useState(0);
  const [retry, setRetry] = useState(0);
  const [page, setPage] = useState<Page>({ rows: [], more: false, loading: true, error: false });
  useEffect(() => {
    if (query.length < 3) return;
    const controller = new AbortController();
    let disposed = false;
    const params = new URLSearchParams({ content_type: "audio", q: query, limit: String(size), offset: String(offset) });
    if (date) {
      params.set("start_time", new Date(date + "T00:00:00").toISOString());
      params.set("end_time", new Date(date + "T23:59:59.999").toISOString());
    }
    setPage(previous => ({ ...previous, loading: true, error: false }));
    const timer = setTimeout(async () => {
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const response = await localFetch(`/search?${params}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("search unavailable");
        const { data } = await response.json();
        if (controller.signal.aborted) return;
        const rows = data.map((item: { content: Speech }) => item.content)
          .filter((row: Speech) => row?.transcription && Number.isFinite(Date.parse(row.timestamp)));
        setPage(previous => ({
          rows: offset ? [...previous.rows, ...rows] : rows,
          more: data.length === size, loading: false, error: false,
        }));
      } catch {
        if (!disposed) setPage(previous => ({ ...previous, loading: false, error: true }));
      } finally {
        clearTimeout(timeout);
      }
    }, offset ? 0 : 250);
    return () => { disposed = true; controller.abort(); clearTimeout(timer); };
  }, [query, date, offset, retry]);

  if (query.length < 3) return <p className="p-5 text-sm">{ui("Enter at least three characters to search speech.")}</p>;
  return (
    <div className="divide-y text-sm" aria-busy={page.loading}>
      {page.rows.map((row, i) => (
        <button type="button" key={row.timestamp + i} onClick={() => navigate(row.timestamp)}
          className="block w-full space-y-1 rounded-md p-3 text-left hover:bg-muted focus-visible:bg-muted">
          <span className="block text-xs text-muted-foreground">
            {row.speaker_name || row.speaker?.name || (row.device_type === "input" ? ui("You") : ui("Speaker"))} · {new Date(row.timestamp).toLocaleString(locale)}
          </span>
          <span className="line-clamp-3">{row.transcription}</span>
        </button>
      ))}
      {page.loading ? <p role="status" className="p-4">{ui("Searching speech…")}</p>
        : page.error ? <button className="p-4 underline" onClick={() => setRetry(value => value + 1)}>{ui("Speech search failed. Try again")}</button>
        : page.more ? <button className="w-full p-3 underline" onClick={() => setOffset(offset + size)}>{ui("Load more")}</button>
        : !page.rows.length && <p role="status" className="p-5 text-muted-foreground">{ui("No matching speech. Try another phrase or date.")}</p>}
    </div>
  );
}
