"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Bar, Donut, Ring } from "@/components/charts";
import { MonthPicker } from "@/components/MonthPicker";
import { TxnRow } from "@/components/TxnRow";
import { Avatar, Empty, Icon, SectionTitle, Sheet, useMoney } from "@/components/ui";
import { balance, budgetRows, expenseBudgets, inMonth, spendByCategory, spendByGroup, totalsOf } from "@/lib/calc";
import { categoriesIn, getCategory, groupOf } from "@/lib/categories";
import { monthLabel, pct, todayStr } from "@/lib/format";
import { useStore } from "@/lib/store";

/** Shrinks long money strings so they stay inside their card on narrow screens. */
function bigText(s: string, normal: string, small = false) {
  const n = s.length;
  if (n <= (small ? 9 : 8)) return normal;
  if (n <= (small ? 12 : 10)) return small ? "text-xl" : "text-[2.4rem]";
  if (n <= (small ? 15 : 13)) return small ? "text-lg" : "text-[1.9rem]";
  return small ? "text-base" : "text-[1.5rem]";
}

export default function HomePage() {
  const { txns, budgets, month, space, openAdd } = useStore();
  const fmt = useMoney();
  const [selected, setSelected] = useState<string | null>(null);

  const monthTxns = useMemo(() => inMonth(txns, month), [txns, month]);
  const totals = useMemo(() => totalsOf(monthTxns), [monthTxns]);
  const groups = useMemo(() => spendByGroup(monthTxns), [monthTxns]);
  const bySpend = useMemo(() => spendByCategory(monthTxns), [monthTxns]);
  const recent = useMemo(
    () =>
      [...monthTxns]
        .sort((a, b) => b.occurred_on.localeCompare(a.occurred_on) || b.created_at.localeCompare(a.created_at))
        .slice(0, 5),
    [monthTxns],
  );

  const expBudgets = expenseBudgets(budgets);
  const budgetTotal = expBudgets.reduce((s, b) => s + b.amount, 0);
  const budgetSpent = expBudgets.reduce((s, b) => s + (bySpend.get(b.category) ?? 0), 0);
  const watch = budgetRows(expBudgets, bySpend)
    .sort((a, b) => b.ratio - a.ratio)
    .slice(0, 6);

  const total = totals.expense;
  const sel = groups.find((g) => g.group.id === selected);
  const isNow = month === todayStr().slice(0, 7);

  if (monthTxns.length === 0) {
    return (
      <>
        <MonthPicker />
        <div className="card">
          <Empty
            emoji={space === "shared" ? "💞" : "🦄"}
            title={isNow ? "A fresh month!" : "Nothing here"}
            hint={
              space === "shared"
                ? "Log your first shared entry and watch the colours fill in."
                : "Your private tracker. Your partner can't see anything in here."
            }
            action={
              <button className="btn" onClick={() => openAdd({ scope: space })}>
                <Icon name="plus" size={18} /> Add entry
              </button>
            }
          />
        </div>
      </>
    );
  }

  return (
    <>
      <MonthPicker />

      <section className="card pop-in overflow-hidden bg-accent! text-white">
        <div className="p-5 pb-4">
          <p className="text-xs font-extrabold tracking-wider uppercase">
            {space === "shared" ? "We spent" : "I spent"} · {monthLabel(month, { year: false })}
          </p>
          <p className={`num leading-tight font-semibold ${bigText(fmt(total), "text-[3.2rem]")}`}>{fmt(total)}</p>
          {budgetTotal > 0 ? (
            <div className="mt-2 space-y-1.5">
              <Bar ratio={budgetSpent / budgetTotal} color="var(--sun)" />
              <p className="text-sm font-bold">
                {budgetSpent <= budgetTotal
                  ? `${fmt(budgetTotal - budgetSpent)} left of ${fmt(budgetTotal, { compact: true })} budget`
                  : `${fmt(budgetSpent - budgetTotal)} over the ${fmt(budgetTotal, { compact: true })} budget`}
              </p>
            </div>
          ) : (
            <Link href="/plan" className="mt-1 inline-flex min-h-11 items-center text-sm font-bold underline decoration-2 underline-offset-4">
              Set a budget to see your pace →
            </Link>
          )}
        </div>
        <div className="grid grid-cols-3 gap-2 border-t-2 border-ink bg-white/95 p-3 text-ink">
          <Tile label="Earned" value={fmt(totals.income, { compact: true })} color="var(--mint)" />
          <Tile label="Saved" value={fmt(totals.saving, { compact: true })} color="var(--lime)" />
          <Tile
            label="Cash left"
            value={fmt(totals.cashLeft, { compact: true })}
            color={totals.cashLeft < 0 ? "var(--coral)" : "var(--sun)"}
          />
        </div>
        {totals.savingsRate !== null && totals.savingsRate > 0 && (
          <div className="border-t-2 border-ink bg-sun px-4 py-2 text-center text-sm font-extrabold text-ink">
            🐷 You stashed {pct(totals.savingsRate)} of what came in
          </div>
        )}
      </section>

      {space === "shared" && <SettleUp />}

      <section>
        <SectionTitle>Where it went</SectionTitle>
        <div className="card p-4">
          {groups.length === 0 ? (
            <Empty emoji="🎈" title="No spending yet" hint="Nothing spent this month. Impressive." />
          ) : (
            <>
              <Donut
                slices={groups.map((g) => ({ id: g.group.id, label: g.group.name, value: g.value, color: g.group.color }))}
                selected={selected}
                onSelect={setSelected}
              >
                <span className="text-3xl">{sel ? sel.group.emoji : "🧾"}</span>
                <span className="num text-2xl leading-none font-semibold">{fmt(sel ? sel.value : total, { compact: true })}</span>
                <span className="mt-0.5 text-xs font-bold text-muted">{sel ? sel.group.name : "total spent"}</span>
              </Donut>
              <ul className="mt-4 space-y-1">
                {groups.map(({ group, value }) => (
                  <li key={group.id}>
                    <button
                      onClick={() => setSelected(selected === group.id ? null : group.id)}
                      className="flex min-h-11 w-full items-center gap-3 rounded-xl px-1 py-1.5 text-left active:bg-ink/5"
                    >
                      <span className="h-4 w-4 shrink-0 rounded-md border-2 border-ink" style={{ background: group.color }} />
                      <span className="flex-1 text-[0.95rem] font-bold">
                        {group.emoji} {group.name}
                      </span>
                      <span className="text-xs font-bold text-muted">{pct((value / total) * 100)}</span>
                      <span className="num min-w-20 text-right text-base font-semibold whitespace-nowrap">{fmt(value)}</span>
                    </button>
                    {selected === group.id && (
                      <ul className="pop-in mt-1 mb-2 ml-7 space-y-1 border-l-2 border-ink/20 pl-3">
                        {categoriesIn(group.id)
                          .filter((c) => bySpend.has(c.id))
                          .sort((a, b) => bySpend.get(b.id)! - bySpend.get(a.id)!)
                          .map((c) => (
                            <li key={c.id} className="flex justify-between text-sm font-medium">
                              <span>
                                {c.emoji} {c.name}
                              </span>
                              <span className="num font-semibold">{fmt(bySpend.get(c.id)!)}</span>
                            </li>
                          ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </section>

      {watch.length > 0 && (
        <section>
          <SectionTitle
            right={
              <Link href="/plan" className="inline-flex min-h-11 items-center text-sm font-bold text-accent-text">
                All budgets
              </Link>
            }
          >
            Budget watch
          </SectionTitle>
          <div role="region" aria-label="Budget watch" tabIndex={0} className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-2">
            {watch.map(({ budget, actual, ratio }) => {
              const cat = getCategory(budget.category);
              const color = ratio > 1 ? "var(--coral)" : groupOf(budget.category).color;
              return (
                <div key={budget.id} className="card-flat flex w-36 shrink-0 flex-col items-center gap-1 p-3 text-center">
                  <Ring pct={ratio} size={72} stroke={9} color={color}>
                    <span className="text-2xl">{cat.emoji}</span>
                  </Ring>
                  <p className="mt-1 text-sm leading-tight font-bold">{cat.name}</p>
                  <p className={`text-xs font-bold ${ratio > 1 ? "text-coral-text" : "text-muted"}`}>
                    {fmt(actual, { compact: true })} / {fmt(budget.amount, { compact: true })}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section>
        <SectionTitle
          right={
            <Link href="/activity" className="inline-flex min-h-11 items-center text-sm font-bold text-accent-text">
              See all
            </Link>
          }
        >
          Latest
        </SectionTitle>
        <div className="card divide-y-2 divide-ink/10 px-3 py-1">
          {recent.map((t) => (
            <TxnRow key={t.id} txn={t} showDate />
          ))}
        </div>
      </section>
    </>
  );
}

function Tile({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="rounded-2xl border-2 border-ink px-2 py-2 text-center" style={{ background: color }}>
      <p className="text-[0.65rem] font-extrabold tracking-wide uppercase opacity-80">{label}</p>
      <p className={`num leading-tight font-semibold whitespace-nowrap ${value.length > 7 ? "text-[0.95rem]" : "text-lg"}`}>{value}</p>
    </div>
  );
}

function SettleUp() {
  const { allTxns, settlements, me, partner, saveSettlement, notify } = useStore();
  const fmt = useMoney();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const shared = useMemo(() => allTxns.filter((t) => t.scope === "shared"), [allTxns]);
  if (!me || !partner) return null;
  const b = balance(shared, settlements, me.id);
  const square = Math.abs(b) < 0.005;
  const partnerOwes = b > 0;

  const settle = async () => {
    setBusy(true);
    const ok = await saveSettlement({
      from_user: partnerOwes ? partner.id : me.id,
      to_user: partnerOwes ? me.id : partner.id,
      amount: Math.abs(b),
      settled_on: todayStr(),
    });
    setBusy(false);
    if (!ok) return;
    setOpen(false);
    notify("All square 🤝");
  };

  if (square)
    return (
      <div className="card-flat flex items-center justify-center gap-2 bg-white px-4 py-2.5 text-sm font-bold">
        🤝 All square with {partner.display_name}
      </div>
    );

  return (
    <>
      <section className="card flex items-center gap-3 bg-sun! p-4">
        <div className="flex -space-x-2">
          <Avatar profile={partnerOwes ? partner : me} size={44} />
          <Avatar profile={partnerOwes ? me : partner} size={44} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm leading-tight font-bold">
            {partnerOwes ? `${partner.display_name} owes you` : `You owe ${partner.display_name}`}
          </p>
          <p className={`num leading-tight font-semibold ${bigText(fmt(Math.abs(b)), "text-2xl", true)}`}>{fmt(Math.abs(b))}</p>
        </div>
        <button className="btn btn-sm btn-light shrink-0" onClick={() => setOpen(true)}>
          Settle up
        </button>
      </section>
      <Sheet open={open} onClose={() => setOpen(false)} title="Settle up">
        <div className="space-y-4 pb-2 text-center">
          <p className="text-6xl">🤝</p>
          <p className="text-base font-semibold">
            {partnerOwes
              ? `${partner.display_name} pays you back ${fmt(Math.abs(b))}`
              : `You pay ${partner.display_name} ${fmt(Math.abs(b))}`}
          </p>
          <p className="text-sm text-muted">This zeroes the balance. Your shared spending stays untouched.</p>
          <button className="btn w-full" disabled={busy} onClick={settle}>
            Mark as settled
          </button>
        </div>
      </Sheet>
    </>
  );
}
