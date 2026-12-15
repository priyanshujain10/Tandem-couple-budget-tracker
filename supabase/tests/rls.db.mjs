// RLS / RPC / constraint suite. Run: `npm run test:db` (needs `npx supabase start`).
// Actors: A + B = one couple, C = outsider with their own couple, E = signed in without a couple, anon = signed out.
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { admin, anon, cleanup, denied, makeUser, newClient, ok, psql, rejects, touchesNothing } from "./helpers.mjs";

const ctx = {};
const DAY = "2026-03-15";
const RLS = /row-level security/i;
const CHECK = /violates check constraint/i;
const PERM = /permission denied/i;
const EITHER = /row-level security|violates check constraint/i; // RLS WITH CHECK is evaluated before table CHECKs

const tx = (o = {}) => ({
  couple_id: ctx.cid, scope: "shared", user_id: ctx.A.id, kind: "expense", amount: 100,
  category: "groceries", note: "", occurred_on: DAY, split: "equal", goal_id: null, ...o,
});
const bud = (o = {}) => ({ couple_id: ctx.cid, scope: "shared", user_id: null, category: "rent", amount: 500, ...o });
const goal = (o = {}) => ({ couple_id: ctx.cid, scope: "shared", user_id: null, name: "Goa", emoji: "🏖️", color: "#3AA8FF", target: 1000, due_on: null, ...o });
const T = (u) => u.client.from("transactions");
const insTx = async (u, o) => ok(await T(u).insert(tx(o)).select().single(), "insert txn");
const seen = async (u, table, id) => ok(await u.client.from(table).select("id").eq("id", id)).length === 1;

