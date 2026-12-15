import { describe, expect, it } from "vitest";
import {
  actualByCategory,
  balance,
  budgetRows,
  costShare,
  dailySpend,
  expenseBudgets,
  goalProgress,
  inMonth,
  monthsUntil,
  spendByCategory,
  spendByGroup,
  spendByPayer,
  totalsOf,
  trend,
  weekdaySpend,
} from "./calc";
import { CATEGORIES } from "./categories";
import type { Budget, Goal, Kind, Settlement, Split, Txn } from "./types";

const A = "user-a";
const B = "user-b";

let n = 0;
const txn = (o: Partial<Txn> = {}): Txn => ({
  id: `t${++n}`,
  couple_id: "c",
  scope: "shared",
  user_id: A,
  kind: "expense",
  amount: 100,
  category: "groceries",
  note: "",
  occurred_on: "2026-03-10",
  split: "equal",
  goal_id: null,
  created_at: "2026-03-10T00:00:00Z",
  ...o,
});
const settle = (from: string, to: string, amount: number): Settlement => ({
  id: `s${++n}`,
  couple_id: "c",
  from_user: from,
  to_user: to,
  amount,
  settled_on: "2026-03-31",
  created_at: "2026-03-31T00:00:00Z",
});

function prng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** random cents-precision amounts, incl. odd cents */
function randomTxns(rnd: () => number, count: number, opts: { shared?: boolean } = {}): Txn[] {
  const kinds: Kind[] = ["expense", "expense", "expense", "income", "saving"];
  const splits: Split[] = ["equal", "payer", "other"];
  return Array.from({ length: count }, () => {
    const cat = CATEGORIES[Math.floor(rnd() * CATEGORIES.length)];
    return txn({
      scope: opts.shared === false ? "personal" : rnd() < 0.9 ? "shared" : "personal",
      user_id: rnd() < 0.5 ? A : B,
      kind: kinds[Math.floor(rnd() * kinds.length)],
      amount: Math.round(rnd() * 500000 + 1) / 100,
      category: cat.id,
      split: splits[Math.floor(rnd() * 3)],
      occurred_on: `2026-0${1 + Math.floor(rnd() * 6)}-${String(1 + Math.floor(rnd() * 28)).padStart(2, "0")}`,
    });
  });
}

const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);
const cents = (x: number) => Math.round(x * 100);

describe("totalsOf", () => {
  it("empty list is all zeros with null rate", () => {
    expect(totalsOf([])).toEqual({ income: 0, expense: 0, saving: 0, cashLeft: 0, savingsRate: null });
  });
  it("cash left = income - expense - saving; rate = saving/income", () => {
    const t = totalsOf([
      txn({ kind: "income", amount: 1000 }),
      txn({ kind: "expense", amount: 300 }),
      txn({ kind: "saving", amount: 200 }),
    ]);
    expect(t).toMatchObject({ income: 1000, expense: 300, saving: 200, cashLeft: 500 });
    expect(t.savingsRate).toBeCloseTo(20, 10);
  });
  it("income = 0 -> savingsRate null (never NaN/Infinity), cash left negative", () => {
    const t = totalsOf([txn({ kind: "expense", amount: 50 }), txn({ kind: "saving", amount: 25 })]);
    expect(t.savingsRate).toBeNull();
    expect(t.cashLeft).toBe(-75);
  });
  it("saving greater than income gives a rate over 100 (not clamped) and negative cash left", () => {
    const t = totalsOf([txn({ kind: "income", amount: 100 }), txn({ kind: "saving", amount: 150 })]);
    expect(t.savingsRate).toBe(150);
    expect(t.cashLeft).toBe(-50);
  });
  it("savings goals contributions (saving kind) are deducted from cash left exactly once", () => {
    const t = totalsOf([
      txn({ kind: "income", amount: 1000 }),
      txn({ kind: "saving", amount: 400, goal_id: "g1" }),
    ]);
    expect(t.cashLeft).toBe(600);
  });
  it("very large and tiny amounts", () => {
    const t = totalsOf([txn({ kind: "income", amount: 9_999_999_999.99 }), txn({ kind: "expense", amount: 0.01 })]);
    expect(cents(t.cashLeft)).toBe(999999999998);
  });
});

