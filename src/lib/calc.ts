import { GROUPS, getCategory, groupOf } from "./categories";
import { addMonths, daysInMonth, monthOf, weekdayOf } from "./format";
import type { Budget, Goal, Settlement, Txn } from "./types";

export interface Totals {
  income: number;
  expense: number;
  saving: number;
  cashLeft: number;
  savingsRate: number | null;
}

export const inMonth = (txns: Txn[], ym: string) => txns.filter((t) => monthOf(t.occurred_on) === ym);

export function totalsOf(txns: Txn[]): Totals {
  let income = 0;
  let expense = 0;
  let saving = 0;
  for (const t of txns) {
    if (t.kind === "income") income += t.amount;
    else if (t.kind === "expense") expense += t.amount;
    else saving += t.amount;
  }
  return {
    income,
    expense,
    saving,
    cashLeft: income - expense - saving,
    savingsRate: income > 0 ? (saving / income) * 100 : null,
  };
}

export function spendByCategory(txns: Txn[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of txns) if (t.kind === "expense") m.set(t.category, (m.get(t.category) ?? 0) + t.amount);
  return m;
}

/** Totals per category regardless of kind (used for budgets on income/saving lines too). */
export function actualByCategory(txns: Txn[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of txns) m.set(t.category, (m.get(t.category) ?? 0) + t.amount);
  return m;
}

export function spendByGroup(txns: Txn[]) {
  const m = new Map<string, number>();
  for (const t of txns) {
    if (t.kind !== "expense") continue;
    const g = groupOf(t.category).id;
    m.set(g, (m.get(g) ?? 0) + t.amount);
  }
  return GROUPS.filter((g) => m.has(g.id))
    .map((g) => ({ group: g, value: m.get(g.id)! }))
    .sort((a, b) => b.value - a.value);
}

export function dailySpend(txns: Txn[], ym: string): number[] {
  const out = Array<number>(daysInMonth(ym)).fill(0);
  for (const t of txns) {
    if (t.kind !== "expense" || monthOf(t.occurred_on) !== ym) continue;
    out[Number(t.occurred_on.slice(8, 10)) - 1] += t.amount;
  }
  return out;
}

export function weekdaySpend(txns: Txn[]): number[] {
  const out = Array<number>(7).fill(0);
  for (const t of txns) if (t.kind === "expense") out[weekdayOf(t.occurred_on)] += t.amount;
  return out;
}

export function trend(txns: Txn[], ym: string, months = 6) {
  const keys = Array.from({ length: months }, (_, i) => addMonths(ym, i - (months - 1)));
  const rows = new Map(keys.map((k) => [k, { ym: k, income: 0, expense: 0, saving: 0 }]));
  for (const t of txns) {
    const r = rows.get(monthOf(t.occurred_on));
    if (r) r[t.kind] += t.amount;
  }
  return keys.map((k) => rows.get(k)!);
}

export function spendByPayer(txns: Txn[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of txns) if (t.kind === "expense") m.set(t.user_id, (m.get(t.user_id) ?? 0) + t.amount);
  return m;
}

/**
 * Positive = partner owes `me`, negative = `me` owes partner.
 * Only shared expenses are split; settlements move the balance back to zero.
 */
export function balance(sharedTxns: Txn[], settlements: Settlement[], me: string): number {
  let c = 0;
  for (const t of sharedTxns) {
    if (t.scope !== "shared" || t.kind !== "expense" || t.split === "payer") continue;
    const owed = partnerOwesCents(t);
    c += t.user_id === me ? owed : -owed;
  }
  for (const s of settlements) c += s.from_user === me ? toCents(s.amount) : -toCents(s.amount);
  return c / 100;
}

const toCents = (amount: number) => Math.round(amount * 100);

/** What the non-payer owes for one shared expense, in whole cents (an odd cent goes to the non-payer, so both partners agree). */
function partnerOwesCents(t: Txn): number {
  const c = toCents(t.amount);
  if (t.split === "payer") return 0;
  return t.split === "equal" ? Math.ceil(c / 2) : c;
}

/** Each partner's actual share of the shared spend, after splits. With no partner yet, the payer bears all of it. */
export function costShare(txns: Txn[], memberIds: string[]): Map<string, number> {
  const cents = new Map(memberIds.map((id) => [id, 0]));
  for (const t of txns) {
    if (t.kind !== "expense" || t.scope !== "shared") continue;
    const other = memberIds.find((id) => id !== t.user_id);
    const theirs = other ? partnerOwesCents(t) : 0;
    cents.set(t.user_id, (cents.get(t.user_id) ?? 0) + toCents(t.amount) - theirs);
    if (other) cents.set(other, (cents.get(other) ?? 0) + theirs);
  }
  return new Map([...cents].map(([id, c]) => [id, c / 100]));
}

export interface BudgetRow {
  budget: Budget;
  actual: number;
  ratio: number;
}

export function budgetRows(budgets: Budget[], actual: Map<string, number>): BudgetRow[] {
  return budgets
    .filter((b) => b.amount > 0)
    .map((b) => {
      const a = actual.get(b.category) ?? 0;
      return { budget: b, actual: a, ratio: a / b.amount };
    });
}

export const expenseBudgets = (budgets: Budget[]) =>
  budgets.filter((b) => getCategory(b.category).kind === "expense");

export function goalProgress(goal: Goal, txns: Txn[]) {
  const mine = txns.filter((t) => t.goal_id === goal.id);
  const saved = mine.reduce((s, t) => s + t.amount, 0);
  return { saved, ratio: goal.target > 0 ? saved / goal.target : 0, contributions: mine };
}

export function monthsUntil(dateStr: string | null, fromYm: string): number | null {
  if (!dateStr) return null;
  const [y, m] = dateStr.split("-").map(Number);
  const [fy, fm] = fromYm.split("-").map(Number);
  return (y - fy) * 12 + (m - fm);
}
