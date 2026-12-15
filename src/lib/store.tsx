"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { bootBackend } from "./backend";
import type { Backend, Snapshot } from "./backend/types";
import { MEMBER_COLORS } from "./categories";
import { currentMonth } from "./format";
import type {
  Budget,
  BudgetInput,
  Couple,
  Goal,
  GoalInput,
  Profile,
  Scope,
  Settlement,
  SettlementInput,
  Txn,
  TxnInput,
} from "./types";

export type Status = "loading" | "signed-out" | "needs-couple" | "ready";

export interface AddPreset {
  txn?: Txn;
  kind?: Txn["kind"];
  goalId?: string;
  scope?: Scope;
}

interface Store {
  status: Status;
  mode: "demo" | "supabase";
  me: Profile | null;
  partner: Profile | null;
  members: Profile[];
  couple: Couple | null;
  currency: string;

  space: Scope;
  setSpace: (s: Scope) => void;
  month: string;
  setMonth: (m: string) => void;

  /** everything visible to me, both spaces */
  allTxns: Txn[];
  /** only the active space */
  txns: Txn[];
  budgets: Budget[];
  goals: Goal[];
  allGoals: Goal[];
  settlements: Settlement[];

  addPreset: AddPreset | null;
  openAdd: (preset?: AddPreset) => void;
  closeAdd: () => void;

  toast: string | null;
  notify: (msg: string) => void;

  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, name: string) => Promise<{ needsConfirmation: boolean }>;
  signOut: () => Promise<void>;
  createCouple: (name: string, currency: string) => Promise<void>;
  joinCouple: (code: string) => Promise<void>;
  updateProfile: (patch: Partial<Pick<Profile, "display_name" | "emoji" | "color">>) => Promise<boolean>;
  updateCouple: (patch: Partial<Pick<Couple, "name" | "currency">>) => Promise<boolean>;
  saveTxn: (input: TxnInput) => Promise<boolean>;
  deleteTxn: (id: string) => Promise<boolean>;
  saveBudget: (input: BudgetInput) => Promise<boolean>;
  deleteBudget: (id: string) => Promise<boolean>;
  saveGoal: (input: GoalInput) => Promise<boolean>;
  deleteGoal: (id: string) => Promise<boolean>;
  saveSettlement: (input: SettlementInput) => Promise<boolean>;
  deleteSettlement: (id: string) => Promise<boolean>;
  resetDemo: () => void;
}

const Ctx = createContext<Store | null>(null);

export const useStore = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside provider");
  return s;
};

const upsert = <T extends { id: string }>(list: T[], row: T) =>
  list.some((x) => x.id === row.id) ? list.map((x) => (x.id === row.id ? row : x)) : [...list, row];

const SPACE_KEY = "tandem-space";
const MAX_RELOADS = 3;

function ConfigError({ message }: { message: string }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 px-6 text-center" role="alert">
      <p className="text-5xl">🛠️</p>
      <h1 className="font-display text-2xl font-semibold">Tandem isn&apos;t configured</h1>
      <p className="max-w-sm text-sm text-muted">{message}</p>
      <p className="max-w-sm text-sm text-muted">
        Set the variables in your hosting environment and redeploy (they are read at build time). To run the sample-data demo on purpose, set
        NEXT_PUBLIC_DEMO_MODE=1.
      </p>
    </div>
  );
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const boot = useMemo(() => bootBackend(), []);
  if (!boot.backend) return <ConfigError message={boot.error} />;
  return <StoreInner backend={boot.backend}>{children}</StoreInner>;
}

