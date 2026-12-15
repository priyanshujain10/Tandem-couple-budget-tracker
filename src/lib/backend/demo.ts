import { balance } from "../calc";
import { addMonths, currentMonth, daysInMonth, todayStr } from "../format";
import { newId } from "../id";
import type { Budget, Couple, Goal, Profile, Settlement, Txn, Kind, Scope, Split } from "../types";
import type { Backend, SessionInfo, Snapshot } from "./types";

const KEY = "tandem-demo-v1";
const ME = "demo-me";
const PARTNER = "demo-partner";

interface DemoDb {
  me: Profile;
  partner: Profile;
  couple: Couple;
  txns: Txn[];
  budgets: Budget[];
  goals: Goal[];
  settlements: Settlement[];
}

const uid = newId;

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NOTES: Record<string, string[]> = {
  groceries: ["Weekly veggies", "BigBasket order", "Milk & eggs", "Monthly stock-up", "Fruit run"],
  dining: ["Biryani night", "Pizza Friday", "Brunch date", "Swiggy dinner", "Coffee + cake", "Thali lunch"],
  cabs: ["Airport drop", "Late-night ride", "Metro recharge", "Office cab"],
  fuel: ["Petrol", "EV charging"],
  outings: ["Movie night", "Comedy show", "Bowling"],
  shopping: ["New sneakers", "Home decor", "Kurta set", "Sale haul"],
  wants: ["Headphones", "Game pass", "Impulse buy", "Book haul"],
  hobbies: ["Photography class", "Guitar strings", "Online course"],
  pocket: ["Chai & snacks", "Little treat"],
  grooming: ["Haircut", "Skincare"],
  medical: ["Pharmacy", "Doctor visit"],
};