describe("inMonth / spendByCategory / actualByCategory", () => {
  const list = [
    txn({ occurred_on: "2026-03-01", amount: 10, category: "groceries" }),
    txn({ occurred_on: "2026-03-31", amount: 20, category: "groceries" }),
    txn({ occurred_on: "2026-04-01", amount: 40, category: "groceries" }),
    txn({ occurred_on: "2026-02-28", amount: 80, category: "groceries" }),
    txn({ occurred_on: "2026-03-05", kind: "income", amount: 500, category: "salary" }),
    txn({ occurred_on: "2026-03-06", kind: "saving", amount: 70, category: "invest" }),
  ];
  it("inMonth uses inclusive month boundaries", () => {
    expect(inMonth(list, "2026-03").map((t) => t.occurred_on).sort()).toEqual([
      "2026-03-01",
      "2026-03-05",
      "2026-03-06",
      "2026-03-31",
    ]);
  });
  it("spendByCategory counts only expenses", () => {
    const m = spendByCategory(inMonth(list, "2026-03"));
    expect(m.get("groceries")).toBe(30);
    expect(m.has("salary")).toBe(false);
    expect(m.has("invest")).toBe(false);
  });
  it("actualByCategory counts every kind", () => {
    const m = actualByCategory(inMonth(list, "2026-03"));
    expect(m.get("salary")).toBe(500);
    expect(m.get("invest")).toBe(70);
    expect(m.get("groceries")).toBe(30);
  });
});

describe("spendByGroup", () => {
  it("sorts by value desc and skips non-expense / empty groups", () => {
    const r = spendByGroup([
      txn({ category: "rent", amount: 500 }),
      txn({ category: "groceries", amount: 700 }),
      txn({ category: "dining", amount: 100 }),
      txn({ kind: "income", category: "salary", amount: 9999 }),
      txn({ kind: "saving", category: "invest", amount: 9999 }),
    ]);
    expect(r.map((x) => [x.group.id, x.value])).toEqual([
      ["food", 800],
      ["housing", 500],
    ]);
  });
  it("unknown category falls back into a real group (so totals still add up)", () => {
    const r = spendByGroup([txn({ category: "nope", amount: 12 })]);
    expect(sum(r.map((x) => x.value))).toBe(12);
  });
  it("property: group totals sum to total expense (500 random sets)", () => {
    const rnd = prng(11);
    for (let i = 0; i < 500; i++) {
      const ts = randomTxns(rnd, 1 + Math.floor(rnd() * 25));
      const byGroup = sum(spendByGroup(ts).map((g) => cents(g.value)));
      expect(byGroup).toBe(cents(totalsOf(ts).expense));
      expect(sum([...spendByCategory(ts).values()].map(cents))).toBe(cents(totalsOf(ts).expense));
    }
  });
});

