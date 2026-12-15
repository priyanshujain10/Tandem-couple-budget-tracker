"use client";

import { useMemo, useState } from "react";
import { BarChart, PaceChart } from "@/components/charts";
import { MonthPicker } from "@/components/MonthPicker";
import { Avatar, Empty, SectionTitle, onColor, useMoney } from "@/components/ui";
import {
  costShare,
  dailySpend,
  expenseBudgets,
  inMonth,
  spendByCategory,
  spendByPayer,
  totalsOf,
  trend,
  weekdaySpend,
} from "@/lib/calc";
import { colorOf, getCategory } from "@/lib/categories";
import { addMonths, currentMonth, daysInMonth, monthLabel, pct, todayStr } from "@/lib/format";
import { useStore } from "@/lib/store";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];
const WEEKDAYS_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export default function StatsPage() {
  const { txns, budgets, month, space, members, me } = useStore();
  const fmt = useMoney();
  const [activeMonth, setActiveMonth] = useState<number | null>(null);

  const monthTxns = useMemo(() => inMonth(txns, month), [txns, month]);
  const prevTxns = useMemo(() => inMonth(txns, addMonths(month, -1)), [txns, month]);
  const totals = totalsOf(monthTxns);
  const months = useMemo(() => trend(txns, month, 6), [txns, month]);
  const daily = useMemo(() => dailySpend(txns, month), [txns, month]);
  const weekdays = useMemo(() => weekdaySpend(monthTxns), [monthTxns]);
  const cats = useMemo(() => [...spendByCategory(monthTxns).entries()].sort((a, b) => b[1] - a[1]), [monthTxns]);
  const prevCats = useMemo(() => spendByCategory(prevTxns), [prevTxns]);
  const payers = useMemo(() => spendByPayer(monthTxns), [monthTxns]);
  const shares = useMemo(() => costShare(monthTxns, members.map((m) => m.id)), [monthTxns, members]);

  const isNow = month === currentMonth();
  const todayIdx = isNow ? Number(todayStr().slice(8, 10)) - 1 : daysInMonth(month) - 1;
  const budgetTotal = expenseBudgets(budgets).reduce((s, b) => s + b.amount, 0);
  const topMax = cats[0]?.[1] ?? 1;
  const act = activeMonth !== null ? months[activeMonth] : months[months.length - 1];
  const bestDay = daily.indexOf(Math.max(...daily));
  const cumTotal = daily.slice(0, todayIdx + 1).reduce((s, v) => s + v, 0);
  const spendDays = daily.filter((v) => v > 0).length;
  const avgDay = spendDays ? totals.expense / (isNow ? todayIdx + 1 : daysInMonth(month)) : 0;

  if (txns.length === 0)
    return (
      <div className="card">
        <Empty emoji="📊" title="Graphs need data" hint="Add a few entries and this page turns into a dashboard." />
      </div>
    );

  return (
    <>
      <MonthPicker />

      <section>
        <SectionTitle>Last 6 months</SectionTitle>
        <div className="card p-4">
          <div className="mb-2 flex items-center justify-between">
            <p className="font-display text-lg font-semibold">{monthLabel(act.ym, { short: true })}</p>
            <div className="flex gap-3 text-sm font-bold">
              <span className="text-mint-text">+{fmt(act.income, { compact: true })}</span>
              <span className="text-accent-text">−{fmt(act.expense, { compact: true })}</span>
              <span className="text-lime-text">🐷{fmt(act.saving, { compact: true })}</span>
            </div>
          </div>
          <BarChart
            label={`Earned, spent and saved over the last 6 months. ${months.map((m) => `${monthLabel(m.ym, { short: true, year: false })}: earned ${fmt(m.income)}, spent ${fmt(m.expense)}, saved ${fmt(m.saving)}`).join(". ")}`}
            groups={months.map((m) => ({ label: monthLabel(m.ym, { short: true, year: false }), values: [m.income, m.expense, m.saving] }))}
            colors={["var(--mint)", "var(--accent)", "var(--lime)"]}
            active={activeMonth}
            onActive={setActiveMonth}
          />
          <div className="mt-2 flex justify-center gap-4 text-xs font-bold text-muted">
            <Dot color="var(--mint)" label="Earned" />
            <Dot color="var(--accent)" label="Spent" />
            <Dot color="var(--lime)" label="Saved" />
          </div>
        </div>
      </section>

      <section>
        <SectionTitle>{budgetTotal > 0 ? "Pace vs budget" : "Running total"}</SectionTitle>
        <div className="card p-4">
          <PaceChart label={`Running total of spending in ${monthLabel(month)}: ${fmt(cumTotal)} so far${budgetTotal ? ` against a ${fmt(budgetTotal)} budget` : ""}`} values={daily} limit={budgetTotal || undefined} color="var(--accent)" todayIndex={todayIdx} />
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Mini label="Avg per day" value={fmt(Math.round(avgDay), { compact: true })} />
            <Mini label="Biggest day" value={daily[bestDay] > 0 ? `${bestDay + 1} ${monthLabel(month, { short: true, year: false })} · ${fmt(daily[bestDay], { compact: true })}` : "–"} />
          </div>
        </div>
      </section>

      <section>
        <SectionTitle>Daily spend</SectionTitle>
        <div className="card p-4">
          <BarChart
            label={`Spending per day in ${monthLabel(month)}. Biggest day: ${daily[bestDay] > 0 ? `${bestDay + 1}, ${fmt(daily[bestDay])}` : "none"}`}
            groups={daily.map((v, i) => ({ label: String(i + 1), values: [v] }))}
            colors={["var(--accent)"]}
            height={130}
            labelEvery={5}
          />
        </div>
      </section>

      <section>
        <SectionTitle>Top spots</SectionTitle>
        <div className="card space-y-3 p-4">
          {cats.length === 0 && <p className="text-sm text-muted">No spending this month.</p>}
          {cats.slice(0, 6).map(([id, v]) => {
            const c = getCategory(id);
            const prev = prevCats.get(id) ?? 0;
            const delta = prev > 0 ? ((v - prev) / prev) * 100 : null;
            return (
              <div key={id}>
                <div className="mb-1 flex items-center justify-between text-sm font-bold">
                  <span>
                    {c.emoji} {c.name}
                  </span>
                  <span className="flex items-center gap-2">
                    {delta !== null && Math.abs(delta) >= 1 && (
                      <span className={`text-xs ${delta > 0 ? "text-coral-text" : "text-mint-text"}`}>
                        {delta > 0 ? "▲" : "▼"} {pct(Math.abs(delta))}
                      </span>
                    )}
                    <span className="num text-base font-semibold">{fmt(v)}</span>
                  </span>
                </div>
                <div className="h-3.5 overflow-hidden rounded-full border-2 border-ink bg-white">
                  <div className="grow-x h-full rounded-full" style={{ width: `${(v / topMax) * 100}%`, background: colorOf(id) }} />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <SectionTitle>Which day hurts</SectionTitle>
        <div className="card p-4">
          <BarChart
            label={`Spending by weekday: ${weekdays.map((v, i) => `${WEEKDAYS_LONG[i]} ${fmt(v)}`).join(", ")}`}
            groups={weekdays.map((v, i) => ({ label: WEEKDAYS[i], values: [v] }))}
            colors={["var(--sun)"]}
            height={120}
          />
          <p className="mt-1 text-center text-sm font-bold text-muted">
            {weekdays.some((v) => v > 0)
              ? `${["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"][weekdays.indexOf(Math.max(...weekdays))]} are your priciest`
              : "No spending yet"}
          </p>
        </div>
      </section>

      {space === "shared" && members.length > 1 && totals.expense > 0 && (
        <section>
          <SectionTitle>Who pays what</SectionTitle>
          <div className="card space-y-4 p-4">
            <SplitBar
              title="Paid upfront"
              data={members.map((m) => ({ m, v: payers.get(m.id) ?? 0 }))}
              me={me?.id}
              fmt={fmt}
            />
            <SplitBar
              title="Actual share after splits"
              data={members.map((m) => ({ m, v: shares.get(m.id) ?? 0 }))}
              me={me?.id}
              fmt={fmt}
            />
          </div>
        </section>
      )}
    </>
  );
}

function Dot({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="h-3 w-3 rounded border-2 border-ink" style={{ background: color }} />
      {label}
    </span>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border-2 border-ink bg-cream px-3 py-2">
      <p className="label">{label}</p>
      <p className="num text-base font-semibold">{value}</p>
    </div>
  );
}

function SplitBar({
  title,
  data,
  me,
  fmt,
}: {
  title: string;
  data: { m: { id: string; display_name: string; emoji: string; color: string }; v: number }[];
  me?: string;
  fmt: (n: number) => string;
}) {
  const total = data.reduce((s, d) => s + d.v, 0) || 1;
  return (
    <div>
      <p className="label mb-2">{title}</p>
      <div className="flex h-9 overflow-hidden rounded-full border-2 border-ink">
        {data.map((d) => (
          <div
            key={d.m.id}
            className="grow-x flex items-center justify-center text-sm font-extrabold"
            style={{ width: `${(d.v / total) * 100}%`, background: d.m.color, color: onColor(d.m.color), minWidth: d.v > 0 ? 28 : 0 }}
          >
            {d.v / total > 0.14 ? pct((d.v / total) * 100) : ""}
          </div>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap justify-between gap-x-3 gap-y-2">
        {data.map((d) => (
          <div key={d.m.id} className="flex min-w-0 items-center gap-2">
            <Avatar profile={d.m} size={26} />
            <div className="leading-tight">
              <p className="text-xs font-bold text-muted">{d.m.id === me ? "You" : d.m.display_name}</p>
              <p className="num text-base font-semibold whitespace-nowrap">{fmt(d.v)}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
