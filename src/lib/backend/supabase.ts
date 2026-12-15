import { createClient } from "@supabase/supabase-js";
import type { Budget, Couple, Goal, Profile, Settlement, Txn } from "../types";
import type { Backend, SessionInfo, Snapshot } from "./types";

const PAGE = 1000;

function friendly(e: { message?: string; code?: string } | null | undefined): Error {
  const m = e?.message ?? "Something went wrong";
  const code = e?.code ?? "";
  if (/invalid login credentials/i.test(m)) return new Error("Wrong email or password");
  if (/already registered|already been registered/i.test(m)) return new Error("That email already has an account. Try signing in.");
  if (/email not confirmed/i.test(m)) return new Error("Confirm your email first, then sign in");
  if (/failed to fetch|networkerror|load failed/i.test(m)) return new Error("Can't reach the server. Check your connection.");
  if (code === "PGRST116") return new Error("That entry no longer exists. It may have been removed by your partner.");
  if (code === "PGRST301" || /jwt (expired|invalid)|invalid jwt/i.test(m)) return new Error("Your session expired. Please sign in again.");
  if (code === "22003" || /numeric field overflow/i.test(m)) return new Error("That number is too large.");
  if (/settlements_dedupe/.test(m)) return new Error("That was already settled.");
  if (/_amount_max|_target_max/.test(m)) return new Error("That amount is too large.");
  if (/_note_len/.test(m)) return new Error("That note is too long (200 characters max).");
  if (/_name_len/.test(m)) return new Error("That name is too long or empty.");
  if (/_date_range/.test(m)) return new Error("That date is out of range.");
  if (code === "23514") return new Error("One of the values isn't allowed (too long or out of range).");
  if (/only the person who paid/i.test(m)) return new Error("Only the person who paid can make a shared entry private.");
  if (/rate limit|too many/i.test(m) || code === "over_request_rate_limit" || code === "over_email_send_rate_limit")
    return new Error("Too many attempts. Please wait a few minutes and try again.");
  return new Error(m);
}

