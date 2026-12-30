// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
"use client";

import { useRef, useState } from "react";
import { format, parseISO, subDays } from "date-fns";
import { CalendarDays, ChevronDown, X } from "lucide-react";
import { useGT } from "gt-react";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useUiLocale } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

export function SearchDateFilter({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (date: string | null) => void;
}) {
  const ui = useGT();
  const locale = useUiLocale();
  const picked = useRef(false);
  const [open, setOpen] = useState(false);
  const today = new Date();
  const selected = value ? parseISO(value) : undefined;
  const shortcuts = [
    { label: ui("Today"), day: today },
    { label: ui("Yesterday"), day: subDays(today, 1) },
  ];
  const label =
    shortcuts.find(({ day }) => format(day, "yyyy-MM-dd") === value)?.label ??
    (selected
      ? selected.toLocaleDateString(locale, {
          month: "short",
          day: "numeric",
          year:
            selected.getFullYear() === today.getFullYear()
              ? undefined
              : "numeric",
        })
      : ui("Any date"));

  function choose(day?: Date) {
    setOpen(false);
    const next = day ? format(day, "yyyy-MM-dd") : null;
    if (next !== value) {
      picked.current = open;
      onChange(next);
    }
  }

  return (
    <div
      data-search-date
      className={cn(
        "ml-auto flex h-8 shrink-0 items-center rounded-lg text-xs transition-colors",
        value
          ? "bg-muted text-foreground"
          : "text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={ui("Filter by date") + ", " + label}
            className="flex h-full items-center gap-1.5 rounded-lg px-2.5 font-medium focus-visible:ring-1 focus-visible:ring-ring data-[state=open]:bg-muted"
          >
            <CalendarDays size={14} />
            {label}
            {!value && <ChevronDown size={12} />}
          </button>
        </PopoverTrigger>
        <PopoverContent
          data-search-date
          align="end"
          sideOffset={8}
          onCloseAutoFocus={(event) => {
            // Selecting a day returns focus to the query for the next search.
            if (picked.current) event.preventDefault();
            picked.current = false;
          }}
          collisionPadding={8}
          aria-label={ui("Filter by date")}
          className="z-[100] w-auto max-h-[var(--radix-popover-content-available-height)] overflow-y-auto overscroll-contain rounded-xl p-0 shadow-lg"
          onKeyDown={(event) => event.stopPropagation()}
        >
          <Calendar
            mode="single"
            initialFocus
            selected={selected}
            defaultMonth={selected ?? today}
            onSelect={choose}
            disabled={{ after: today }}
            toMonth={today}
            showOutsideDays={false}
            formatters={{
              formatCaption: (day) =>
                day.toLocaleDateString(locale, {
                  month: "long",
                  year: "numeric",
                }),
              formatWeekdayName: (day) =>
                day.toLocaleDateString(locale, { weekday: "short" }),
            }}
            classNames={{
              month: "space-y-3",
              caption: "relative flex h-8 items-center justify-center",
              nav_button:
                "grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30",
              head_cell:
                "w-9 truncate text-center text-[11px] font-medium text-muted-foreground",
              row: "mt-1 flex",
              cell: "size-9 p-0 text-center",
              day: "size-9 rounded-lg text-[13px] tabular-nums hover:bg-muted focus-visible:outline focus-visible:outline-1 focus-visible:outline-ring",
              day_today: "font-semibold underline underline-offset-4",
              day_selected:
                "bg-foreground text-background hover:bg-foreground no-underline",
              day_disabled:
                "pointer-events-none text-muted-foreground opacity-35",
            }}
          />
          <div className="flex items-center justify-between border-t px-2 py-1.5">
            {shortcuts.map(({ label, day }) => (
              <button
                type="button"
                key={label}
                onClick={() => choose(day)}
                className="rounded-md px-2 py-1.5 text-xs font-medium hover:bg-muted"
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => choose()}
              className="rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              {ui("Any date")}
            </button>
          </div>
        </PopoverContent>
      </Popover>
      {value && (
        <button
          type="button"
          aria-label={ui("Clear date filter")}
          onClick={() => choose()}
          className="mr-1 grid size-6 place-items-center rounded-md text-muted-foreground hover:bg-background hover:text-foreground"
        >
          <X size={13} />
        </button>
      )}
    </div>
  );
}
