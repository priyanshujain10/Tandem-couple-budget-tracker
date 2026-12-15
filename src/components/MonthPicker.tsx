"use client";

import { addMonths, currentMonth, monthLabel } from "@/lib/format";
import { useStore } from "@/lib/store";
import { Icon } from "./ui";

export function MonthPicker() {
  const { month, setMonth } = useStore();
  const atNow = month >= currentMonth();
  const btn = "hit flex h-9 w-9 items-center justify-center rounded-full border-2 border-ink bg-white active:scale-90 disabled:opacity-30";
  return (
    <div className="flex items-center justify-between">
      <button className={btn} aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))}>
        <Icon name="left" size={18} />
      </button>
      <button
        onClick={() => setMonth(currentMonth())}
        className="min-h-11 px-2 font-display text-xl font-semibold"
        aria-label="Jump to this month"
      >
        {monthLabel(month)}
      </button>
      <button className={btn} aria-label="Next month" disabled={atNow} onClick={() => setMonth(addMonths(month, 1))}>
        <Icon name="right" size={18} />
      </button>
    </div>
  );
}
