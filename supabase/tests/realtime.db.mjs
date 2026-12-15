// Realtime behaviour as the app uses it (postgres_changes, filter couple_id=eq.X). Run via `npm run test:db`.
// Documents Supabase Realtime facts: INSERT/UPDATE are RLS-filtered per subscriber; DELETE is NOT (id-only payload).
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { cleanup, makeUser, ok, sleep } from "./helpers.mjs";

const ctx = {};
const log = { Bf: [], Bu: [], Cf: [], Cu: [], A: [] };
const rec = (key) => (p) => log[key].push({ type: p.eventType, note: p.new?.note, oldKeys: Object.keys(p.old ?? {}).sort(), id: (p.new?.id ?? p.old?.id) });
const waitFor = async (fn, ms = 6000) => {
  for (let t = 0; t < ms; t += 100) { if (fn()) return true; await sleep(100); }
  return false;
};
const base = () => ({ couple_id: ctx.cid, kind: "expense", amount: 5, category: "groceries", occurred_on: "2026-03-15", split: "equal" });
const ins = async (scope, note) => ok(await ctx.A.client.from("transactions").insert({ ...base(), scope, user_id: ctx.A.id, note }).select().single());
const types = (key, id) => log[key].filter((e) => e.id === id).map((e) => e.type);

function subscribe(client, key, filter) {
  const ch = client.channel(`t-${key}-${Math.random()}`).on("postgres_changes", { event: "*", schema: "public", table: "transactions", ...(filter ? { filter } : {}) }, rec(key));
  return new Promise((res, rej) => {
    ch.subscribe((s) => { if (s === "SUBSCRIBED") res(ch); if (s === "CHANNEL_ERROR" || s === "TIMED_OUT") rej(new Error(s)); });
  });
}

describe("realtime", { concurrency: false }, () => {
  before(async () => {
    [ctx.A, ctx.B, ctx.C] = await Promise.all([makeUser("rta"), makeUser("rtb"), makeUser("rtc")]);
    const a = ok(await ctx.A.client.rpc("create_couple", { p_name: "rt", p_currency: "INR" }));
    ctx.cid = a.id;
    ok(await ctx.B.client.rpc("join_couple", { p_code: a.invite_code }));
    const c = ok(await ctx.C.client.rpc("create_couple", { p_name: "rt-other", p_currency: "INR" }));
    ctx.ccid = c.id;
    ctx.chans = [
      await subscribe(ctx.B.client, "Bf", `couple_id=eq.${ctx.cid}`),
      await subscribe(ctx.B.client, "Bu"),
      await subscribe(ctx.C.client, "Cf", `couple_id=eq.${ctx.cid}`),
      await subscribe(ctx.C.client, "Cu"),
      await subscribe(ctx.A.client, "A", `couple_id=eq.${ctx.cid}`),
    ];
    await sleep(3000); // events right after SUBSCRIBED can be lost; the app should refresh after subscribing
    ctx.s1 = await ins("shared", "S1");
    ctx.p1 = await ins("personal", "P1");
    await sleep(1500);
    await ctx.A.client.from("transactions").update({ note: "S1b" }).eq("id", ctx.s1.id);
    await ctx.A.client.from("transactions").update({ note: "P1b" }).eq("id", ctx.p1.id);
    await sleep(1500);
    await ctx.A.client.from("transactions").delete().eq("id", ctx.s1.id);
    await ctx.A.client.from("transactions").delete().eq("id", ctx.p1.id);
    await waitFor(() => types("Bf", ctx.p1.id).includes("DELETE") && types("A", ctx.p1.id).includes("DELETE"));
    await sleep(1500);
  });
  after(async () => { for (const c of ctx.chans ?? []) await c.unsubscribe(); await cleanup(); });

  it("partner (filtered) receives INSERT and UPDATE of a shared row", () => {
    assert.deepEqual(types("Bf", ctx.s1.id).slice(0, 2), ["INSERT", "UPDATE"]);
  });
  it("partner (filtered and unfiltered) never receives INSERT/UPDATE of the other's personal row", () => {
    assert.deepEqual(types("Bf", ctx.p1.id).filter((t) => t !== "DELETE"), []);
    assert.deepEqual(types("Bu", ctx.p1.id).filter((t) => t !== "DELETE"), []);
  });
  it("the owner receives their own personal INSERT/UPDATE", () => {
    assert.deepEqual(types("A", ctx.p1.id).slice(0, 2), ["INSERT", "UPDATE"]);
  });
  it("partner receives DELETE of a shared row (so remote deletes do propagate)", () => {
    assert.ok(types("Bf", ctx.s1.id).includes("DELETE"));
  });
  it("outsider never receives INSERT/UPDATE of the couple's rows, filtered or not", () => {
    for (const k of ["Cf", "Cu"]) for (const id of [ctx.s1.id, ctx.p1.id]) assert.deepEqual(types(k, id).filter((t) => t !== "DELETE"), [], `${k}:${id}`);
    assert.ok(log.Cf.concat(log.Cu).every((e) => !e.note), "no row content is ever delivered to the outsider");
  });
  it("KNOWN LIMITATION: DELETE events ignore the couple filter and RLS, but carry only the row id", () => {
    const leaked = [...log.Bf, ...log.Cf, ...log.Cu].filter((e) => e.type === "DELETE");
    assert.ok(leaked.some((e) => e.id === ctx.p1.id), "partner/outsider are told that *some* row id was deleted (no content)");
    for (const e of leaked) assert.deepEqual(e.oldKeys, ["id"], "DELETE payload must be id-only");
  });
});