describe("dailySpend / weekdaySpend / spendByPayer", () => {
  it("dailySpend length matches the month, including leap February", () => {
    expect(dailySpend([], "2024-02")).toHaveLength(29);
    expect(dailySpend([], "2025-02")).toHaveLength(28);
    expect(dailySpend([], "2026-12")).toHaveLength(31);
  });
  it("dailySpend buckets by day and ignores other months and non-expenses", () => {
    const d = dailySpend(
      [
        txn({ occurred_on: "2026-03-01", amount: 5 }),
        txn({ occurred_on: "2026-03-01", amount: 7 }),
        txn({ occurred_on: "2026-03-31", amount: 9 }),
        txn({ occurred_on: "2026-04-01", amount: 99 }),
        txn({ occurred_on: "2026-03-02", amount: 99, kind: "income" }),
      ],
      "2026-03",
    );
    expect(d[0]).toBe(12);
    expect(d[30]).toBe(9);
    expect(sum(d)).toBe(21);
  });
  it("weekdaySpend: 2026-03-08 is a Sunday (index 0), 2026-03-14 a Saturday (6)", () => {
    const w = weekdaySpend([
      txn({ occurred_on: "2026-03-08", amount: 1 }),
      txn({ occurred_on: "2026-03-14", amount: 2 }),
      txn({ occurred_on: "2026-03-09", amount: 4 }),
      txn({ occurred_on: "2026-03-09", amount: 4, kind: "income" }),
    ]);
    expect(w).toEqual([1, 4, 0, 0, 0, 0, 2]);
  });
  it("spendByPayer sums expenses per user", () => {
    const m = spendByPayer([
      txn({ user_id: A, amount: 10 }),
      txn({ user_id: B, amount: 5 }),
      txn({ user_id: A, amount: 1 }),
      txn({ user_id: A, kind: "income", amount: 1000 }),
    ]);
    expect(m.get(A)).toBe(11);
    expect(m.get(B)).toBe(5);
  });
});

describe("trend", () => {
  it("returns `months` consecutive keys ending at ym, zero filled, across a year boundary", () => {
    const r = trend([], "2026-02", 6);
    expect(r.map((x) => x.ym)).toEqual(["2025-09", "2025-10", "2025-11", "2025-12", "2026-01", "2026-02"]);
    expect(r.every((x) => x.income === 0 && x.expense === 0 && x.saving === 0)).toBe(true);
  });
  it("buckets by kind and ignores months outside the window", () => {
    const r = trend(
      [
        txn({ occurred_on: "2026-03-01", amount: 10 }),
        txn({ occurred_on: "2026-03-02", kind: "income", amount: 100 }),
        txn({ occurred_on: "2026-02-28", kind: "saving", amount: 7 }),
        txn({ occurred_on: "2025-09-30", amount: 999 }),
        txn({ occurred_on: "2026-04-01", amount: 999 }),
      ],
      "2026-03",
      3,
    );
    expect(r).toEqual([
      { ym: "2026-01", income: 0, expense: 0, saving: 0 },
      { ym: "2026-02", income: 0, expense: 0, saving: 7 },
      { ym: "2026-03", income: 100, expense: 10, saving: 0 },
    ]);
  });
});