function StoreInner({ backend, children }: { backend: Backend; children: ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [space, setSpaceState] = useState<Scope>(() => {
    try {
      const saved = typeof window === "undefined" ? null : localStorage.getItem(SPACE_KEY);
      return saved === "personal" ? "personal" : "shared";
    } catch {
      return "shared";
    }
  });
  const [month, setMonth] = useState(currentMonth);
  const [addPreset, setAddPreset] = useState<AddPreset | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const inflight = useRef<Promise<void> | null>(null);
  const inflightToken = useRef<symbol | null>(null);
  const dirty = useRef(false);
  /** bumped whenever the signed-in identity changes; loads started under an older value are discarded */
  const gen = useRef(0);
  /** the user whose snapshot is currently loaded */
  const loadedUser = useRef<string | null>(null);
  const lastMonthSeen = useRef(currentMonth());

  const notify = useCallback((msg: string) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2800);
  }, []);

  /** Drop everything tied to the previous identity so nothing can leak into the next account. */
  const clearSession = useCallback((next: Status) => {
    gen.current++;
    inflight.current = null;
    inflightToken.current = null;
    dirty.current = false;
    loadedUser.current = null;
    clearTimeout(toastTimer.current);
    setSnap(null);
    setAddPreset(null);
    setToast(null);
    setMonth(currentMonth());
    setSpaceState("shared");
    try {
      localStorage.removeItem(SPACE_KEY);
    } catch {}
    setStatus(next);
  }, []);

  /**
   * Loads a fresh snapshot. A call made while a load is running schedules one more load afterwards
   * (the running one may predate the change that triggered the call); `join` callers just wait for the running one.
   */
  const refresh = useCallback(
    (opts: { join?: boolean } = {}): Promise<void> => {
      if (inflight.current) {
        if (!opts.join) dirty.current = true;
        return inflight.current;
      }
      const myGen = gen.current;
      const token = Symbol();
      inflightToken.current = token;
      const p = (async () => {
        try {
          for (let round = 0; ; round++) {
            dirty.current = false;
            const s = await backend.load();
            if (myGen !== gen.current) return;
            if (dirty.current && round < MAX_RELOADS) continue;
            loadedUser.current = s.me.id;
            setSnap(s);
            setStatus(s.couple ? "ready" : "needs-couple");
            return;
          }
        } catch (e) {
          if (myGen === gen.current) {
            notify(e instanceof Error ? e.message : "Couldn't load your data");
            setStatus((cur) => (cur === "loading" ? "signed-out" : cur));
          }
        } finally {
          if (inflightToken.current === token) {
            inflight.current = null;
            inflightToken.current = null;
          }
        }
      })();
      inflight.current = p;
      return p;
    },
    [backend, notify],
  );

  useEffect(() => {
    let live = true;
    backend
      .getSession()
      .then((s) => {
        if (!live) return;
        if (s) refresh({ join: true });
        else setStatus("signed-out");
      })
      .catch(() => live && setStatus("signed-out"));
    const off = backend.onAuthChange((s) => {
      if (!live) return;
      if (!s) {
        clearSession("signed-out");
        return;
      }
      if (loadedUser.current && loadedUser.current !== s.userId) clearSession("loading");
      else if (loadedUser.current === s.userId) return;
      refresh({ join: true });
    });
    return () => {
      live = false;
      off();
    };
  }, [backend, refresh, clearSession]);

  const coupleId = snap?.couple?.id;
  const alone = !!snap && snap.members.length < 2;
  useEffect(() => {
    if (!coupleId) return;
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      const now = currentMonth();
      if (now !== lastMonthSeen.current) {
        const prev = lastMonthSeen.current;
        lastMonthSeen.current = now;
        setMonth((m) => (m === prev ? now : m));
      }
      refresh({ join: true });
    };
    document.addEventListener("visibilitychange", onVisible);
    const off = backend.onRemoteChange?.(coupleId, () => refresh());
    // profile changes (the partner joining) are not realtime-synced, so poll while the couple has one member
    const poll = alone
      ? setInterval(() => document.visibilityState === "visible" && refresh({ join: true }), 15000)
      : undefined;
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(poll);
      off?.();
    };
  }, [backend, coupleId, alone, refresh]);

  const setSpace = useCallback((s: Scope) => {
    setSpaceState(s);
    try {
      localStorage.setItem(SPACE_KEY, s);
    } catch {}
  }, []);

  const patch = useCallback((fn: (s: Snapshot) => Snapshot) => {
    // a load that started before this change would overwrite it with older data
    if (inflight.current) dirty.current = true;
    setSnap((s) => (s ? fn(s) : s));
  }, []);

  /** Runs a mutation; failures surface as a toast and `false`. */
  const guard = useCallback(
    async (fn: () => Promise<void>): Promise<boolean> => {
      try {
        await fn();
        return true;
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Something went wrong";
        notify(msg);
        if (/session expired/i.test(msg)) {
          // the server rejected our token: try to refresh it, and go back to the login screen if that fails too
          (backend.refreshAuth ? backend.refreshAuth() : backend.getSession().then(Boolean))
            .then((alive) => {
              if (!alive) {
                clearSession("signed-out");
                notify(msg);
              }
            })
            .catch(() => {
              clearSession("signed-out");
              notify(msg);
            });
        }
        return false;
      }
    },
    [notify, backend, clearSession],
  );

  const me = snap?.me ?? null;
  const members = useMemo(() => {
    if (!snap) return [];
    const mine = snap.members.find((m) => m.id === snap.me.id) ?? snap.me;
    const others = snap.members
      .filter((m) => m.id !== snap.me.id)
      .map((m) =>
        m.color === mine.color
          ? { ...m, color: MEMBER_COLORS.find((c) => c !== mine.color) ?? m.color }
          : m,
      );
    return [mine, ...others];
  }, [snap]);
  const partner = members.find((m) => m.id !== me?.id) ?? null;

  const value = useMemo<Store>(() => {
    const allTxns = snap?.txns ?? [];
    const allGoals = snap?.goals ?? [];
    return {
      status,
      mode: backend.mode,
      me: members[0] ?? null,
      partner,
      members,
      couple: snap?.couple ?? null,
      currency: snap?.couple?.currency ?? "INR",
      space,
      setSpace,
      month,
      setMonth,
      allTxns,
      txns: allTxns.filter((t) => t.scope === space),
      budgets: (snap?.budgets ?? []).filter((b) => b.scope === space),
      goals: allGoals.filter((g) => g.scope === space),
      allGoals,
      settlements: snap?.settlements ?? [],
      addPreset,
      openAdd: (preset) => setAddPreset(preset ?? {}),
      closeAdd: () => setAddPreset(null),
      toast,
      notify,

      signIn: async (email, password) => {
        await backend.signIn(email, password);
        await refresh({ join: true });
      },
      signUp: async (email, password, name) => {
        const r = await backend.signUp(email, password, name);
        if (!r.needsConfirmation) await refresh({ join: true });
        return r;
      },
      signOut: async () => {
        try {
          await backend.signOut();
        } catch (e) {
          notify(e instanceof Error ? e.message : "Couldn't sign out cleanly");
        } finally {
          clearSession("signed-out");
        }
      },
      createCouple: async (name, currency) => {
        await backend.createCouple({ name, currency });
        await refresh();
      },
      joinCouple: async (code) => {
        await backend.joinCouple(code);
        await refresh();
      },
      updateProfile: (p) =>
        guard(async () => {
          await backend.updateProfile(p);
          patch((s) => ({
            ...s,
            me: { ...s.me, ...p },
            members: s.members.map((m) => (m.id === s.me.id ? { ...m, ...p } : m)),
          }));
        }),
      updateCouple: (p) =>
        guard(async () => {
          await backend.updateCouple(p);
          patch((s) => (s.couple ? { ...s, couple: { ...s.couple, ...p } } : s));
        }),
      saveTxn: (input) =>
        guard(async () => {
          const row = await backend.saveTxn(input);
          patch((s) => ({ ...s, txns: upsert(s.txns, row) }));
        }),
      deleteTxn: (id) =>
        guard(async () => {
          await backend.deleteTxn(id);
          patch((s) => ({ ...s, txns: s.txns.filter((t) => t.id !== id) }));
        }),
      saveBudget: (input) =>
        guard(async () => {
          const row = await backend.saveBudget(input);
          patch((s) => ({ ...s, budgets: upsert(s.budgets, row) }));
        }),
      deleteBudget: (id) =>
        guard(async () => {
          await backend.deleteBudget(id);
          patch((s) => ({ ...s, budgets: s.budgets.filter((b) => b.id !== id) }));
        }),
      saveGoal: (input) =>
        guard(async () => {
          const row = await backend.saveGoal(input);
          patch((s) => ({ ...s, goals: upsert(s.goals, row) }));
        }),
      deleteGoal: (id) =>
        guard(async () => {
          await backend.deleteGoal(id);
          patch((s) => ({
            ...s,
            goals: s.goals.filter((g) => g.id !== id),
            txns: s.txns.map((t) => (t.goal_id === id ? { ...t, goal_id: null } : t)),
          }));
        }),
      saveSettlement: (input) =>
        guard(async () => {
          const row = await backend.saveSettlement(input);
          patch((s) => ({ ...s, settlements: [...s.settlements, row] }));
        }),
      deleteSettlement: (id) =>
        guard(async () => {
          await backend.deleteSettlement(id);
          patch((s) => ({ ...s, settlements: s.settlements.filter((x) => x.id !== id) }));
        }),
      resetDemo: () => {
        backend.resetDemo?.();
        refresh();
      },
    };
  }, [status, backend, snap, members, partner, space, setSpace, month, addPreset, toast, notify, refresh, clearSession, guard, patch]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
