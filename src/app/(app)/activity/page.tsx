"use client";

import { useMemo, useState } from "react";
import { MonthPicker } from "@/components/MonthPicker";
import { TxnRow } from "@/components/TxnRow";
import { Empty, Icon, useMoney } from "@/components/ui";
import { inMonth } from "@/lib/calc";
import { getCategory } from "@/lib/categories";
import { dayLabel } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { Kind } from "@/lib/types";

const FILTERS: { value: Kind | "all"; label: string }[] = [
  { value: "all", label: "Everything" },
  { value: "expense", label: "💸 Spent" },
  { value: "income", label: "💰 Earned" },
  { value: "saving", label: "🐷 Saved" },
];

export default function ActivityPage() {
  const { txns, month, space, members, me, openAdd } = useStore();
  const fmt = useMoney();
  const [kind, setKind] = useState<Kind | "all">("all");
  const [who, setWho] = useState<string>("all");
  const [q, setQ] = useState("");

  const days = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = inMonth(txns, month)
      .filter((t) => kind === "all" || t.kind === kind)
      .filter((t) => space !== "shared" || who === "all" || t.user_id === who)
      .filter(
        (t) =>
          !needle ||
          t.note.toLowerCase().includes(needle) ||
          getCategory(t.category).name.toLowerCase().includes(needle) ||
          String(t.amount).includes(needle),
      )
      .sort((a, b) => b.occurred_on.localeCompare(a.occurred_on) || b.created_at.localeCompare(a.created_at));
    const map = new Map<string, typeof list>();
    for (const t of list) map.set(t.occurred_on, [...(map.get(t.occurred_on) ?? []), t]);
    return [...map.entries()];
  }, [txns, month, space, kind, who, q]);

  return (
    <>
      <MonthPicker />

      <div className="relative">
        <Icon name="search" size={18} className="absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
        <input
          className="field pl-10"
          aria-label="Search entries"
          placeholder="Search notes, categories, amounts"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>

      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
        {FILTERS.map((f) => (
          <button key={f.value} className="chip" aria-pressed={kind === f.value} onClick={() => setKind(f.value)}>
            {f.label}
          </button>
        ))}
        {space === "shared" && members.length > 1 && (
          <>
            <span className="mx-1 w-0.5 shrink-0 bg-ink/20" />
            <button className="chip" aria-pressed={who === "all"} onClick={() => setWho("all")}>
              Both
            </button>
            {members.map((m) => (
              <button key={m.id} className="chip" aria-pressed={who === m.id} onClick={() => setWho(m.id)}>
                {m.emoji} {m.id === me?.id ? "Me" : m.display_name}
              </button>
            ))}
          </>
        )}
      </div>

      {days.length === 0 ? (
        <div className="card">
          <Empty
            emoji="🔍"
            title="Nothing found"
            hint="Try another month or clear the filters."
            action={
              <button className="btn btn-sm" onClick={() => openAdd({ scope: space })}>
                Add entry
              </button>
            }
          />
        </div>
      ) : (
        days.map(([date, list]) => {
          const spent = list.filter((t) => t.kind === "expense").reduce((s, t) => s + t.amount, 0);
          return (
            <section key={date}>
              <div className="mb-1.5 flex items-baseline justify-between px-1">
                <h3 className="font-display text-base font-semibold">{dayLabel(date)}</h3>
                {spent > 0 && <span className="text-xs font-bold text-muted">spent {fmt(spent)}</span>}
              </div>
              <div className="card divide-y-2 divide-ink/10 px-3 py-0.5">
                {list.map((t) => (
                  <TxnRow key={t.id} txn={t} />
                ))}
              </div>
            </section>
          );
        })
      )}
    </>
  );
}
