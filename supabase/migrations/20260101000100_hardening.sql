-- Tandem hardening: input limits, immutable ownership columns, invite-code brute-force lockout.
-- Forward-only fix-ups on top of 20260101000000_init.sql. Safe on a fresh hosted project (no local-only settings).

-- ───────── format / length limits ─────────
-- Named so the client can map violations to friendly messages.

alter table public.profiles
  add constraint profiles_display_name_len check (char_length(btrim(display_name)) between 1 and 40),
  add constraint profiles_emoji_len        check (char_length(emoji) between 1 and 16),
  add constraint profiles_color_fmt        check (color ~ '^#[0-9a-fA-F]{6}$');

alter table public.couples
  add constraint couples_name_len    check (char_length(btrim(name)) between 1 and 60),
  add constraint couples_currency_fmt check (currency ~ '^[A-Z]{3}$'),
  add constraint couples_code_fmt    check (invite_code ~ '^[A-HJ-NP-Z2-9]{6}$');

alter table public.goals
  add constraint goals_name_len   check (char_length(btrim(name)) between 1 and 60),
  add constraint goals_emoji_len  check (char_length(emoji) between 1 and 16),
  add constraint goals_color_fmt  check (color ~ '^#[0-9a-fA-F]{6}$'),
  add constraint goals_target_max check (target <= 999999999.99),
  add constraint goals_due_range  check (due_on is null or due_on between date '1990-01-01' and date '2100-12-31');

alter table public.transactions
  add constraint transactions_note_len     check (char_length(note) <= 200),
  add constraint transactions_category_len check (char_length(category) between 1 and 40),
  add constraint transactions_amount_max   check (amount <= 999999999.99),
  add constraint transactions_date_range   check (occurred_on between date '1990-01-01' and date '2100-12-31');

alter table public.budgets
  add constraint budgets_category_len check (char_length(category) between 1 and 40),
  add constraint budgets_amount_max   check (amount <= 999999999.99);

alter table public.settlements
  add constraint settlements_amount_max check (amount <= 999999999.99),
  add constraint settlements_date_range check (settled_on between date '1990-01-01' and date '2100-12-31');

-- ───────── signup must never fail on a long name ─────────

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(
      coalesce(
        nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
        nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
        'Me'
      ),
      40
    )
  );
  return new;
end $$;

-- ───────── immutable ownership columns ─────────

create function public.guard_txn_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.couple_id is distinct from old.couple_id then
    raise exception 'Entries cannot move between couples';
  end if;
  -- a partner may edit a shared entry, but may not pull it into their own private space
  if auth.uid() is not null and old.scope = 'shared' and new.scope = 'personal' and old.user_id <> auth.uid() then
    raise exception 'Only the person who paid can make a shared entry private';
  end if;
  new.created_at := old.created_at;
  return new;
end $$;

create trigger transactions_guard_update
  before update on public.transactions
  for each row execute function public.guard_txn_update();

create function public.guard_owner_cols() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.couple_id is distinct from old.couple_id
     or new.scope is distinct from old.scope
     or new.user_id is distinct from old.user_id then
    raise exception 'Couple, scope and owner cannot be changed';
  end if;
  return new;
end $$;

create trigger goals_guard_update
  before update on public.goals
  for each row execute function public.guard_owner_cols();

create trigger budgets_guard_update
  before update on public.budgets
  for each row execute function public.guard_owner_cols();

revoke execute on function public.guard_txn_update(), public.guard_owner_cols() from public, anon, authenticated;

-- ───────── invite code brute-force lockout ─────────
-- Failed joins are recorded, so the RPC returns NULL (instead of raising, which would roll the record back).

create table public.join_attempts (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  attempted_at  timestamptz not null default now()
);
create index join_attempts_user_idx on public.join_attempts (user_id, attempted_at desc);
alter table public.join_attempts enable row level security;
revoke all on public.join_attempts from anon, authenticated;

create or replace function public.create_couple(p_name text, p_currency text) returns public.couples
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- 32 chars, no 0/O/1/I
  code text;
  bytes bytea;
  nm text := left(coalesce(nullif(btrim(p_name), ''), 'Us'), 60);
  cur text := upper(coalesce(nullif(btrim(p_currency), ''), 'INR'));
  c public.couples;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  if cur !~ '^[A-Z]{3}$' then raise exception 'Unsupported currency'; end if;
  if exists (select 1 from public.profiles where id = uid and couple_id is not null) then
    raise exception 'You are already in a couple';
  end if;
  loop
    bytes := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    code := '';
    for i in 0..5 loop
      code := code || substr(alphabet, 1 + (get_byte(bytes, i) % 32), 1);
    end loop;
    exit when not exists (select 1 from public.couples where invite_code = code);
  end loop;
  insert into public.couples (name, currency, invite_code) values (nm, cur, code) returning * into c;
  update public.profiles set couple_id = c.id where id = uid;
  return c;
end $$;

-- Returns the couple on success, NULL when the code is unknown OR the couple is already full
-- (deliberately indistinguishable, and both count towards the lockout). Raises when locked out.
create or replace function public.join_couple(p_code text) returns public.couples
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  code text := upper(btrim(coalesce(p_code, '')));
  c public.couples;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  if exists (select 1 from public.profiles where id = uid and couple_id is not null) then
    raise exception 'You are already in a couple';
  end if;

  delete from public.join_attempts where attempted_at < now() - interval '1 day';
  if (select count(*) from public.join_attempts where user_id = uid and attempted_at > now() - interval '15 minutes') >= 5 then
    raise exception 'Too many attempts. Try again in 15 minutes.';
  end if;

  if code ~ '^[A-HJ-NP-Z2-9]{6}$' then
    select * into c from public.couples where invite_code = code for update;
  end if;

  if c.id is null or (select count(*) from public.profiles where couple_id = c.id) >= 2 then
    insert into public.join_attempts (user_id) values (uid);
    return null;
  end if;

  update public.profiles set couple_id = c.id where id = uid;
  return c;
end $$;

revoke execute on function public.create_couple(text, text), public.join_couple(text) from public, anon;
grant  execute on function public.create_couple(text, text), public.join_couple(text) to authenticated;