function seed(): DemoDb {
  const rnd = mulberry32(7);
  const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
  const between = (lo: number, hi: number, step = 10) => Math.round((lo + rnd() * (hi - lo)) / step) * step;
  const day = (n: number) => n;

  const couple: Couple = { id: "demo-couple", name: "Alex & Sam", invite_code: "DEMO42", currency: "INR" };
  const me: Profile = { id: ME, display_name: "Alex", emoji: "🦊", color: "#FF4D8D", couple_id: couple.id };
  const partner: Profile = { id: PARTNER, display_name: "Sam", emoji: "🐼", color: "#8B5CF6", couple_id: couple.id };

  const goals: Goal[] = [
    { id: "g-goa", couple_id: couple.id, scope: "shared", user_id: null, name: "Goa trip", emoji: "🏖️", color: "#3AA8FF", target: 80000, due_on: addMonths(currentMonth(), 4) + "-15", created_at: new Date().toISOString() },
    { id: "g-cushion", couple_id: couple.id, scope: "shared", user_id: null, name: "Rainy-day cushion", emoji: "🛟", color: "#16C784", target: 300000, due_on: null, created_at: new Date().toISOString() },
    { id: "g-camera", couple_id: couple.id, scope: "personal", user_id: ME, name: "New camera", emoji: "📷", color: "#8B5CF6", target: 60000, due_on: null, created_at: new Date().toISOString() },
  ];

  const txns: Txn[] = [];
  const settlements: Settlement[] = [];
  const nowYm = currentMonth();
  const today = Number(todayStr().slice(8, 10));

  for (let k = 5; k >= 0; k--) {
    const ym = addMonths(nowYm, -k);
    const maxDay = k === 0 ? today : daysInMonth(ym);
    const add = (
      scope: Scope,
      d: number,
      kind: Kind,
      category: string,
      amount: number,
      opts: { by?: string; split?: Split; note?: string; goal?: string } = {},
    ) => {
      if (d > maxDay || d < 1) return;
      txns.push({
        id: uid(),
        couple_id: couple.id,
        scope,
        user_id: scope === "personal" ? ME : (opts.by ?? (rnd() < 0.5 ? ME : PARTNER)),
        kind,
        amount,
        category,
        note: opts.note ?? (NOTES[category] ? pick(NOTES[category]) : ""),
        occurred_on: `${ym}-${String(d).padStart(2, "0")}`,
        split: scope === "personal" ? "equal" : (opts.split ?? "equal"),
        goal_id: opts.goal ?? null,
        created_at: new Date().toISOString(),
      });
    };

    add("shared", 1, "income", "salary", 145000, { by: ME, note: "Joint pot top-up" });
    add("shared", 1, "expense", "rent", 28000, { by: ME, note: "Flat rent" });
    add("shared", day(3), "expense", "electricity", between(1800, 2900), { by: PARTNER });
    add("shared", 5, "expense", "internet", 1199, { by: ME, note: "Fibre plan" });
    add("shared", 5, "expense", "phones", 1398, { by: PARTNER, note: "Both recharges" });
    add("shared", 7, "expense", "water_gas", between(700, 1100), { by: PARTNER, note: "Cylinder + water" });
    add("shared", 2, "expense", "household", 3000, { by: PARTNER, note: "Help's salary" });
    add("shared", 12, "expense", "subscriptions", 649, { by: ME, note: "Netflix" });
    add("shared", 14, "expense", "subscriptions", 179, { by: PARTNER, note: "Spotify duo" });
    add("shared", 10, "saving", "invest", 25000, { by: ME, note: "Monthly SIP" });
    add("shared", 11, "saving", "emergency", 10000, { by: PARTNER, goal: "g-cushion", note: "Cushion top-up" });
    add("shared", 16, "saving", "short_goal", k < 4 ? 8000 : 10000, { by: ME, goal: "g-goa", note: "Goa fund" });

    for (let i = 0; i < 6; i++) add("shared", between(2, 30, 1), "expense", "groceries", between(500, 2600), {});
    for (let i = 0; i < 4; i++) add("shared", between(3, 30, 1), "expense", "dining", between(350, 2400), {});
    for (let i = 0; i < 3; i++) add("shared", between(2, 30, 1), "expense", "cabs", between(150, 650, 5), {});
    for (let i = 0; i < 2; i++) add("shared", between(4, 28, 1), "expense", "fuel", between(1500, 2800), { by: ME });
    add("shared", between(8, 28, 1), "expense", "outings", between(700, 1800), {});
    if (k % 2 === 0) add("shared", between(10, 27, 1), "expense", "shopping", between(1500, 6200), {});
    if (k % 3 === 1) add("shared", between(6, 25, 1), "expense", "medical", between(400, 1900), {});
    if (k === 2) add("shared", 20, "expense", "gifts", 4200, { by: ME, split: "other", note: "Sam's mom birthday gift" });
    if (k === 1) add("shared", 9, "expense", "dining", 1800, { by: PARTNER, split: "payer", note: "Sam's team lunch" });

    add("personal", 1, "income", "salary", 110000, { note: "Salary" });
    add("personal", 3, "expense", "gym", 1500, { note: "Gym membership" });
    add("personal", 10, "saving", "invest", 15000, { note: "My own SIP" });
    add("personal", 18, "saving", "short_goal", 5000, { goal: "g-camera", note: "Camera fund" });
    for (let i = 0; i < 3; i++) add("personal", between(2, 30, 1), "expense", "wants", between(400, 3200), {});
    for (let i = 0; i < 2; i++) add("personal", between(2, 30, 1), "expense", "pocket", between(150, 650, 5), {});
    for (let i = 0; i < 2; i++) add("personal", between(2, 30, 1), "expense", "dining", between(300, 950), {});
    add("personal", between(5, 25, 1), "expense", "grooming", between(600, 1600), {});
    if (k % 2 === 1) add("personal", between(5, 25, 1), "expense", "hobbies", between(900, 4000), {});

    if (k > 0) {
      const owed = balance(txns, settlements, ME);
      if (Math.abs(owed) > 1)
        settlements.push({
          id: uid(),
          couple_id: couple.id,
          from_user: owed > 0 ? PARTNER : ME,
          to_user: owed > 0 ? ME : PARTNER,
          amount: Math.abs(owed),
          settled_on: `${ym}-${String(daysInMonth(ym)).padStart(2, "0")}`,
          created_at: new Date().toISOString(),
        });
    }
  }

  const b = (scope: Scope, category: string, amount: number): Budget => ({
    id: uid(),
    couple_id: couple.id,
    scope,
    user_id: scope === "personal" ? ME : null,
    category,
    amount,
  });
  const budgets: Budget[] = [
    b("shared", "rent", 28000),
    b("shared", "electricity", 2500),
    b("shared", "internet", 1200),
    b("shared", "groceries", 12000),
    b("shared", "dining", 7000),
    b("shared", "cabs", 1500),
    b("shared", "fuel", 4500),
    b("shared", "subscriptions", 1000),
    b("shared", "outings", 3000),
    b("shared", "shopping", 5000),
    b("shared", "medical", 1500),
    b("shared", "invest", 25000),
    b("personal", "wants", 5000),
    b("personal", "dining", 1500),
    b("personal", "grooming", 1500),
    b("personal", "hobbies", 2500),
    b("personal", "pocket", 800),
  ];

  return { me, partner, couple, txns, budgets, goals, settlements };
}

