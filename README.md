# Tandem

A playful budget tracker for couples. Each partner gets:

- **Us**: a shared tracker (who paid, split 50/50 / just one person / all the other, settle-up balance)
- **Me**: a private tracker only they can see (enforced by Postgres row-level security, not just the UI)

Mobile-first (installable as a PWA), with donut / bar / pace charts, monthly budgets per category, savings goals,
and categories taken from the original `Couple_Budget_Tracker.xlsx` (income, spending groups, savings & investments tracked separately).

Stack: Next.js 16 (App Router) + Tailwind v4 + Supabase (Auth, Postgres, Realtime). Deploys to Vercel (Node 22+).

## Run it locally

```bash
npm install
npm run dev        # http://localhost:3000
```

With no Supabase variables, `npm run dev` runs in **demo mode**: seeded sample data, stored in your browser only, no accounts.
Open it on your phone via the Network URL that `next dev` prints (demo mode works over plain http).

A **production** build (`npm run build && npm start`) refuses to fall back to demo mode: with the Supabase variables
missing it shows a "Tandem isn't configured" screen. To ship or test the sample-data demo on purpose, build with
`NEXT_PUBLIC_DEMO_MODE=1`.

### Run it against a real (local) Supabase

Needs Docker Desktop.

```bash
npx supabase start          # applies supabase/migrations automatically
npx supabase status         # copy API URL + anon key
cp .env.example .env.local  # then paste the two values in (Windows: copy .env.example .env.local)
npm run dev
```

Create two accounts in two browsers, start a couple in one, join with the invite code in the other.
Auth emails are disabled locally (no confirmation step). Stop the stack with `npx supabase stop`.

### Tests

```bash
npm test            # unit tests (calc, format, csv, ids), no services needed
npm run test:db     # RLS / RPC / realtime suite, needs `npx supabase start` (~80 s)
```

## Go live

1. **Supabase**: create a project at supabase.com, then
   ```bash
   npx supabase login
   npx supabase link --project-ref <ref>
   npx supabase db push
   ```
   Details, dashboard settings and caveats (including why you must **not** run `supabase config push`): `supabase/README.md`.
2. **Supabase > Authentication > URL Configuration**: set *Site URL* to your Vercel URL and add it to *Redirect URLs*.
   Email confirmation is on by default in hosted projects; the app shows a "check your inbox" step, and after tapping the
   link the user comes back and signs in. Raise the minimum password length (8+) and configure custom SMTP before real users sign up.
3. **Git**: push this repo to GitHub (`.env.local` is git-ignored).
4. **Vercel**: import the repo, add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` for **Production and Preview**
   (Supabase > Project Settings > API), deploy. These values are baked in at build time: change them, then redeploy.

The anon key is safe to expose: every table is protected by row-level security. Never put the service-role key in Vercel's `NEXT_PUBLIC_*` variables.

## Layout

| Path | What |
| --- | --- |
| `src/app/(app)/*` | Home, Activity, Stats, Plan (budgets + goals), Settings |
| `src/components/charts.tsx` | Hand-rolled SVG donut, bars, pace line, rings |
| `src/components/AddSheet.tsx` | Add / edit entry sheet with number pad |
| `src/lib/backend/` | `Backend` interface, `demo.ts` (localStorage), `supabase.ts`, `index.ts` (picks one; production guard) |
| `src/lib/store.tsx` | App state: session, snapshot, refresh/realtime, mutations |
| `src/lib/calc.ts` | All aggregation + settle-up maths (integer cents) |
| `src/lib/categories.ts` | Category groups (edit here to change the taxonomy) |
| `supabase/migrations` | Schema, RLS policies, invite-code RPCs, hardening |
| `supabase/tests` | Database test suite (`npm run test:db`) |