describe("RLS suite", { concurrency: false }, () => {
  before(async () => {
    const mk = (n, m) => makeUser(n, m);
    [ctx.A, ctx.B, ctx.C, ctx.D, ctx.E] = await Promise.all([mk("alice"), mk("bob"), mk("carol"), mk("dave"), mk("erin")]);
    const a = ok(await ctx.A.client.rpc("create_couple", { p_name: "Alice & Bob", p_currency: "INR" }), "create couple A");
    ctx.cid = a.id; ctx.code = a.invite_code;
    ok(await ctx.B.client.rpc("join_couple", { p_code: ctx.code }), "B joins");
    const c = ok(await ctx.C.client.rpc("create_couple", { p_name: "Carol & co", p_currency: "USD" }), "create couple C");
    ctx.ccid = c.id; ctx.ccode = c.invite_code;
    ctx.cTx = ok(await T(ctx.C).insert(tx({ couple_id: ctx.ccid, user_id: ctx.C.id, note: "carol shared" })).select().single());
    ctx.cGoal = ok(await ctx.C.client.from("goals").insert(goal({ couple_id: ctx.ccid, name: "carol goal" })).select().single());
  });
  after(cleanup);

  describe("signup / profiles", () => {
    it("profile row is created from signup metadata", async () => {
      const p = ok(await ctx.A.client.from("profiles").select("*").eq("id", ctx.A.id).single());
      assert.equal(p.display_name, "alice");
    });
    it("a 500-char display name in signup metadata does not break signup and is truncated to 40", async () => {
      const u = await makeUser("longname", { display_name: "x".repeat(500) });
      const p = ok(await u.client.from("profiles").select("display_name").eq("id", u.id).single());
      assert.equal(p.display_name.length, 40);
    });
    it("missing display name falls back to the email local part", async () => {
      const u = await makeUser("noname", {});
      const p = ok(await u.client.from("profiles").select("display_name").eq("id", u.id).single());
      assert.match(p.display_name, /^noname-/);
    });
    it("whitespace-only display name falls back to the email local part", async () => {
      const u = await makeUser("blankname", { display_name: "   " });
      const p = ok(await u.client.from("profiles").select("display_name").eq("id", u.id).single());
      assert.match(p.display_name, /^blankname-/);
    });
    it("partner sees both profiles; outsider sees only themselves", async () => {
      assert.equal(ok(await ctx.B.client.from("profiles").select("id")).length, 2);
      assert.equal(ok(await ctx.C.client.from("profiles").select("id")).length, 1);
      assert.equal(ok(await ctx.E.client.from("profiles").select("id")).length, 1);
    });
    it("anon cannot read profiles", async () => rejects(await anon.from("profiles").select("*"), PERM));
    it("profile display_name / emoji / color can be updated by the owner", async () => {
      ok(await ctx.A.client.from("profiles").update({ display_name: "Alice", emoji: "🦊", color: "#FF4D8D" }).eq("id", ctx.A.id).select().single());
    });
    it("owner cannot change couple_id on their own profile", async () => {
      rejects(await ctx.E.client.from("profiles").update({ couple_id: ctx.cid }).eq("id", ctx.E.id), PERM);
    });
    it("owner cannot change profile id", async () => {
      rejects(await ctx.E.client.from("profiles").update({ id: crypto.randomUUID() }).eq("id", ctx.E.id), PERM);
    });
    it("partner cannot update the other partner's profile (0 rows)", async () => {
      touchesNothing(await ctx.B.client.from("profiles").update({ display_name: "hacked" }).eq("id", ctx.A.id).select());
    });
    it("outsider cannot update someone else's profile (0 rows)", async () => {
      touchesNothing(await ctx.C.client.from("profiles").update({ display_name: "hacked" }).eq("id", ctx.A.id).select());
    });
    it("display_name 41 chars / empty violates the length check", async () => {
      rejects(await ctx.E.client.from("profiles").update({ display_name: "y".repeat(41) }).eq("id", ctx.E.id), /profiles_display_name_len/);
      rejects(await ctx.E.client.from("profiles").update({ display_name: "  " }).eq("id", ctx.E.id), /profiles_display_name_len/);
    });
    it("bad colour / over-long emoji are rejected", async () => {
      rejects(await ctx.E.client.from("profiles").update({ color: "red" }).eq("id", ctx.E.id), /profiles_color_fmt/);
      rejects(await ctx.E.client.from("profiles").update({ color: "#12345" }).eq("id", ctx.E.id), /profiles_color_fmt/);
      rejects(await ctx.E.client.from("profiles").update({ emoji: "z".repeat(17) }).eq("id", ctx.E.id), /profiles_emoji_len/);
    });
    it("nobody can insert or delete profiles directly", async () => {
      rejects(await ctx.E.client.from("profiles").insert({ id: crypto.randomUUID(), display_name: "x" }), PERM);
      rejects(await ctx.E.client.from("profiles").delete().eq("id", ctx.E.id), PERM);
    });
  });

  describe("couples + create_couple / join_couple", () => {
    it("create_couple returns a 6-char code from the unambiguous alphabet", () => {
      assert.match(ctx.code, /^[A-HJ-NP-Z2-9]{6}$/);
    });
    it("create_couple twice for the same user is refused", async () => {
      rejects(await ctx.A.client.rpc("create_couple", { p_name: "again", p_currency: "INR" }), /already in a couple/i);
    });
    it("create_couple: empty name -> 'Us', null currency -> INR, lowercase currency upper-cased, long name truncated", async () => {
      const [u1, u2, u3] = await Promise.all([makeUser("cc1"), makeUser("cc2"), makeUser("cc3")]);
      const c1 = ok(await u1.client.rpc("create_couple", { p_name: "   ", p_currency: null }));
      assert.deepEqual([c1.name, c1.currency], ["Us", "INR"]);
      const c2 = ok(await u2.client.rpc("create_couple", { p_name: "n".repeat(200), p_currency: "usd" }));
      assert.deepEqual([c2.name.length, c2.currency], [60, "USD"]);
      const c3 = ok(await u3.client.rpc("create_couple", { p_name: null, p_currency: "GBP" }));
      assert.equal(c3.name, "Us");
    });
    it("create_couple rejects malformed currencies and leaves the user couple-less", async () => {
      const u = await makeUser("badcur");
      for (const cur of ["XX", "INR1", "R$", "'; drop table couples;--"])
        rejects(await u.client.rpc("create_couple", { p_name: "x", p_currency: cur }), /Unsupported currency/i, cur);
      const p = ok(await u.client.from("profiles").select("couple_id").eq("id", u.id).single());
      assert.equal(p.couple_id, null);
    });
    it("anon cannot call create_couple / join_couple", async () => {
      rejects(await anon.rpc("create_couple", { p_name: "x", p_currency: "INR" }), PERM);
      rejects(await anon.rpc("join_couple", { p_code: ctx.code }), PERM);
    });
    it("direct insert / delete on couples is denied", async () => {
      rejects(await ctx.E.client.from("couples").insert({ name: "x", invite_code: "ABCDEF" }), PERM);
      rejects(await ctx.A.client.from("couples").delete().eq("id", ctx.cid), PERM);
    });
    it("members can read only their own couple", async () => {
      assert.equal(ok(await ctx.A.client.from("couples").select("id")).length, 1);
      assert.equal(ok(await ctx.B.client.from("couples").select("id")).length, 1);
      assert.equal(ok(await ctx.C.client.from("couples").select("id").eq("id", ctx.cid)).length, 0);
      assert.equal(ok(await ctx.E.client.from("couples").select("id")).length, 0);
    });
    it("anon cannot read couples (invite codes)", async () => rejects(await anon.from("couples").select("*"), PERM));
    it("members can rename the couple and change currency", async () => {
      ok(await ctx.B.client.from("couples").update({ name: "Team B&A", currency: "EUR" }).eq("id", ctx.cid).select().single());
      ok(await ctx.A.client.from("couples").update({ currency: "INR" }).eq("id", ctx.cid).select().single());
    });
    it("nobody can edit invite_code / id / created_at", async () => {
      rejects(await ctx.A.client.from("couples").update({ invite_code: "AAAAAA" }).eq("id", ctx.cid), PERM);
      rejects(await ctx.A.client.from("couples").update({ id: crypto.randomUUID() }).eq("id", ctx.cid), PERM);
    });
    it("outsider cannot rename someone else's couple (0 rows)", async () => {
      touchesNothing(await ctx.C.client.from("couples").update({ name: "pwn" }).eq("id", ctx.cid).select());
    });
    it("couple name 61 chars / currency 'inr' / garbage violate checks", async () => {
      rejects(await ctx.A.client.from("couples").update({ name: "n".repeat(61) }).eq("id", ctx.cid), /couples_name_len/);
      rejects(await ctx.A.client.from("couples").update({ currency: "inr" }).eq("id", ctx.cid), /couples_currency_fmt/);
      rejects(await ctx.A.client.from("couples").update({ currency: "" }).eq("id", ctx.cid), /couples_currency_fmt/);
    });
    it("a user already in a couple cannot join another", async () => {
      rejects(await ctx.C.client.rpc("join_couple", { p_code: ctx.code }), /already in a couple/i);
    });
    it("joining a full couple returns the all-NULL row (no id), same as an unknown code", async () => {
      const f = await makeUser("fulljoiner");
      const r = ok(await f.client.rpc("join_couple", { p_code: ctx.code }));
      assert.equal(r.id, null);
      assert.equal(r.invite_code, null);
      const r2 = ok(await f.client.rpc("join_couple", { p_code: "ZZZZZZ" }));
      assert.equal(r2.id, null);
      const p = ok(await f.client.from("profiles").select("couple_id").eq("id", f.id).single());
      assert.equal(p.couple_id, null);
    });
    it("join: lowercase + padded code works; junk / null / huge / SQL-ish codes just return NULL", async () => {
      const o = await makeUser("owner1");
      const code = ok(await o.client.rpc("create_couple", { p_name: "o", p_currency: "INR" })).invite_code;
      const j = await makeUser("joiner1");
      for (const junk of [null, "", "abc", "'; drop table couples;--", "A".repeat(2000)])
        assert.equal(ok(await j.client.rpc("join_couple", { p_code: junk }), String(junk).slice(0, 10)).id, null);
      // five recorded failures -> even the valid code is now refused
      const e = denied(await j.client.rpc("join_couple", { p_code: ` ${code.toLowerCase()} ` }));
      assert.match(e.message, /Too many attempts/);
    });
    it("join: lowercase + padded valid code succeeds when not locked out", async () => {
      const o = await makeUser("owner2");
      const code = ok(await o.client.rpc("create_couple", { p_name: "o", p_currency: "INR" })).invite_code;
      const j = await makeUser("joiner2");
      const r = ok(await j.client.rpc("join_couple", { p_code: ` ${code.toLowerCase()} ` }));
      assert.ok(r.id);
      assert.equal(ok(await j.client.from("profiles").select("id")).length, 2);
    });
    it("lockout: 5 failed joins in 15 min block even a valid code; resets when attempts expire", async () => {
      const o = await makeUser("owner3");
      const code = ok(await o.client.rpc("create_couple", { p_name: "o", p_currency: "INR" })).invite_code;
      const j = await makeUser("brute");
      for (let i = 0; i < 5; i++) assert.equal(ok(await j.client.rpc("join_couple", { p_code: "QQQQQ" + i })).id, null);
      rejects(await j.client.rpc("join_couple", { p_code: "ZZZZZZ" }), /Too many attempts/);
      rejects(await j.client.rpc("join_couple", { p_code: code }), /Too many attempts/);
      const n = (await admin.from("join_attempts").select("id", { count: "exact" }).eq("user_id", j.id)).count;
      assert.equal(n, 5);
      // age the attempts out (service role) -> works again
      ok(await admin.from("join_attempts").update({ attempted_at: new Date(Date.now() - 20 * 60e3).toISOString() }).eq("user_id", j.id));
      assert.ok(ok(await j.client.rpc("join_couple", { p_code: code })).id);
    });
    it("lockout is per user: another user is unaffected", async () => {
      const z = await makeUser("unaffected");
      assert.equal(ok(await z.client.rpc("join_couple", { p_code: "ZZZZZZ" })).id, null);
    });
    it("old failed attempts are pruned by the next call", async () => {
      const u = await makeUser("pruner");
      ok(await admin.from("join_attempts").insert({ user_id: u.id, attempted_at: new Date(Date.now() - 3 * 864e5).toISOString() }));
      ok(await u.client.rpc("join_couple", { p_code: "ZZZZZZ" }));
      const rows = ok(await admin.from("join_attempts").select("attempted_at").eq("user_id", u.id));
      assert.equal(rows.length, 1);
    });
    it("two users racing for a one-seat couple: exactly one wins", async () => {
      const o = await makeUser("racehost");
      const code = ok(await o.client.rpc("create_couple", { p_name: "o", p_currency: "INR" })).invite_code;
      const [r1, r2] = await Promise.all([makeUser("racer1"), makeUser("racer2")]);
      const res = await Promise.all([r1.client.rpc("join_couple", { p_code: code }), r2.client.rpc("join_couple", { p_code: code })]);
      const winners = res.filter((r) => !r.error && r.data?.id);
      assert.equal(winners.length, 1);
      const cid = winners[0].data.id;
      assert.equal(ok(await admin.from("profiles").select("id").eq("couple_id", cid)).length, 2);
    });
    it("join_attempts is invisible and untouchable for users and anon", async () => {
      rejects(await ctx.A.client.from("join_attempts").select("*"), PERM);
      rejects(await ctx.A.client.from("join_attempts").insert({ user_id: ctx.A.id }), PERM);
      rejects(await ctx.A.client.from("join_attempts").delete().eq("user_id", ctx.A.id), PERM);
      rejects(await anon.from("join_attempts").select("*"), PERM);
    });
  });

  describe("transactions", () => {
    it("shared entry by A is visible to B; personal entry by A is not visible to B or C", async () => {
      const s = await insTx(ctx.A, { note: "shared by A" });
      const p = await insTx(ctx.A, { scope: "personal", note: "private A" });
      ctx.sA = s; ctx.pA = p;
      assert.ok(await seen(ctx.B, "transactions", s.id));
      assert.ok(!(await seen(ctx.B, "transactions", p.id)));
      assert.ok(!(await seen(ctx.C, "transactions", s.id)));
      assert.ok(await seen(ctx.A, "transactions", p.id));
    });
    it("a full select by B never returns A's personal rows", async () => {
      const rows = ok(await T(ctx.B).select("id,scope,user_id"));
      assert.ok(rows.every((r) => r.scope === "shared" || r.user_id === ctx.B.id));
    });
    it("B can add personal + shared entries and A cannot see B's personal", async () => {
      const bp = await insTx(ctx.B, { scope: "personal", user_id: ctx.B.id });
      ctx.pB = bp;
      assert.ok(!(await seen(ctx.A, "transactions", bp.id)));
    });
    it("anon cannot read or write transactions; couple-less user sees nothing and can't insert", async () => {
      rejects(await anon.from("transactions").select("*"), PERM);
      rejects(await anon.from("transactions").insert(tx()), PERM);
      assert.equal(ok(await T(ctx.E).select("id")).length, 0);
      rejects(await T(ctx.E).insert(tx({ user_id: ctx.E.id })), RLS);
    });
    it("outsider cannot insert into another couple (shared or personal)", async () => {
      rejects(await T(ctx.C).insert(tx({ user_id: ctx.C.id })), RLS);
      rejects(await T(ctx.C).insert(tx({ user_id: ctx.C.id, scope: "personal" })), RLS);
    });
    it("cannot insert a personal row owned by someone else", async () => {
      rejects(await T(ctx.A).insert(tx({ scope: "personal", user_id: ctx.B.id })), RLS);
    });
    it("cannot insert a shared row paid by a non-member", async () => {
      rejects(await T(ctx.A).insert(tx({ user_id: ctx.C.id })), RLS);
    });
    it("shared entry can be logged on behalf of the partner (payer = B)", async () => {
      const r = await insTx(ctx.A, { user_id: ctx.B.id, note: "B paid" });
      assert.equal(r.user_id, ctx.B.id);
      ok(await T(ctx.A).delete().eq("id", r.id).select());
    });
    it("B can edit A's shared entry (amount, category, note, date, split)", async () => {
      const r = ok(await T(ctx.B).update({ amount: 250.5, category: "dining", note: "edited", occurred_on: "2026-03-01", split: "other" }).eq("id", ctx.sA.id).select().single());
      assert.equal(Number(r.amount), 250.5);
      assert.equal(r.split, "other");
    });
    it("payer can be changed to the partner on edit; to a non-member is denied", async () => {
      ok(await T(ctx.B).update({ user_id: ctx.B.id }).eq("id", ctx.sA.id).select().single());
      rejects(await T(ctx.B).update({ user_id: ctx.C.id }).eq("id", ctx.sA.id), RLS);
      ok(await T(ctx.A).update({ user_id: ctx.A.id }).eq("id", ctx.sA.id).select().single());
    });
    it("B cannot edit or delete A's personal entry (0 rows) and it stays intact", async () => {
      touchesNothing(await T(ctx.B).update({ amount: 1 }).eq("id", ctx.pA.id).select());
      touchesNothing(await T(ctx.B).delete().eq("id", ctx.pA.id).select());
      const still = ok(await admin.from("transactions").select("amount,note").eq("id", ctx.pA.id).single());
      assert.equal(still.note, "private A");
    });
    it("outsider cannot edit or delete the couple's rows (0 rows)", async () => {
      touchesNothing(await T(ctx.C).update({ amount: 1 }).eq("id", ctx.sA.id).select());
      touchesNothing(await T(ctx.C).delete().eq("id", ctx.sA.id).select());
    });
    it("a member cannot move a row into another couple, nor an outsider's row into theirs", async () => {
      rejects(await T(ctx.A).update({ couple_id: ctx.ccid }).eq("id", ctx.sA.id), /cannot move between couples/);
      touchesNothing(await T(ctx.A).update({ couple_id: ctx.cid }).eq("id", ctx.cTx.id).select());
    });
    it("B cannot turn A's shared entry into a private one (trigger)", async () => {
      rejects(await T(ctx.B).update({ scope: "personal", user_id: ctx.B.id }).eq("id", ctx.sA.id), /Only the person who paid/);
      rejects(await T(ctx.B).update({ scope: "personal" }).eq("id", ctx.sA.id), /Only the person who paid|row-level/);
      assert.equal(ok(await admin.from("transactions").select("scope").eq("id", ctx.sA.id).single()).scope, "shared");
    });
    it("A can make their own shared entry private, B then loses sight, and A can share it back", async () => {
      const r = await insTx(ctx.A, { note: "toggle" });
      ok(await T(ctx.A).update({ scope: "personal" }).eq("id", r.id).select().single());
      assert.ok(!(await seen(ctx.B, "transactions", r.id)));
      ok(await T(ctx.A).update({ scope: "shared" }).eq("id", r.id).select().single());
      assert.ok(await seen(ctx.B, "transactions", r.id));
      ok(await T(ctx.A).delete().eq("id", r.id).select());
    });
    it("A's private entry cannot be re-owned to B via update", async () => {
      rejects(await T(ctx.A).update({ user_id: ctx.B.id }).eq("id", ctx.pA.id), RLS);
    });
    it("created_at cannot be rewritten", async () => {
      const before = ok(await admin.from("transactions").select("created_at").eq("id", ctx.sA.id).single()).created_at;
      ok(await T(ctx.A).update({ created_at: "2001-01-01T00:00:00Z" }).eq("id", ctx.sA.id).select());
      assert.equal(ok(await admin.from("transactions").select("created_at").eq("id", ctx.sA.id).single()).created_at, before);
    });
    it("B can delete A's shared entry; A can delete their own personal entry", async () => {
      const s = await insTx(ctx.A, { note: "to delete" });
      assert.equal(ok(await T(ctx.B).delete().eq("id", s.id).select()).length, 1);
      const p = await insTx(ctx.A, { scope: "personal", note: "to delete 2" });
      assert.equal(ok(await T(ctx.A).delete().eq("id", p.id).select()).length, 1);
    });
    it("client contract: editing a row the partner just deleted (or can't see) fails with PostgREST PGRST116 on .single()", async () => {
      const r = await insTx(ctx.A, { note: "will vanish" });
      ok(await T(ctx.B).delete().eq("id", r.id).select());
      const stale = await T(ctx.A).update({ amount: 2 }).eq("id", r.id).select().single();
      assert.equal(stale.error?.code, "PGRST116");
      const hidden = await T(ctx.B).update({ amount: 2 }).eq("id", ctx.pA.id).select().single();
      assert.equal(hidden.error?.code, "PGRST116");
    });
    it("amount: 0, negative, > cap, and numeric overflow are rejected; the cap itself is allowed", async () => {
      rejects(await T(ctx.A).insert(tx({ amount: 0 })), CHECK);
      rejects(await T(ctx.A).insert(tx({ amount: -5 })), CHECK);
      rejects(await T(ctx.A).insert(tx({ amount: 1000000000 })), /transactions_amount_max/);
      rejects(await T(ctx.A).insert(tx({ amount: 99999999999 })), /overflow|transactions_amount_max/i);
      const r = await insTx(ctx.A, { amount: 999999999.99 });
      assert.equal(Number(r.amount), 999999999.99);
      ok(await T(ctx.A).delete().eq("id", r.id).select());
    });
    it("amounts are stored with exactly 2 decimals (0.005 rounds, 0.004 -> violates > 0)", async () => {
      const r = await insTx(ctx.A, { amount: 10.005 });
      assert.match(String(r.amount), /^10(\.01|\.00)?$/);
      rejects(await T(ctx.A).insert(tx({ amount: 0.004 })), CHECK);
      ok(await T(ctx.A).delete().eq("id", r.id).select());
    });
    it("note: 200 chars ok, 201 rejected; category empty / 41 rejected", async () => {
      const r = await insTx(ctx.A, { note: "n".repeat(200) });
      ok(await T(ctx.A).delete().eq("id", r.id).select());
      rejects(await T(ctx.A).insert(tx({ note: "n".repeat(201) })), /transactions_note_len/);
      rejects(await T(ctx.A).insert(tx({ category: "" })), /transactions_category_len/);
      rejects(await T(ctx.A).insert(tx({ category: "c".repeat(41) })), /transactions_category_len/);
    });
    it("invalid kind / scope / split and out-of-range dates are rejected", async () => {
      rejects(await T(ctx.A).insert(tx({ kind: "gift" })), CHECK);
      rejects(await T(ctx.A).insert(tx({ scope: "public" })), EITHER);
      rejects(await T(ctx.A).insert(tx({ split: "third" })), CHECK);
      rejects(await T(ctx.A).insert(tx({ occurred_on: "1800-01-01" })), /transactions_date_range/);
      rejects(await T(ctx.A).insert(tx({ occurred_on: "2200-01-01" })), /transactions_date_range/);
      rejects(await T(ctx.A).insert(tx({ occurred_on: "2026-02-30" })), /date\/time field value out of range|invalid input/i);
    });
    it("leap day, month ends and far-future (<=2100) dates are accepted", async () => {
      for (const d of ["2024-02-29", "2026-01-31", "2026-12-31", "2100-12-31"]) {
        const r = await insTx(ctx.A, { occurred_on: d });
        assert.equal(r.occurred_on, d);
        ok(await T(ctx.A).delete().eq("id", r.id).select());
      }
    });
    it("income and saving kinds work in both scopes; split is stored as given", async () => {
      for (const kind of ["income", "saving"])
        for (const scope of ["shared", "personal"]) {
          const r = await insTx(ctx.A, { kind, scope, category: kind === "income" ? "salary" : "invest" });
          ok(await T(ctx.A).delete().eq("id", r.id).select());
        }
    });
    it("unknown columns / missing required fields are rejected, not silently accepted", async () => {
      const rest = { ...tx() };
      delete rest.note;
      const r = ok(await T(ctx.A).insert(rest).select().single(), "note defaults to ''");
      assert.equal(r.note, "");
      ok(await T(ctx.A).delete().eq("id", r.id).select());
      rejects(await T(ctx.A).insert({ ...tx(), extra: 1 }), /extra|column/i);
      rejects(await T(ctx.A).insert({ ...tx(), category: null }), /null value|violates not-null/i);
    });
    it("pagination: >1000 rows are capped at 1000 per request and range paging returns every row exactly once", async () => {
      const N = 2500;
      const rows = Array.from({ length: N }, (_, i) => tx({ note: "bulk", amount: 1 + (i % 7), occurred_on: `2026-01-${String(1 + (i % 28)).padStart(2, "0")}` }));
      for (let i = 0; i < N; i += 500) ok(await T(ctx.A).insert(rows.slice(i, i + 500)));
      const first = ok(await T(ctx.A).select("id").eq("note", "bulk"));
      assert.equal(first.length, 1000, "PostgREST max_rows cap");
      const ids = new Set();
      for (let from = 0; ; from += 1000) {
        const page = ok(await T(ctx.A).select("id").eq("note", "bulk").order("occurred_on", { ascending: false }).order("created_at", { ascending: false }).order("id").range(from, from + 999));
        page.forEach((r) => ids.add(r.id));
        if (page.length < 1000) break;
      }
      assert.equal(ids.size, N);
      ok(await admin.from("transactions").delete().eq("note", "bulk"));
    });
  });

  describe("goals", () => {
    it("shared goal visible to both; personal goal only to its owner", async () => {
      ctx.gS = ok(await ctx.A.client.from("goals").insert(goal({ name: "shared goal" })).select().single());
      ctx.gP = ok(await ctx.A.client.from("goals").insert(goal({ scope: "personal", user_id: ctx.A.id, name: "A secret goal" })).select().single());
      ctx.gPB = ok(await ctx.B.client.from("goals").insert(goal({ scope: "personal", user_id: ctx.B.id, name: "B secret goal" })).select().single());
      assert.ok(await seen(ctx.B, "goals", ctx.gS.id));
      assert.ok(!(await seen(ctx.B, "goals", ctx.gP.id)));
      assert.ok(!(await seen(ctx.A, "goals", ctx.gPB.id)));
      assert.ok(!(await seen(ctx.C, "goals", ctx.gS.id)));
    });
    it("B can edit/delete a shared goal but not A's personal one", async () => {
      ok(await ctx.B.client.from("goals").update({ target: 2000 }).eq("id", ctx.gS.id).select().single());
      touchesNothing(await ctx.B.client.from("goals").update({ target: 1 }).eq("id", ctx.gP.id).select());
      touchesNothing(await ctx.B.client.from("goals").delete().eq("id", ctx.gP.id).select());
    });
    it("scope/user_id consistency is enforced on insert", async () => {
      rejects(await ctx.A.client.from("goals").insert(goal({ scope: "shared", user_id: ctx.A.id })), EITHER);
      rejects(await ctx.A.client.from("goals").insert(goal({ scope: "personal", user_id: null })), EITHER);
      rejects(await ctx.A.client.from("goals").insert(goal({ scope: "personal", user_id: ctx.B.id })), RLS);
      rejects(await ctx.C.client.from("goals").insert(goal({})), RLS);
      rejects(await anon.from("goals").insert(goal({})), PERM);
    });
    it("couple_id / scope / user_id are immutable on update", async () => {
      rejects(await ctx.A.client.from("goals").update({ scope: "personal", user_id: ctx.A.id }).eq("id", ctx.gS.id), /cannot be changed/);
      rejects(await ctx.A.client.from("goals").update({ scope: "shared", user_id: null }).eq("id", ctx.gP.id), /cannot be changed/);
      rejects(await ctx.A.client.from("goals").update({ couple_id: ctx.ccid }).eq("id", ctx.gS.id), /row-level|cannot be changed/i);
    });
    it("target 0 / negative / over cap, name 61 chars / empty, bad colour / emoji, silly due dates are rejected", async () => {
      const g = (o) => ctx.A.client.from("goals").insert(goal(o));
      rejects(await g({ target: 0 }), CHECK);
      rejects(await g({ target: -1 }), CHECK);
      rejects(await g({ target: 1000000000 }), /goals_target_max/);
      rejects(await g({ name: "n".repeat(61) }), /goals_name_len/);
      rejects(await g({ name: "  " }), /goals_name_len/);
      rejects(await g({ color: "blue" }), /goals_color_fmt/);
      rejects(await g({ emoji: "e".repeat(17) }), /goals_emoji_len/);
      rejects(await g({ due_on: "1800-01-01" }), /goals_due_range/);
      rejects(await g({ due_on: "2999-01-01" }), /goals_due_range/);
    });
  });

  describe("transaction <-> goal integrity", () => {
    it("shared saving can point at a shared goal; personal saving at own personal goal", async () => {
      const a = await insTx(ctx.A, { kind: "saving", category: "short_goal", goal_id: ctx.gS.id });
      const b = await insTx(ctx.A, { kind: "saving", category: "short_goal", scope: "personal", goal_id: ctx.gP.id });
      ctx.savS = a;
      ok(await T(ctx.A).delete().eq("id", b.id).select());
    });
    it("a shared txn cannot point at a personal goal, and a personal txn cannot point at a shared goal", async () => {
      rejects(await T(ctx.A).insert(tx({ kind: "saving", goal_id: ctx.gP.id })), RLS);
      rejects(await T(ctx.A).insert(tx({ kind: "saving", scope: "personal", goal_id: ctx.gS.id })), RLS);
    });
    it("B cannot point a txn at A's personal goal (invisible to B)", async () => {
      rejects(await T(ctx.B).insert(tx({ user_id: ctx.B.id, scope: "personal", kind: "saving", goal_id: ctx.gP.id })), RLS);
      rejects(await T(ctx.B).insert(tx({ user_id: ctx.B.id, kind: "saving", goal_id: ctx.gP.id })), RLS);
    });
    it("a txn cannot point at another couple's goal", async () => {
      rejects(await T(ctx.A).insert(tx({ kind: "saving", goal_id: ctx.cGoal.id })), RLS);
      rejects(await T(ctx.C).insert(tx({ couple_id: ctx.ccid, user_id: ctx.C.id, kind: "saving", goal_id: ctx.gS.id })), RLS);
    });
    it("re-pointing an existing txn at a cross-scope or foreign goal is denied; at a matching goal is allowed", async () => {
      rejects(await T(ctx.A).update({ goal_id: ctx.gP.id }).eq("id", ctx.savS.id), RLS);
      rejects(await T(ctx.A).update({ goal_id: ctx.cGoal.id }).eq("id", ctx.savS.id), RLS);
      ok(await T(ctx.A).update({ goal_id: null }).eq("id", ctx.savS.id).select().single());
      ok(await T(ctx.B).update({ goal_id: ctx.gS.id }).eq("id", ctx.savS.id).select().single());
    });
    it("a non-existent goal id is rejected", async () => {
      rejects(await T(ctx.A).insert(tx({ kind: "saving", goal_id: crypto.randomUUID() })), /row-level|foreign key/i);
    });
    it("deleting a goal keeps the txn and nulls its goal_id", async () => {
      const g = ok(await ctx.A.client.from("goals").insert(goal({ name: "temp" })).select().single());
      const t = await insTx(ctx.A, { kind: "saving", category: "short_goal", goal_id: g.id });
      ok(await ctx.B.client.from("goals").delete().eq("id", g.id).select());
      const after = ok(await T(ctx.A).select("goal_id").eq("id", t.id).single());
      assert.equal(after.goal_id, null);
    });
    it("changing a txn's scope while linked to a goal is denied (scope must match the goal)", async () => {
      rejects(await T(ctx.B).update({ scope: "personal", user_id: ctx.B.id }).eq("id", ctx.savS.id), /Only the person|row-level/);
      rejects(await T(ctx.A).update({ scope: "personal" }).eq("id", ctx.savS.id), RLS);
    });
  });

  describe("budgets", () => {
    it("shared budget visible to both; personal budget only to owner", async () => {
      ctx.bS = ok(await ctx.A.client.from("budgets").insert(bud()).select().single());
      ctx.bP = ok(await ctx.A.client.from("budgets").insert(bud({ scope: "personal", user_id: ctx.A.id, category: "wants" })).select().single());
      assert.ok(await seen(ctx.B, "budgets", ctx.bS.id));
      assert.ok(!(await seen(ctx.B, "budgets", ctx.bP.id)));
      assert.ok(!(await seen(ctx.C, "budgets", ctx.bS.id)));
    });
    it("B can edit/delete shared budgets but not A's personal budgets (0 rows)", async () => {
      ok(await ctx.B.client.from("budgets").update({ amount: 777 }).eq("id", ctx.bS.id).select().single());
      touchesNothing(await ctx.B.client.from("budgets").update({ amount: 1 }).eq("id", ctx.bP.id).select());
      touchesNothing(await ctx.B.client.from("budgets").delete().eq("id", ctx.bP.id).select());
    });
    it("unique per (couple, category) for shared; per (user, category) for personal; same category across users is fine", async () => {
      rejects(await ctx.B.client.from("budgets").insert(bud()), /duplicate key/);
      rejects(await ctx.A.client.from("budgets").insert(bud({ scope: "personal", user_id: ctx.A.id, category: "wants" })), /duplicate key/);
      ok(await ctx.B.client.from("budgets").insert(bud({ scope: "personal", user_id: ctx.B.id, category: "wants" })));
      ok(await ctx.A.client.from("budgets").insert(bud({ category: "wants" })));
    });
    it("scope/user_id consistency + ownership on insert", async () => {
      rejects(await ctx.A.client.from("budgets").insert(bud({ category: "x1", scope: "shared", user_id: ctx.A.id })), EITHER);
      rejects(await ctx.A.client.from("budgets").insert(bud({ category: "x2", scope: "personal", user_id: null })), EITHER);
      rejects(await ctx.A.client.from("budgets").insert(bud({ category: "x3", scope: "personal", user_id: ctx.B.id })), RLS);
      rejects(await ctx.C.client.from("budgets").insert(bud({ category: "x4" })), RLS);
      rejects(await anon.from("budgets").insert(bud({ category: "x5" })), PERM);
    });
    it("couple_id / scope / user_id are immutable on update", async () => {
      rejects(await ctx.A.client.from("budgets").update({ scope: "personal", user_id: ctx.A.id }).eq("id", ctx.bS.id), /cannot be changed/);
      rejects(await ctx.A.client.from("budgets").update({ couple_id: ctx.ccid }).eq("id", ctx.bS.id), /row-level|cannot be changed/i);
    });
    it("amount: 0 allowed, negative / over cap rejected; category length enforced", async () => {
      const r = ok(await ctx.A.client.from("budgets").insert(bud({ category: "zero", amount: 0 })).select().single());
      assert.equal(Number(r.amount), 0);
      rejects(await ctx.A.client.from("budgets").insert(bud({ category: "neg", amount: -1 })), CHECK);
      rejects(await ctx.A.client.from("budgets").insert(bud({ category: "big", amount: 1000000000 })), /budgets_amount_max/);
      rejects(await ctx.A.client.from("budgets").insert(bud({ category: "" })), /budgets_category_len/);
      rejects(await ctx.A.client.from("budgets").insert(bud({ category: "c".repeat(41) })), /budgets_category_len/);
    });
  });

  describe("settlements", () => {
    it("A records paying B; B sees it; outsider and anon do not", async () => {
      ctx.st = ok(await ctx.A.client.from("settlements").insert({ couple_id: ctx.cid, from_user: ctx.A.id, to_user: ctx.B.id, amount: 120.5, settled_on: DAY }).select().single());
      assert.ok(await seen(ctx.B, "settlements", ctx.st.id));
      assert.ok(!(await seen(ctx.C, "settlements", ctx.st.id)));
      rejects(await anon.from("settlements").select("*"), PERM);
    });
    it("the creditor can record the settlement too (partner is the payer)", async () => {
      const r = ok(await ctx.A.client.from("settlements").insert({ couple_id: ctx.cid, from_user: ctx.B.id, to_user: ctx.A.id, amount: 5.25, settled_on: DAY }).select().single());
      assert.equal(r.from_user, ctx.B.id);
      assert.ok(await seen(ctx.B, "settlements", r.id));
    });
    it("an identical settlement cannot be recorded twice (double-tap / race)", async () => {
      const row = { couple_id: ctx.cid, from_user: ctx.A.id, to_user: ctx.B.id, amount: 77.7, settled_on: DAY };
      ok(await ctx.A.client.from("settlements").insert(row).select().single());
      rejects(await ctx.B.client.from("settlements").insert(row), /settlements_dedupe|duplicate key/i);
    });
    it("cannot settle with a non-member, with yourself, or in another couple", async () => {
      rejects(await ctx.A.client.from("settlements").insert({ couple_id: ctx.cid, from_user: ctx.A.id, to_user: ctx.C.id, amount: 5, settled_on: DAY }), RLS);
      rejects(await ctx.A.client.from("settlements").insert({ couple_id: ctx.cid, from_user: ctx.A.id, to_user: ctx.A.id, amount: 5, settled_on: DAY }), /row-level|check/i);
      rejects(await ctx.C.client.from("settlements").insert({ couple_id: ctx.cid, from_user: ctx.C.id, to_user: ctx.A.id, amount: 5, settled_on: DAY }), RLS);
      rejects(await ctx.A.client.from("settlements").insert({ couple_id: ctx.ccid, from_user: ctx.A.id, to_user: ctx.B.id, amount: 5, settled_on: DAY }), RLS);
      rejects(await ctx.E.client.from("settlements").insert({ couple_id: ctx.cid, from_user: ctx.E.id, to_user: ctx.A.id, amount: 5, settled_on: DAY }), RLS);
    });
    it("amount 0 / negative / over cap and silly dates are rejected", async () => {
      const s = (o) => ctx.A.client.from("settlements").insert({ couple_id: ctx.cid, from_user: ctx.A.id, to_user: ctx.B.id, amount: 5, settled_on: DAY, ...o });
      rejects(await s({ amount: 0 }), CHECK);
      rejects(await s({ amount: -3 }), CHECK);
      rejects(await s({ amount: 1000000000 }), /settlements_amount_max/);
      rejects(await s({ settled_on: "1800-01-01" }), /settlements_date_range/);
    });
    it("settlements cannot be edited (no UPDATE grant)", async () => {
      rejects(await ctx.A.client.from("settlements").update({ amount: 1 }).eq("id", ctx.st.id), PERM);
      rejects(await ctx.A.client.from("settlements").update({ from_user: ctx.B.id }).eq("id", ctx.st.id), PERM);
    });
    it("either member can undo a settlement; an outsider cannot", async () => {
      touchesNothing(await ctx.C.client.from("settlements").delete().eq("id", ctx.st.id).select());
      assert.equal(ok(await ctx.B.client.from("settlements").delete().eq("id", ctx.st.id).select()).length, 1);
    });
  });

  describe("privileges + catalog", () => {
    it("anon can reach no table at all", async () => {
      for (const t of ["profiles", "couples", "goals", "transactions", "budgets", "settlements", "join_attempts"])
        rejects(await anon.from(t).select("*").limit(1), PERM, t);
    });
    it("anon cannot execute any helper/RPC", async () => {
      for (const f of ["my_couple_id", "in_my_couple", "create_couple", "join_couple", "handle_new_user", "guard_txn_update", "guard_owner_cols"])
        denied(await anon.rpc(f, {}), f);
    });
    it("signed-in users cannot call trigger functions as RPC", async () => {
      for (const f of ["handle_new_user", "guard_txn_update", "guard_owner_cols"]) denied(await ctx.A.client.rpc(f, {}), f);
    });
    it("my_couple_id() returns the caller's own couple only", async () => {
      assert.equal(ok(await ctx.A.client.rpc("my_couple_id")), ctx.cid);
      assert.equal(ok(await ctx.C.client.rpc("my_couple_id")), ctx.ccid);
      assert.equal(ok(await ctx.E.client.rpc("my_couple_id")), null);
    });
    it("in_my_couple() is true for the partner, false for outsiders (no cross-couple oracle)", async () => {
      assert.equal(ok(await ctx.A.client.rpc("in_my_couple", { p_user: ctx.B.id })), true);
      assert.equal(ok(await ctx.A.client.rpc("in_my_couple", { p_user: ctx.C.id })), false);
      assert.equal(ok(await ctx.E.client.rpc("in_my_couple", { p_user: ctx.A.id })), false);
    });
    it("every public table has RLS enabled", (t) => {
      const r = psql("select count(*) from pg_tables where schemaname='public' and not rowsecurity");
      if (r === null) return t.skip("docker/psql unavailable");
      assert.equal(r, "0");
    });
    it("every SECURITY DEFINER function pins search_path", (t) => {
      const r = psql("select count(*) from pg_proc p where p.pronamespace='public'::regnamespace and p.prosecdef and not coalesce(p.proconfig::text,'') like '%search_path%'");
      if (r === null) return t.skip("docker/psql unavailable");
      assert.equal(r, "0");
    });
    it("anon has EXECUTE on no public function; authenticated only on the four helpers", (t) => {
      const a = psql("select string_agg(proname, ',') from pg_proc where pronamespace='public'::regnamespace and has_function_privilege('anon', oid, 'execute')");
      if (a === null) return t.skip("docker/psql unavailable");
      assert.equal(a, "");
      const u = psql("select string_agg(proname, ',' order by proname) from pg_proc where pronamespace='public'::regnamespace and has_function_privilege('authenticated', oid, 'execute')");
      assert.equal(u, "create_couple,in_my_couple,join_couple,my_couple_id");
    });
    it("anon has no table grants; authenticated has none on join_attempts and no DELETE on profiles/couples", (t) => {
      const a = psql("select count(*) from information_schema.role_table_grants where grantee='anon' and table_schema='public'");
      if (a === null) return t.skip("docker/psql unavailable");
      assert.equal(a, "0");
      assert.equal(psql("select has_table_privilege('authenticated','public.join_attempts','select,insert,update,delete')"), "f");
      assert.equal(psql("select has_table_privilege('authenticated','public.profiles','delete') or has_table_privilege('authenticated','public.couples','delete') or has_table_privilege('authenticated','public.couples','insert')"), "f");
    });
    it("realtime publication carries the four synced tables with full replica identity", (t) => {
      const r = psql("select string_agg(tablename, ',' order by tablename) from pg_publication_tables where pubname='supabase_realtime' and schemaname='public'");
      if (r === null) return t.skip("docker/psql unavailable");
      assert.equal(r, "budgets,goals,settlements,transactions");
      assert.equal(psql("select count(*) from pg_class where relnamespace='public'::regnamespace and relname in ('transactions','budgets','goals','settlements') and relreplident='f'"), "4");
    });
    it("signed-out client and bad JWT get nothing", async () => {
      const bad = newClient();
      await bad.auth.setSession({ access_token: "x.y.z", refresh_token: "r" }).catch(() => {});
      rejects(await bad.from("transactions").select("*"), /permission denied|JWT/i);
    });
  });
});