function read(): DemoDb {
  try {
    const raw = localStorage.getItem(KEY);
    const db = raw ? (JSON.parse(raw) as Partial<DemoDb>) : null;
    if (db && db.me && db.partner && db.couple && Array.isArray(db.txns) && Array.isArray(db.budgets) && Array.isArray(db.goals) && Array.isArray(db.settlements))
      return db as DemoDb;
  } catch {}
  const db = seed();
  write(db);
  return db;
}

function write(db: DemoDb) {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {}
}

const upsert = <T extends { id: string }>(list: T[], row: T) => {
  const i = list.findIndex((x) => x.id === row.id);
  if (i >= 0) list[i] = row;
  else list.push(row);
  return row;
};

export function createDemoBackend(): Backend {
  const session: SessionInfo = { userId: ME, email: "demo@tandem.app" };
  const mutate = <R,>(fn: (db: DemoDb) => R): Promise<R> => {
    const db = read();
    const r = fn(db);
    write(db);
    return Promise.resolve(r);
  };

  return {
    mode: "demo",
    getSession: async () => session,
    onAuthChange: () => () => {},
    signUp: async () => ({ needsConfirmation: false }),
    signIn: async () => {},
    signOut: async () => {},

    load: async (): Promise<Snapshot> => {
      const db = read();
      return {
        me: db.me,
        couple: db.couple,
        members: [db.me, db.partner],
        txns: db.txns.filter((t) => t.scope === "shared" || t.user_id === ME),
        budgets: db.budgets,
        goals: db.goals,
        settlements: db.settlements,
      };
    },

    createCouple: async () => {},
    joinCouple: async () => {},
    updateProfile: (patch) => mutate((db) => void Object.assign(db.me, patch)),
    updateCouple: (patch) => mutate((db) => void Object.assign(db.couple, patch)),

    saveTxn: (input) =>
      mutate((db) => {
        const prev = input.id ? db.txns.find((t) => t.id === input.id) : undefined;
        const row: Txn = {
          ...input,
          id: prev?.id ?? uid(),
          couple_id: db.couple.id,
          created_at: prev?.created_at ?? new Date().toISOString(),
        };
        return upsert(db.txns, row);
      }),
    deleteTxn: (id) => mutate((db) => void (db.txns = db.txns.filter((t) => t.id !== id))),

    saveBudget: (input) =>
      mutate((db) => {
        const prev = db.budgets.find(
          (b) => b.id === input.id || (b.scope === input.scope && b.category === input.category),
        );
        const row: Budget = {
          id: prev?.id ?? uid(),
          couple_id: db.couple.id,
          scope: input.scope,
          user_id: input.scope === "personal" ? ME : null,
          category: input.category,
          amount: input.amount,
        };
        return upsert(db.budgets, row);
      }),
    deleteBudget: (id) => mutate((db) => void (db.budgets = db.budgets.filter((b) => b.id !== id))),

    saveGoal: (input) =>
      mutate((db) => {
        const prev = input.id ? db.goals.find((g) => g.id === input.id) : undefined;
        const row: Goal = {
          ...input,
          id: prev?.id ?? uid(),
          couple_id: db.couple.id,
          user_id: input.scope === "personal" ? ME : null,
          created_at: prev?.created_at ?? new Date().toISOString(),
        };
        return upsert(db.goals, row);
      }),
    deleteGoal: (id) =>
      mutate((db) => {
        db.goals = db.goals.filter((g) => g.id !== id);
        for (const t of db.txns) if (t.goal_id === id) t.goal_id = null;
      }),

    saveSettlement: (input) =>
      mutate((db) => {
        const row: Settlement = { ...input, id: uid(), couple_id: db.couple.id, created_at: new Date().toISOString() };
        db.settlements.push(row);
        return row;
      }),
    deleteSettlement: (id) => mutate((db) => void (db.settlements = db.settlements.filter((s) => s.id !== id))),

    resetDemo: () => {
      try {
        localStorage.removeItem(KEY);
      } catch {}
    },
  };
}
