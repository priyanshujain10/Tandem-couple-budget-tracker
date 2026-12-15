"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { categoriesIn, categoriesOfKind, getCategory, groupsOfKind, groupOf } from "@/lib/categories";
import { currencySymbol, localeOf, todayStr } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { Kind, Scope, Split } from "@/lib/types";
import { Avatar, Icon, Segmented, Sheet } from "./ui";

const KIND_STYLE: Record<Kind, { label: string; color: string; verb: string }> = {
  expense: { label: "💸 Spent", color: "var(--accent)", verb: "Add" },
  income: { label: "💰 Earned", color: "var(--mint)", verb: "Add" },
  saving: { label: "🐷 Saved", color: "var(--lime)", verb: "Stash" },
};

function pretty(raw: string, locale: string) {
  if (!raw) return "0";
  const [int, dec] = raw.split(".");
  const grouped = Number(int || "0").toLocaleString(locale);
  return dec === undefined ? grouped : `${grouped}.${dec}`;
}

function pressKey(cur: string, key: string) {
  if (key === "del") return cur.slice(0, -1);
  if (key === ".") return cur.includes(".") ? cur : (cur || "0") + ".";
  if (cur.includes(".") && cur.split(".")[1].length >= 2) return cur;
  if (cur.replace(".", "").length >= 9) return cur;
  if (cur === "0") return key;
  return cur + key;
}

export function AddSheet() {
  const { addPreset, closeAdd } = useStore();
  return (
    <Sheet open={!!addPreset} onClose={closeAdd} tall title={addPreset?.txn ? "Edit entry" : "New entry"}>
      <AddForm />
    </Sheet>
  );
}