describe("balance", () => {
  it("equal split: payer is owed half", () => {
    expect(balance([txn({ user_id: A, amount: 100 })], [], A)).toBe(50);
    expect(balance([txn({ user_id: A, amount: 100 })], [], B)).toBe(-50);
  });
  it("payer split: nobody owes anything", () => {
    expect(balance([txn({ user_id: A, amount: 100, split: "payer" })], [], A)).toBe(0);
  });
  it("other split: partner owes the full amount", () => {
    expect(balance([txn({ user_id: A, amount: 80, split: "other" })], [], A)).toBe(80);
    expect(balance([txn({ user_id: A, amount: 80, split: "other" })], [], B)).toBe(-80);
  });
  it("ignores personal rows and non-expense shared kinds", () => {
    const ts = [
      txn({ scope: "personal", amount: 1000 }),
      txn({ kind: "income", amount: 1000 }),
      txn({ kind: "saving", amount: 1000 }),
    ];
    expect(balance(ts, [], A)).toBe(0);
  });
  it("settlement direction: debtor paying the creditor reduces the debt", () => {
    const ts = [txn({ user_id: A, amount: 100 })]; // B owes A 50
    expect(balance(ts, [settle(B, A, 20)], A)).toBe(30);
    expect(balance(ts, [settle(B, A, 20)], B)).toBe(-30);
    expect(balance(ts, [settle(B, A, 50)], A)).toBe(0);
  });
  it("over-settling flips the sign", () => {
    expect(balance([txn({ user_id: A, amount: 100 })], [settle(B, A, 60)], A)).toBe(-10);
  });
  it("a single-member couple (no partner id known) still yields a number", () => {
    expect(Number.isFinite(balance([txn({ user_id: A, amount: 10, split: "other" })], [], A))).toBe(true);
  });

  it("odd cent: both partners see the same, whole-cent amount", () => {
    const ts = [txn({ user_id: A, amount: 0.01 })];
    const a = balance(ts, [], A);
    const b = balance(ts, [], B);
    expect(a + b).toBe(0);
    expect(Math.abs(a * 100 - Math.round(a * 100))).toBeLessThan(1e-9);
  });
  it("odd cents: settling exactly the displayed balance zeros it (regression: left +-0.01)", () => {
    for (const amount of [0.01, 0.05, 100.01, 33.33, 1234.57]) {
      const ts = [txn({ user_id: A, amount })];
      const owed = balance(ts, [], A);
      expect(owed).toBeGreaterThan(0);
      expect(balance(ts, [settle(B, A, owed)], A)).toBe(0);
      expect(balance(ts, [settle(B, A, owed)], B)).toBe(0);
    }
  });
  it("many 50/50 odd-cent halves do not accumulate drift or break antisymmetry", () => {
    const ts = Array.from({ length: 1001 }, (_, i) => txn({ user_id: i % 2 ? A : B, amount: 0.01 + i / 100 }));
    expect(balance(ts, [], A) + balance(ts, [], B)).toBe(0);
    const owed = balance(ts, [], A);
    expect(balance(ts, [settle(owed > 0 ? B : A, owed > 0 ? A : B, Math.abs(owed))], A)).toBe(0);
  });

  it("property: antisymmetry + settlement zeroes balance (1000 random sets)", () => {
    const rnd = prng(2024);
    for (let i = 0; i < 1000; i++) {
      const ts = randomTxns(rnd, 1 + Math.floor(rnd() * 30));
      const ss: Settlement[] = [];
      if (rnd() < 0.5) ss.push(settle(rnd() < 0.5 ? A : B, rnd() < 0.5 ? A : B, Math.round(rnd() * 20000) / 100 + 0.01));
      const valid = ss.filter((s) => s.from_user !== s.to_user);
      const a = balance(ts, valid, A);
      const b = balance(ts, valid, B);
      expect(a + b).toBe(0);
      // value is whole cents
      expect(Math.abs(a * 100 - Math.round(a * 100))).toBeLessThan(1e-6);
      if (a !== 0) {
        const settleIt = a > 0 ? settle(B, A, a) : settle(A, B, -a);
        expect(balance(ts, [...valid, settleIt], A)).toBe(0);
        expect(balance(ts, [...valid, settleIt], B)).toBe(0);
      }
    }
  });
  it("property: balance is order independent", () => {
    const rnd = prng(5);
    for (let i = 0; i < 200; i++) {
      const ts = randomTxns(rnd, 20);
      const rev = [...ts].reverse();
      expect(balance(rev, [], A)).toBe(balance(ts, [], A));
    }
  });
});