export function createSupabaseBackend(url: string, anonKey: string): Backend {
  const sb = createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
  let uid: string | null = null;
  let coupleId: string | null = null;
  const known = new Set<string>();

  const toSession = (s: { user: { id: string; email?: string } } | null): SessionInfo | null =>
    s ? { userId: s.user.id, email: s.user.email ?? "" } : null;

  async function requireUid(): Promise<string> {
    if (uid) return uid;
    const { data } = await sb.auth.getSession();
    if (!data.session) throw new Error("Not signed in");
    uid = data.session.user.id;
    return uid;
  }

  async function requireCouple(): Promise<string> {
    if (coupleId) return coupleId;
    const id = await requireUid();
    const { data, error } = await sb.from("profiles").select("couple_id").eq("id", id).single();
    if (error) throw friendly(error);
    if (!data.couple_id) throw new Error("Join or create a couple first");
    coupleId = data.couple_id;
    return data.couple_id;
  }

  async function fetchAllTxns(): Promise<Txn[]> {
    const out: Txn[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await sb
        .from("transactions")
        .select("*")
        .order("occurred_on", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, from + PAGE - 1);
      if (error) throw friendly(error);
      out.push(...(data as Txn[]));
      if (data.length < PAGE) break;
    }
    return out.map((t) => ({ ...t, amount: Number(t.amount) }));
  }

  async function write<T>(table: string, id: string | undefined, payload: object): Promise<T> {
    const q = id
      ? sb.from(table).update(payload).eq("id", id).select().single()
      : sb.from(table).insert(payload).select().single();
    const { data, error } = await q;
    if (error) throw friendly(error);
    known.add((data as { id: string }).id);
    return data as T;
  }

  async function remove(table: string, id: string) {
    const { error } = await sb.from(table).delete().eq("id", id);
    if (error) throw friendly(error);
  }

  return {
    mode: "supabase",

    async getSession() {
      const { data } = await sb.auth.getSession();
      uid = data.session?.user.id ?? null;
      return toSession(data.session);
    },

    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange((evt, session) => {
        // INITIAL_SESSION is covered by getSession(); token refreshes and profile edits don't change who is signed in
        if (evt === "INITIAL_SESSION" || evt === "TOKEN_REFRESHED" || evt === "USER_UPDATED") return;
        uid = session?.user.id ?? null;
        if (!session) coupleId = null;
        setTimeout(() => cb(toSession(session)), 0);
      });
      return () => data.subscription.unsubscribe();
    },

    async signUp(email, password, displayName) {
      const { data, error } = await sb.auth.signUp({ email, password, options: { data: { display_name: displayName } } });
      if (error) throw friendly(error);
      return { needsConfirmation: !data.session };
    },

    async signIn(email, password) {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw friendly(error);
    },

    async refreshAuth() {
      const { data, error } = await sb.auth.refreshSession();
      return !error && !!data.session;
    },

    async signOut() {
      coupleId = null;
      uid = null;
      const { error } = await sb.auth.signOut();
      if (error) throw friendly(error);
    },

    async load(): Promise<Snapshot> {
      const id = await requireUid();
      const { data: me, error: meErr } = await sb.from("profiles").select("*").eq("id", id).single();
      if (meErr) throw friendly(meErr);
      coupleId = (me as Profile).couple_id;
      if (!coupleId) {
        return { me: me as Profile, couple: null, members: [me as Profile], txns: [], budgets: [], goals: [], settlements: [] };
      }
      const [couple, members, txns, budgets, goals, settlements] = await Promise.all([
        sb.from("couples").select("*").eq("id", coupleId).single(),
        sb.from("profiles").select("*").eq("couple_id", coupleId).order("created_at"),
        fetchAllTxns(),
        sb.from("budgets").select("*"),
        sb.from("goals").select("*").order("created_at"),
        sb.from("settlements").select("*").order("settled_on", { ascending: false }),
      ]);
      for (const r of [couple, members, budgets, goals, settlements]) if (r.error) throw friendly(r.error);
      known.clear();
      for (const rows of [txns, budgets.data, goals.data, settlements.data] as { id: string }[][]) for (const r of rows) known.add(r.id);
      return {
        me: me as Profile,
        couple: couple.data as Couple,
        members: members.data as Profile[],
        txns,
        budgets: (budgets.data as Budget[]).map((b) => ({ ...b, amount: Number(b.amount) })),
        goals: (goals.data as Goal[]).map((g) => ({ ...g, target: Number(g.target) })),
        settlements: (settlements.data as Settlement[]).map((s) => ({ ...s, amount: Number(s.amount) })),
      };
    },

    async createCouple({ name, currency }) {
      const { error } = await sb.rpc("create_couple", { p_name: name, p_currency: currency });
      if (error) throw friendly(error);
      coupleId = null;
    },

    async joinCouple(code) {
      const { data, error } = await sb.rpc("join_couple", { p_code: code });
      if (error) throw friendly(error);
      // unknown code and already-full couple are deliberately indistinguishable (and both count towards the lockout)
      if (!data || (data as { id?: string | null }).id == null) throw new Error("Invite code not found, or that couple is already full.");
      coupleId = null;
    },

    async updateProfile(patch) {
      const { error } = await sb.from("profiles").update(patch).eq("id", await requireUid());
      if (error) throw friendly(error);
    },

    async updateCouple(patch) {
      const { error } = await sb.from("couples").update(patch).eq("id", await requireCouple());
      if (error) throw friendly(error);
    },

    async saveTxn(input) {
      const { id, ...rest } = input;
      const t = await write<Txn>("transactions", id, { ...rest, couple_id: await requireCouple() });
      return { ...t, amount: Number(t.amount) };
    },
    deleteTxn: (id) => remove("transactions", id),

    async saveBudget(input) {
      const { id, ...rest } = input;
      const payload = { ...rest, couple_id: await requireCouple(), user_id: input.scope === "personal" ? await requireUid() : null };
      try {
        const b = await write<Budget>("budgets", id, payload);
        return { ...b, amount: Number(b.amount) };
      } catch (e) {
        if (id || !/duplicate key/i.test((e as Error).message)) throw e;
        const { data, error } = await sb
          .from("budgets")
          .update({ amount: input.amount })
          .eq("scope", input.scope)
          .eq("category", input.category)
          .select()
          .single();
        if (error) throw friendly(error);
        return { ...(data as Budget), amount: Number(data.amount) };
      }
    },
    deleteBudget: (id) => remove("budgets", id),

    async saveGoal(input) {
      const { id, ...rest } = input;
      const g = await write<Goal>("goals", id, {
        ...rest,
        couple_id: await requireCouple(),
        user_id: input.scope === "personal" ? await requireUid() : null,
      });
      return { ...g, target: Number(g.target) };
    },
    deleteGoal: (id) => remove("goals", id),

    async saveSettlement(input) {
      const s = await write<Settlement>("settlements", undefined, { ...input, couple_id: await requireCouple() });
      return { ...s, amount: Number(s.amount) };
    },
    deleteSettlement: (id) => remove("settlements", id),

    onRemoteChange(couple, cb) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const fire = () => {
        clearTimeout(timer);
        timer = setTimeout(cb, 400);
      };
      let ch = sb.channel(`couple-${couple}`);
      for (const table of ["transactions", "budgets", "goals", "settlements"]) {
        ch = ch.on("postgres_changes", { event: "*", schema: "public", table, filter: `couple_id=eq.${couple}` }, (p) => {
          // DELETE events ignore the filter (they reach every subscriber, id only): skip rows we have never seen
          if (p.eventType === "DELETE") {
            const id = (p.old as { id?: string } | undefined)?.id;
            if (!id || !known.has(id)) return;
          }
          fire();
        });
      }
      // events in the first moments after SUBSCRIBED can be missed, so catch up once
      ch.subscribe((status) => {
        if (status === "SUBSCRIBED") setTimeout(fire, 1500);
      });
      return () => {
        clearTimeout(timer);
        void sb.removeChannel(ch).then(() => {
          if (sb.getChannels().length === 0) sb.realtime.disconnect();
        });
      };
    },
  };
}
