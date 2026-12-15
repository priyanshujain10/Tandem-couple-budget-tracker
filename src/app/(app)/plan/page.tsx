"use client";

import { useMemo, useState } from "react";
import { Bar, Ring } from "@/components/charts";
import { MonthPicker } from "@/components/MonthPicker";
import { Avatar, Empty, Icon, Segmented, Sheet, colorName, useMoney } from "@/components/ui";
import { actualByCategory, expenseBudgets, goalProgress, inMonth, monthsUntil } from "@/lib/calc";
import { GOAL_EMOJIS, GROUPS, categoriesIn, type Category, type Group } from "@/lib/categories";
import { currencySymbol, pct, shortDate } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { Budget, Goal } from "@/lib/types";

export default function PlanPage() {
  const [tab, setTab] = useState<"budgets" | "goals">("budgets");
  return (
    <>
      <Segmented
        label="Plan section"
        value={tab}
        onChange={setTab}
        options={[
          { value: "budgets", label: "🎯 Budgets" },
          { value: "goals", label: "🏝️ Goals" },
        ]}
      />
      {tab === "budgets" ? <Budgets /> : <Goals />}
    </>
  );
}

function Budgets() {
  const { txns, budgets, month, space, saveBudget, deleteBudget, notify } = useStore();
  const fmt = useMoney();
  const actual = useMemo(() => actualByCategory(inMonth(txns, month)), [txns, month]);
  const byCat = useMemo(() => new Map(budgets.map((b) => [b.category, b])), [budgets]);
  const [open, setOpen] = useState<Set<string>>(() => new Set(GROUPS.filter((g) => categoriesIn(g.id).some((c) => byCat.has(c.id))).map((g) => g.id)));
  const [editing, setEditing] = useState<Category | null>(null);

  const spendBudget = expenseBudgets(budgets);
  const totalBudget = spendBudget.reduce((s, b) => s + b.amount, 0);
  const totalSpent = spendBudget.reduce((s, b) => s + (actual.get(b.category) ?? 0), 0);

  const toggle = (id: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <>
      <MonthPicker />

      <section className="card p-4">
        <div className="flex items-center gap-4">
          <Ring pct={totalBudget ? totalSpent / totalBudget : 0} size={86} stroke={11} color={totalSpent > totalBudget ? "var(--coral)" : "var(--accent)"}>
            <span className="num text-lg font-semibold">{totalBudget ? pct((totalSpent / totalBudget) * 100) : "–"}</span>
          </Ring>
          <div className="flex-1">
            <p className="label">{space === "shared" ? "Our" : "My"} monthly budget</p>
            <p className="num text-3xl leading-tight font-semibold">{fmt(totalBudget)}</p>
            <p className="text-sm font-bold text-muted">
              {totalBudget
                ? totalSpent <= totalBudget
                  ? `${fmt(totalBudget - totalSpent)} still free`
                  : `${fmt(totalSpent - totalBudget)} over`
                : "Tap a category to set one"}
            </p>
          </div>
        </div>
      </section>

      {GROUPS.map((g) => (
        <GroupBlock
          key={g.id}
          group={g}
          open={open.has(g.id)}
          onToggle={() => toggle(g.id)}
          byCat={byCat}
          actual={actual}
          onEdit={setEditing}
        />
      ))}

      <BudgetSheet
        category={editing}
        existing={editing ? byCat.get(editing.id) : undefined}
        onClose={() => setEditing(null)}
        onSave={async (amount) => {
          if (!editing) return false;
          const ex = byCat.get(editing.id);
          const ok =
            amount <= 0
              ? ex
                ? await deleteBudget(ex.id)
                : true
              : await saveBudget({ id: ex?.id, scope: space, category: editing.id, amount });
          if (!ok) return false;
          notify(amount <= 0 ? "Budget removed" : "Budget saved ✨");
          setEditing(null);
          return true;
        }}
      />
    </>
  );
}

