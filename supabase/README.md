# Supabase (Postgres + Auth + Realtime) for Tandem

| Path | What |
| --- | --- |
| `migrations/20260101000000_init.sql` | Tables, RLS policies, `create_couple` / `join_couple` RPCs, realtime publication |
| `migrations/20260101000100_hardening.sql` | Length/format limits, immutable owner columns, invite-code lockout (`join_attempts`) |
| `tests/` | Re-runnable RLS / RPC / realtime suite (`npm run test:db`) |
| `config.jsonc` | Local-stack settings only (see below) |

Never edit a migration that has been pushed to a hosted project. Add a new file with a later timestamp instead.

## Local stack

```bash
npx supabase start        # needs Docker Desktop running; applies migrations/
npx supabase status       # API URL + anon key for .env.local
npx supabase db reset     # wipe + re-apply every migration (do this after adding a migration)
npx supabase stop         # stop the containers
```

### `config.jsonc` vs `config.toml`

The installed Supabase CLI (3.x) generates and reads **`supabase/config.jsonc`**; `supabase start` / `db reset` here use it
(verified: the stack comes up with the `project_id` from that file). Older CLIs only know `config.toml`. If you use an older CLI,
run `npx supabase@latest ...` (the CLI is not a project dependency, so `npx` fetches whatever is current).

`config.jsonc` only configures the **local** stack. `supabase db push` ignores it. Hosted Auth settings are *not* taken from it
unless you run `supabase config push`. **Do not run `config push` as-is**: it would push `site_url = http://localhost:3000`
and `enable_confirmations = false` to your production project.

## Tests

```bash
npm run test:db     # ~80 s; needs the local stack running. Creates throw-away users and deletes them afterwards.
```

Covers every table policy for partner A, partner B, an outsider, a couple-less user and anon, the RPCs (including the
brute-force lockout and a join race), constraint limits, goal/transaction cross-reference integrity, privilege catalog checks
and Realtime delivery. Keys are read from `npx supabase status` (override with `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`; set `DB_CONTAINER` if your project id is not `budget-tracker`). Catalog checks are skipped
when Docker is unavailable.

## Contracts the client relies on

- `join_couple(p_code)` returns a couple row. **Unknown code and "couple already has two people" both return a row whose
  `id` is `null`** (not an error). Treat `data?.id == null` as "code didn't work". After 5 such failures in 15 minutes the RPC
  raises `Too many attempts. Try again in 15 minutes.`
- `create_couple` raises `Unsupported currency` for anything that is not three upper-case letters (lower case is accepted and upper-cased).
- Editing a row that was deleted by the partner (or is invisible to you) fails with PostgREST code `PGRST116` when you use `.select().single()`.
- Check-constraint names to map to friendly messages: `transactions_amount_max`, `transactions_note_len`, `transactions_date_range`,
  `budgets_amount_max`, `goals_target_max`, `goals_name_len`, `settlements_amount_max`, `profiles_display_name_len`, `couples_name_len`.
- PostgREST returns at most 1000 rows per request; the app pages with `.range()`.

## Deploying to a hosted project

```bash
npx supabase login
npx supabase link --project-ref <ref>
npx supabase db push        # applies both migrations; nothing local-only is required
```

Then, in the dashboard:

1. **Authentication > URL Configuration**: *Site URL* = your Vercel URL; add it (and any preview URLs) to *Redirect URLs*. Confirmation links go to the Site URL.
2. **Authentication > Providers > Email**: keep *Confirm email* ON; raise *Minimum password length* (8+ recommended).
3. **Authentication > Rate limits / Attack protection**: enable CAPTCHA if possible (it is the only limit on mass account creation, which is the
   remaining way to brute-force invite codes). The built-in email sender is heavily rate-limited: configure custom SMTP before real users sign up.
4. **Database > Replication**: `supabase_realtime` should already list transactions, budgets, goals, settlements (the migration adds them).
5. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in Vercel. Never ship the service-role/secret key to the browser.

Only verifiable after deploying: email confirmation round-trip and redirect, hosted Realtime delivery (and its per-project connection limits),
SMTP delivery, auth rate limits, CAPTCHA.
