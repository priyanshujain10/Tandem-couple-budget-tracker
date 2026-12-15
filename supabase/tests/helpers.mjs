// Shared helpers for the DB suites. Needs the local stack: `npx supabase start`.
// Override with SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY. Keys are never printed.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

function loadEnv() {
  const { SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (SUPABASE_URL && SUPABASE_ANON_KEY && SUPABASE_SERVICE_ROLE_KEY)
    return { url: SUPABASE_URL, anon: SUPABASE_ANON_KEY, service: SUPABASE_SERVICE_ROLE_KEY };
  let out;
  try {
    out = execFileSync("npx", ["supabase", "status", "-o", "json"], { encoding: "utf8", shell: true, stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    throw new Error("Local Supabase is not running. Start it with `npx supabase start` (Docker Desktop must be running).");
  }
  const j = JSON.parse(out.slice(out.indexOf("{")));
  return { url: j.API_URL, anon: j.ANON_KEY, service: j.SERVICE_ROLE_KEY };
}

export const env = loadEnv();
export const RUN = randomUUID().slice(0, 8);
const PASSWORD = "Test-pass-123";

const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
export const newClient = (key = env.anon) => createClient(env.url, key, opts);
export const admin = newClient(env.service);
export const anon = newClient();

const created = [];
export async function makeUser(tag, metadata = { display_name: tag }) {
  const email = `${tag.toLowerCase().replace(/[^a-z0-9]/g, "")}-${RUN}@tandem.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: metadata });
  assert.equal(error, null, `createUser ${tag}: ${error?.message}`);
  created.push(data.user.id);
  const client = newClient();
  const s = await client.auth.signInWithPassword({ email, password: PASSWORD });
  assert.equal(s.error, null, `signIn ${tag}: ${s.error?.message}`);
  return { id: data.user.id, email, password: PASSWORD, client };
}

/** Deletes everything this run created (couples cascade to their rows, users cascade to profiles). */
export async function cleanup() {
  if (!created.length) return;
  const { data } = await admin.from("profiles").select("couple_id").in("id", created);
  const couples = [...new Set((data ?? []).map((p) => p.couple_id).filter(Boolean))];
  if (couples.length) await admin.from("couples").delete().in("id", couples);
  for (const id of created) await admin.auth.admin.deleteUser(id);
  created.length = 0;
}

/** Result helpers: PostgREST returns { data, error }. */
export const ok = (res, msg = "") => {
  assert.equal(res.error, null, `${msg} unexpected error: ${res.error?.message}`);
  return res.data;
};
export const denied = (res, msg = "") => {
  assert.ok(res.error, `${msg} expected an error but the call succeeded (data=${JSON.stringify(res.data)?.slice(0, 120)})`);
  return res.error;
};
export const rejects = (res, re, msg = "") => {
  const e = denied(res, msg);
  assert.match(e.message, re, `${msg} wrong error: ${e.message}`);
};
/** An RLS-filtered UPDATE/DELETE succeeds but touches nothing. */
export const touchesNothing = (res, msg = "") => {
  assert.equal(res.error, null, `${msg} unexpected error: ${res.error?.message}`);
  assert.equal((res.data ?? []).length, 0, `${msg} expected 0 affected rows, got ${(res.data ?? []).length}`);
};

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Optional catalog queries through the db container (skipped when Docker/psql is unavailable). */
export function psql(sql) {
  const container = process.env.DB_CONTAINER ?? "supabase_db_budget-tracker";
  try {
    return execFileSync("docker", ["exec", container, "psql", "-U", "postgres", "-At", "-F", "|", "-c", sql], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return null;
  }
}