function AddForm() {
  const { addPreset, closeAdd, space, me, partner, members, allGoals, allTxns, currency, saveTxn, deleteTxn, notify } = useStore();
  const editing = addPreset?.txn;
  const [kind, setKind] = useState<Kind>(editing?.kind ?? addPreset?.kind ?? "expense");
  const [scope, setScope] = useState<Scope>(editing?.scope ?? addPreset?.scope ?? space);
  const [amount, setAmount] = useState(editing ? String(editing.amount) : "");
  const [category, setCategory] = useState(editing?.category ?? (addPreset?.goalId ? "short_goal" : ""));
  const [groupId, setGroupId] = useState(editing ? groupOf(editing.category).id : "food");
  const [note, setNote] = useState(editing?.note ?? "");
  const [date, setDate] = useState(editing?.occurred_on ?? todayStr());
  const [paidBy, setPaidBy] = useState(editing?.user_id ?? me?.id ?? "");
  const [split, setSplit] = useState<Split>(editing?.split ?? "equal");
  const [goalId, setGoalId] = useState<string | null>(editing?.goal_id ?? addPreset?.goalId ?? null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const press = useCallback((k: string) => setAmount((a) => pressKey(a, k)), []);

  const gone = !!editing && !allTxns.some((t) => t.id === editing.id);
  useEffect(() => {
    if (!gone) return;
    notify("This entry was deleted");
    closeAdd();
  }, [gone, notify, closeAdd]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA") return;
      if (/^[0-9]$/.test(e.key) || e.key === ".") press(e.key);
      else if (e.key === "Backspace") press("del");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press]);

  const goals = useMemo(() => allGoals.filter((g) => g.scope === scope), [allGoals, scope]);
  const cats = kind === "expense" ? categoriesIn(groupId) : categoriesOfKind(kind);
  const value = Number(amount) || 0;
  const shared = scope === "shared";
  const payer = members.find((m) => m.id === paidBy) ?? me;
  const other = members.find((m) => m.id !== paidBy);
  const canSave = value > 0 && !!category && !busy;
  const accent = KIND_STYLE[kind].color;

  const switchKind = (k: Kind) => {
    setKind(k);
    setCategory("");
    setGoalId(null);
    if (k === "expense") setGroupId("food");
  };

  const switchScope = (s: Scope) => {
    setScope(s);
    setGoalId(null);
    if (s === "personal" && me) setPaidBy(me.id);
  };

  const save = async () => {
    if (!canSave || !me) return;
    setBusy(true);
    const ok = await saveTxn({
      id: editing?.id,
      scope,
      user_id: shared ? paidBy : me.id,
      kind: getCategory(category).kind,
      amount: value,
      category,
      note: note.trim(),
      occurred_on: date,
      split: shared && kind === "expense" ? split : "equal",
      goal_id: kind === "saving" ? goalId : null,
    });
    setBusy(false);
    if (ok) {
      notify(editing ? "Updated ✨" : kind === "expense" ? "Logged 💸" : kind === "income" ? "Cha-ching 💰" : "Stashed 🐷");
      closeAdd();
    }
  };

  const remove = async () => {
    if (!editing) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setBusy(true);
    const ok = await deleteTxn(editing.id);
    setBusy(false);
    if (ok) {
      notify("Deleted");
      closeAdd();
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pb-3">
        <Segmented
          label="Type"
          value={kind}
          onChange={switchKind}
          options={(Object.keys(KIND_STYLE) as Kind[]).map((k) => ({ value: k, label: KIND_STYLE[k].label }))}
        />

        <Segmented
          label="Space"
          value={scope}
          onChange={switchScope}
          options={[
            { value: "shared", label: "💞 Us" },
            { value: "personal", label: "🔒 Me" },
          ]}
        />

        <div>
          <p className="label mb-2">Category</p>
          {kind === "expense" && (
            <div className="no-scrollbar -mx-5 mb-3 flex gap-2 overflow-x-auto px-5">
              {groupsOfKind("expense").map((g) => (
                <button key={g.id} className="chip" aria-pressed={g.id === groupId} onClick={() => setGroupId(g.id)}>
                  <span>{g.emoji}</span>
                  {g.name}
                </button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-3 gap-2">
            {cats.map((c) => {
              const on = c.id === category;
              return (
                <button
                  key={c.id}
                  onClick={() => setCategory(c.id)}
                  className="card-flat flex flex-col items-center gap-1 px-1 py-2.5 text-center text-[0.72rem] leading-tight font-bold transition-transform active:scale-95"
                  style={on ? { background: accent, boxShadow: "3px 3px 0 var(--ink)", color: kind === "expense" ? "white" : "var(--ink)" } : undefined}
                >
                  <span className="text-2xl">{c.emoji}</span>
                  {c.name}
                </button>
              );
            })}
          </div>
        </div>

        {kind === "saving" && goals.length > 0 && (
          <div>
            <p className="label mb-2">Towards a goal?</p>
            <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
              <button className="chip" aria-pressed={goalId === null} onClick={() => setGoalId(null)}>
                No goal
              </button>
              {goals.map((g) => (
                <button key={g.id} className="chip" aria-pressed={goalId === g.id} onClick={() => setGoalId(g.id)}>
                  {g.emoji} {g.name}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-[1fr_auto] gap-2">
          <input
            className="field"
            aria-label="Note"
            placeholder="Note (optional)"
            value={note}
            maxLength={80}
            onChange={(e) => setNote(e.target.value)}
          />
          <input className="field w-auto" type="date" value={date} max={todayStr()} aria-label="Date" onChange={(e) => e.target.value && setDate(e.target.value)} />
        </div>

        {shared && kind === "expense" && partner && (
          <div className="space-y-3">
            <div>
              <p className="label mb-2">Paid by</p>
              <div className="flex gap-2">
                {members.map((m) => (
                  <button key={m.id} className="chip" aria-pressed={paidBy === m.id} onClick={() => setPaidBy(m.id)}>
                    <Avatar profile={m} size={22} ring={false} />
                    {m.id === me?.id ? "Me" : m.display_name}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="label mb-2">Split</p>
              <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
                <button className="chip" aria-pressed={split === "equal"} onClick={() => setSplit("equal")}>
                  ⚖️ 50 / 50
                </button>
                <button className="chip" aria-pressed={split === "payer"} onClick={() => setSplit("payer")}>
                  🙋 Just {payer?.id === me?.id ? "me" : payer?.display_name}
                </button>
                <button className="chip" aria-pressed={split === "other"} onClick={() => setSplit("other")}>
                  🎁 All {other?.id === me?.id ? "me" : other?.display_name}
                </button>
              </div>
            </div>
          </div>
        )}

        {editing && (
          <button onClick={remove} className="btn btn-sm btn-light w-full text-coral-text!">
            <Icon name="trash" size={16} />
            {confirmDelete ? "Tap again to delete" : "Delete entry"}
          </button>
        )}
      </div>

      <div className="-mx-5 border-t-2 border-ink bg-white px-5 pt-3 pb-[max(env(safe-area-inset-bottom),0.25rem)]">
        <div className="mb-2 flex items-baseline justify-center gap-1">
          <span className="num text-2xl text-muted">{currencySymbol(currency)}</span>
          <span className={`num text-5xl [@media(max-height:680px)]:text-4xl font-semibold ${value ? "" : "text-ink/30"}`}>{pretty(amount, localeOf(currency))}</span>
        </div>
        <div className="grid grid-cols-[1fr_1fr_1fr_4.2rem] grid-rows-4 gap-2">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "del"].map((k) => (
            <button
              key={k}
              onClick={() => press(k)}
              aria-label={k === "del" ? "Backspace" : k}
              className="num flex h-11 items-center justify-center rounded-2xl border-2 border-ink bg-cream text-xl font-semibold active:translate-y-0.5 active:bg-sun"
            >
              {k === "del" ? <Icon name="backspace" size={22} /> : k}
            </button>
          ))}
          <button
            onClick={save}
            disabled={!canSave}
            className="btn col-start-4 row-span-4 row-start-1 flex-col !rounded-2xl !px-1 text-sm"
            style={{ background: accent, color: kind === "expense" ? "white" : "var(--ink)" }}
          >
            <Icon name="check" size={26} />
            {KIND_STYLE[kind].verb}
          </button>
        </div>
      </div>
    </div>
  );
}