function GroupBlock({
  group,
  open,
  onToggle,
  byCat,
  actual,
  onEdit,
}: {
  group: Group;
  open: boolean;
  onToggle: () => void;
  byCat: Map<string, Budget>;
  actual: Map<string, number>;
  onEdit: (c: Category) => void;
}) {
  const fmt = useMoney();
  const cats = categoriesIn(group.id);
  const budget = cats.reduce((s, c) => s + (byCat.get(c.id)?.amount ?? 0), 0);
  const spent = cats.reduce((s, c) => s + (byCat.get(c.id) ? (actual.get(c.id) ?? 0) : 0), 0);
  const word = group.kind === "income" ? "expected" : group.kind === "saving" ? "target" : "budget";

  return (
    <section className="card overflow-hidden">
      <button onClick={onToggle} className="flex w-full items-center gap-3 p-3.5 text-left" aria-expanded={open}>
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl border-2 border-ink text-xl" style={{ background: group.color }}>
          {group.emoji}
        </span>
        <span className="flex-1">
          <span className="block font-display text-lg leading-tight font-semibold">{group.name}</span>
          <span className="text-xs font-bold text-muted">
            {budget > 0 ? `${fmt(spent, { compact: true })} of ${fmt(budget, { compact: true })} ${word}` : `no ${word} yet`}
          </span>
        </span>
        <Icon name="down" size={20} className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <ul className="divide-y-2 divide-ink/10 border-t-2 border-ink bg-cream/60">
          {cats.map((c) => {
            const b = byCat.get(c.id);
            const a = actual.get(c.id) ?? 0;
            return (
              <li key={c.id}>
                <button onClick={() => onEdit(c)} className="block w-full space-y-1.5 px-4 py-3 text-left active:bg-ink/5">
                  <span className="flex items-center justify-between text-sm font-bold">
                    <span>
                      {c.emoji} {c.name}
                    </span>
                    <span className={b && a > b.amount && c.kind === "expense" ? "text-coral-text" : "text-muted"}>
                      {b ? `${fmt(a, { compact: true })} / ${fmt(b.amount, { compact: true })}` : a > 0 ? `${fmt(a, { compact: true })} · set budget` : "set budget"}
                    </span>
                  </span>
                  {b && <Bar ratio={a / b.amount} color={group.color} height={8} />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function BudgetSheet({
  category,
  existing,
  onClose,
  onSave,
}: {
  category: Category | null;
  existing?: Budget;
  onClose: () => void;
  onSave: (amount: number) => Promise<boolean>;
}) {
  return (
    <Sheet open={!!category} onClose={onClose} title={category ? `${category.emoji} ${category.name}` : ""}>
      {category && <BudgetForm key={category.id} existing={existing} onSave={onSave} />}
    </Sheet>
  );
}

function BudgetForm({ existing, onSave }: { existing?: Budget; onSave: (n: number) => Promise<boolean> }) {
  const { currency } = useStore();
  const [v, setV] = useState(existing ? String(existing.amount) : "");
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-4 pb-3">
      <p className="text-sm text-muted">Monthly amount. It repeats every month until you change it.</p>
      <div className="flex items-center gap-2">
        <span className="num text-2xl text-muted">{currencySymbol(currency)}</span>
        <input
          className="field num text-2xl"
          inputMode="decimal"
          aria-label="Monthly budget amount"
          autoFocus
          placeholder="0"
          value={v}
          onChange={(e) => setV(e.target.value.replace(/[^0-9.]/g, ""))}
        />
      </div>
      <div className="flex gap-2">
        {existing && (
          <button
            className="btn btn-light"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              if (!(await onSave(0))) setBusy(false);
            }}
          >
            Remove
          </button>
        )}
        <button
          className="btn flex-1"
          disabled={busy || !(Number(v) > 0)}
          onClick={async () => {
            setBusy(true);
            if (!(await onSave(Number(v)))) setBusy(false);
          }}
        >
          Save budget
        </button>
      </div>
    </div>
  );
}

function Goals() {
  const { goals, allTxns, month, openAdd, space } = useStore();
  const fmt = useMoney();
  const [editing, setEditing] = useState<Goal | "new" | null>(null);

  return (
    <>
      {goals.length === 0 ? (
        <div className="card">
          <Empty
            emoji="🏝️"
            title="Dream a little"
            hint={space === "shared" ? "A trip, a sofa, a rainy-day cushion. Give your savings a name." : "Something just for you. Name it and start stashing."}
            action={
              <button className="btn" onClick={() => setEditing("new")}>
                <Icon name="plus" size={18} /> New goal
              </button>
            }
          />
        </div>
      ) : (
        <>
          {goals.map((g) => (
            <GoalCard key={g.id} goal={g} txns={allTxns} month={month} onEdit={() => setEditing(g)} onAdd={() => openAdd({ kind: "saving", goalId: g.id, scope: g.scope })} fmt={fmt} />
          ))}
          <button className="btn btn-light w-full" onClick={() => setEditing("new")}>
            <Icon name="plus" size={18} /> New goal
          </button>
        </>
      )}
      <GoalSheet target={editing} onClose={() => setEditing(null)} />
    </>
  );
}

function GoalCard({
  goal,
  txns,
  month,
  onEdit,
  onAdd,
  fmt,
}: {
  goal: Goal;
  txns: ReturnType<typeof useStore>["allTxns"];
  month: string;
  onEdit: () => void;
  onAdd: () => void;
  fmt: (n: number, o?: { compact?: boolean }) => string;
}) {
  const { members } = useStore();
  const { saved, ratio, contributions } = goalProgress(goal, txns);
  const left = Math.max(0, goal.target - saved);
  const mo = monthsUntil(goal.due_on, month);
  const perMonth = mo !== null && mo > 0 ? left / mo : null;
  const done = ratio >= 1;
  const byUser = new Map<string, number>();
  for (const t of contributions) byUser.set(t.user_id, (byUser.get(t.user_id) ?? 0) + t.amount);

  return (
    <section className="card pop-in p-4">
      <div className="flex items-center gap-4">
        <Ring pct={ratio} size={84} stroke={11} color={goal.color}>
          <span className="text-3xl">{done ? "🎉" : goal.emoji}</span>
        </Ring>
        <button onClick={onEdit} className="min-w-0 flex-1 text-left">
          <p className="truncate font-display text-xl leading-tight font-semibold">{goal.name}</p>
          <p className="num text-2xl leading-tight font-semibold">
            {fmt(saved, { compact: true })}
            <span className="text-base text-muted"> / {fmt(goal.target, { compact: true })}</span>
          </p>
          <p className="text-xs font-bold text-muted">
            {done
              ? "Goal reached!"
              : goal.due_on
                ? `${fmt(left, { compact: true })} to go · by ${shortDate(goal.due_on)} ${goal.due_on.slice(0, 4)}${perMonth ? ` · ~${fmt(perMonth, { compact: true })}/mo` : ""}`
                : `${fmt(left, { compact: true })} to go · ${pct(ratio * 100)} there`}
          </p>
        </button>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <div className="flex -space-x-1.5">
          {goal.scope === "shared" &&
            members
              .filter((m) => byUser.has(m.id))
              .map((m) => (
                <span key={m.id} className="flex items-center gap-1 pr-2 text-xs font-bold">
                  <Avatar profile={m} size={22} />
                  {fmt(byUser.get(m.id)!, { compact: true })}
                </span>
              ))}
        </div>
        <button className="btn btn-sm" style={{ background: goal.color, color: "var(--ink)" }} onClick={onAdd}>
          <Icon name="plus" size={16} /> Add money
        </button>
      </div>
    </section>
  );
}

const GOAL_COLORS = ["#3AA8FF", "#FF4D8D", "#8B5CF6", "#16C784", "#FF8A3D", "#FFC531"];

function GoalSheet({ target, onClose }: { target: Goal | "new" | null; onClose: () => void }) {
  return (
    <Sheet open={!!target} onClose={onClose} title={target === "new" ? "New goal" : "Edit goal"}>
      {target && <GoalForm key={target === "new" ? "new" : target.id} goal={target === "new" ? null : target} onClose={onClose} />}
    </Sheet>
  );
}

function GoalForm({ goal, onClose }: { goal: Goal | null; onClose: () => void }) {
  const { space, saveGoal, deleteGoal, currency, notify } = useStore();
  const [name, setName] = useState(goal?.name ?? "");
  const [emoji, setEmoji] = useState(goal?.emoji ?? "🏖️");
  const [color, setColor] = useState(goal?.color ?? GOAL_COLORS[0]);
  const [tgt, setTgt] = useState(goal ? String(goal.target) : "");
  const [due, setDue] = useState(goal?.due_on ?? "");
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);

  return (
    <div className="space-y-4 pb-3">
      <input className="field" aria-label="Goal name" placeholder="What are we saving for?" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
      <div className="flex flex-wrap gap-2">
        {GOAL_EMOJIS.map((e) => (
          <button
            key={e}
            onClick={() => setEmoji(e)}
            aria-pressed={emoji === e}
            aria-label={`Icon ${e}`}
            className={`flex h-11 w-11 items-center justify-center rounded-2xl border-2 border-ink text-2xl ${emoji === e ? "bg-sun shadow-[2px_2px_0_var(--ink)]" : "bg-white"}`}
          >
            {e}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        {GOAL_COLORS.map((c) => (
          <button
            key={c}
            aria-label={colorName(c)}
            aria-pressed={color === c}
            onClick={() => setColor(c)}
            className="hit h-9 w-9 rounded-full border-2 border-ink"
            style={{ background: c, boxShadow: color === c ? "0 0 0 3px var(--cream), 0 0 0 5px var(--ink)" : undefined }}
          />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <p className="label mb-1">Target ({currencySymbol(currency)})</p>
          <input className="field" inputMode="decimal" aria-label="Goal target" placeholder="80000" value={tgt} onChange={(e) => setTgt(e.target.value.replace(/[^0-9.]/g, ""))} />
        </div>
        <div>
          <p className="label mb-1">By (optional)</p>
          <input className="field" type="date" aria-label="Goal due date" value={due} onChange={(e) => setDue(e.target.value)} />
        </div>
      </div>
      <div className="flex gap-2">
        {goal && (
          <button
            aria-label={sure ? "Confirm delete goal" : "Delete goal"}
            className="btn btn-light text-coral-text!"
            onClick={async () => {
              if (!sure) return setSure(true);
              if (await deleteGoal(goal.id)) {
                notify("Goal removed");
                onClose();
              }
            }}
          >
            <Icon name="trash" size={16} />
            {sure ? "Sure?" : ""}
          </button>
        )}
        <button
          className="btn flex-1"
          disabled={busy || !name.trim() || !(Number(tgt) > 0)}
          onClick={async () => {
            setBusy(true);
            const ok = await saveGoal({ id: goal?.id, scope: goal?.scope ?? space, name: name.trim(), emoji, color, target: Number(tgt), due_on: due || null });
            if (!ok) return setBusy(false);
            notify(goal ? "Goal updated" : "Goal created 🎯");
            onClose();
          }}
        >
          {goal ? "Save" : "Create goal"}
        </button>
      </div>
    </div>
  );
}