describe("costShare", () => {
  it("equal / payer / other splits", () => {
    const ids = [A, B];
    const m = costShare(
      [
        txn({ user_id: A, amount: 100, split: "equal" }),
        txn({ user_id: A, amount: 40, split: "payer" }),
        txn({ user_id: A, amount: 10, split: "other" }),
      ],
      ids,
    );
    expect(m.get(A)).toBe(50 + 40);
    expect(m.get(B)).toBe(50 + 10);
  });
  it("ignores personal and non-expense rows", () => {
    const m = costShare(
      [txn({ scope: "personal", amount: 99 }), txn({ kind: "income", amount: 99 }), txn({ kind: "saving", amount: 99 })],
      [A, B],
    );
    expect(m.get(A)).toBe(0);
    expect(m.get(B)).toBe(0);
  });
  it("one-member couple: the only member bears the whole cost for every split", () => {
    for (const split of ["equal", "payer", "other"] as const) {
      const m = costShare([txn({ user_id: A, amount: 100, split })], [A]);
      expect(m.get(A)).toBe(100);
    }
  });
  it("property: shares sum to total shared expense, to the cent (1000 random sets)", () => {
    const rnd = prng(77);
    for (let i = 0; i < 1000; i++) {
      const ts = randomTxns(rnd, 1 + Math.floor(rnd() * 30));
      const m = costShare(ts, [A, B]);
      const total = sum(ts.filter((t) => t.kind === "expense" && t.scope === "shared").map((t) => cents(t.amount)));
      expect(cents(m.get(A)! + m.get(B)!)).toBe(total);
    }
  });
  it("property: payer + share consistent with balance (A's share = what A paid - what A is owed)", () => {
    const rnd = prng(31);
    for (let i = 0; i < 300; i++) {
      const ts = randomTxns(rnd, 15).filter((t) => t.scope === "shared");
      const paidByA = sum(ts.filter((t) => t.kind === "expense" && t.user_id === A).map((t) => cents(t.amount)));
      const m = costShare(ts, [A, B]);
      expect(cents(paidByA / 100 - m.get(A)!)).toBe(cents(balance(ts, [], A)));
    }
  });
});

describe("budgets", () => {
  const bud = (category: string, amount: number): Budget => ({
    id: category,
    couple_id: "c",
    scope: "shared",
    user_id: null,
    category,
    amount,
  });
  it("budgetRows skips zero budgets and computes ratio", () => {
    const rows = budgetRows([bud("groceries", 100), bud("rent", 0), bud("dining", 50)], new Map([["groceries", 150]]));
    expect(rows.map((r) => r.budget.category)).toEqual(["groceries", "dining"]);
    expect(rows[0]).toMatchObject({ actual: 150, ratio: 1.5 });
    expect(rows[1]).toMatchObject({ actual: 0, ratio: 0 });
  });
  it("expenseBudgets drops income/saving categories (and treats unknown categories as expense fallback)", () => {
    const r = expenseBudgets([bud("groceries", 1), bud("salary", 1), bud("invest", 1)]);
    expect(r.map((b) => b.category)).toEqual(["groceries"]);
  });
});

describe("goalProgress / monthsUntil", () => {
  const goal: Goal = {
    id: "g1",
    couple_id: "c",
    scope: "shared",
    user_id: null,
    name: "Trip",
    emoji: "x",
    color: "#fff",
    target: 1000,
    due_on: null,
    created_at: "",
  };
  it("sums only linked contributions", () => {
    const p = goalProgress(goal, [
      txn({ kind: "saving", amount: 250, goal_id: "g1" }),
      txn({ kind: "saving", amount: 100, goal_id: "g1" }),
      txn({ kind: "saving", amount: 999, goal_id: "other" }),
      txn({ kind: "saving", amount: 999 }),
    ]);
    expect(p.saved).toBe(350);
    expect(p.ratio).toBe(0.35);
    expect(p.contributions).toHaveLength(2);
  });
  it("completed goals can exceed ratio 1; zero target never divides by zero", () => {
    expect(goalProgress(goal, [txn({ kind: "saving", amount: 1500, goal_id: "g1" })]).ratio).toBe(1.5);
    expect(goalProgress({ ...goal, target: 0 }, [txn({ goal_id: "g1", amount: 5 })]).ratio).toBe(0);
  });
  it("monthsUntil", () => {
    expect(monthsUntil(null, "2026-03")).toBeNull();
    expect(monthsUntil("2026-03-15", "2026-03")).toBe(0);
    expect(monthsUntil("2026-07-01", "2026-03")).toBe(4);
    expect(monthsUntil("2027-02-28", "2026-12")).toBe(2);
    expect(monthsUntil("2026-01-31", "2026-03")).toBe(-2);
  });
});
