-- Tandem: couple budget tracker schema.
-- Privacy model: `personal` rows belong to one person and are invisible to their partner (enforced by RLS).

-- ───────── tables ─────────

create table public.couples (
  id           uuid primary key default gen_random_uuid(),
  name         text not null default 'Us',
  invite_code  text not null unique,
  currency     text not null default 'INR',
  created_at   timestamptz not null default now()
);

create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  display_name  text not null,
  emoji         text not null default '😎',
  color         text not null default '#FF4D8D',
  couple_id     uuid references public.couples (id) on delete set null,
  created_at    timestamptz not null default now()
);
create index profiles_couple_idx on public.profiles (couple_id);

create table public.goals (
  id          uuid primary key default gen_random_uuid(),
  couple_id   uuid not null references public.couples (id) on delete cascade,
  scope       text not null check (scope in ('shared', 'personal')),
  user_id     uuid references public.profiles (id) on delete cascade,
  name        text not null,
  emoji       text not null default '🎯',
  color       text not null default '#FF4D8D',
  target      numeric(12, 2) not null check (target > 0),
  due_on      date,
  created_at  timestamptz not null default now(),
  check ((scope = 'shared' and user_id is null) or (scope = 'personal' and user_id is not null))
);
create index goals_couple_idx on public.goals (couple_id);

create table public.transactions (
  id           uuid primary key default gen_random_uuid(),
  couple_id    uuid not null references public.couples (id) on delete cascade,
  scope        text not null check (scope in ('shared', 'personal')),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  kind         text not null check (kind in ('expense', 'income', 'saving')),
  amount       numeric(12, 2) not null check (amount > 0),
  category     text not null,
  note         text not null default '',
  occurred_on  date not null,
  split        text not null default 'equal' check (split in ('equal', 'payer', 'other')),
  goal_id      uuid references public.goals (id) on delete set null,
  created_at   timestamptz not null default now()
);
create index transactions_couple_date_idx on public.transactions (couple_id, occurred_on desc);
create index transactions_user_idx on public.transactions (user_id);
create index transactions_goal_idx on public.transactions (goal_id) where goal_id is not null;

create table public.budgets (
  id          uuid primary key default gen_random_uuid(),
  couple_id   uuid not null references public.couples (id) on delete cascade,
  scope       text not null check (scope in ('shared', 'personal')),
  user_id     uuid references public.profiles (id) on delete cascade,
  category    text not null,
  amount      numeric(12, 2) not null check (amount >= 0),
  check ((scope = 'shared' and user_id is null) or (scope = 'personal' and user_id is not null))
);
create unique index budgets_shared_uniq on public.budgets (couple_id, category) where scope = 'shared';
create unique index budgets_personal_uniq on public.budgets (couple_id, user_id, category) where scope = 'personal';

create table public.settlements (
  id          uuid primary key default gen_random_uuid(),
  couple_id   uuid not null references public.couples (id) on delete cascade,
  from_user   uuid not null references public.profiles (id) on delete cascade,
  to_user     uuid not null references public.profiles (id) on delete cascade,
  amount      numeric(12, 2) not null check (amount > 0),
  settled_on  date not null,
  created_at  timestamptz not null default now(),
  check (from_user <> to_user)
);
create index settlements_couple_idx on public.settlements (couple_id, settled_on desc);

-- ───────── helpers ─────────

create function public.my_couple_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select couple_id from public.profiles where id = auth.uid()
$$;

create function public.in_my_couple(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = p_user and couple_id is not null and couple_id = public.my_couple_id()
  )
$$;

-- new auth user -> profile row
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), nullif(split_part(coalesce(new.email, ''), '@', 1), ''), 'Me')
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ───────── couple RPCs (the only way to create / join a couple) ─────────

create function public.create_couple(p_name text, p_currency text) returns public.couples
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- 32 chars, no 0/O/1/I
  code text;
  bytes bytea;
  c public.couples;
begin
  if uid is null then raise exception 'Not signed in'; end if;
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
  insert into public.couples (name, currency, invite_code)
  values (coalesce(nullif(trim(p_name), ''), 'Us'), coalesce(nullif(trim(p_currency), ''), 'INR'), code)
  returning * into c;
  update public.profiles set couple_id = c.id where id = uid;
  return c;
end $$;

create function public.join_couple(p_code text) returns public.couples
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  c public.couples;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  if exists (select 1 from public.profiles where id = uid and couple_id is not null) then
    raise exception 'You are already in a couple';
  end if;
  select * into c from public.couples where invite_code = upper(trim(coalesce(p_code, ''))) for update;
  if not found then raise exception 'Invite code not found'; end if;
  if (select count(*) from public.profiles where couple_id = c.id) >= 2 then
    raise exception 'This couple already has two people';
  end if;
  update public.profiles set couple_id = c.id where id = uid;
  return c;
end $$;

-- ───────── privileges ─────────

revoke all on public.couples, public.profiles, public.goals, public.transactions, public.budgets, public.settlements from anon, authenticated;

grant select on public.couples to authenticated;
grant update (name, currency) on public.couples to authenticated;

grant select on public.profiles to authenticated;
grant update (display_name, emoji, color) on public.profiles to authenticated;

grant select, insert, update, delete on public.goals, public.transactions, public.budgets to authenticated;
grant select, insert, delete on public.settlements to authenticated;

revoke execute on function public.my_couple_id(), public.in_my_couple(uuid), public.create_couple(text, text), public.join_couple(text) from public, anon;
grant execute on function public.my_couple_id(), public.in_my_couple(uuid), public.create_couple(text, text), public.join_couple(text) to authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- ───────── row level security ─────────

alter table public.couples      enable row level security;
alter table public.profiles     enable row level security;
alter table public.goals        enable row level security;
alter table public.transactions enable row level security;
alter table public.budgets      enable row level security;
alter table public.settlements  enable row level security;

create policy couples_select on public.couples for select to authenticated
  using (id = public.my_couple_id());
create policy couples_update on public.couples for update to authenticated
  using (id = public.my_couple_id()) with check (id = public.my_couple_id());

create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or couple_id = public.my_couple_id());
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- goals
create policy goals_select on public.goals for select to authenticated
  using (couple_id = public.my_couple_id() and (scope = 'shared' or user_id = auth.uid()));
create policy goals_insert on public.goals for insert to authenticated
  with check (couple_id = public.my_couple_id()
    and ((scope = 'shared' and user_id is null) or (scope = 'personal' and user_id = auth.uid())));
create policy goals_update on public.goals for update to authenticated
  using (couple_id = public.my_couple_id() and (scope = 'shared' or user_id = auth.uid()))
  with check (couple_id = public.my_couple_id()
    and ((scope = 'shared' and user_id is null) or (scope = 'personal' and user_id = auth.uid())));
create policy goals_delete on public.goals for delete to authenticated
  using (couple_id = public.my_couple_id() and (scope = 'shared' or user_id = auth.uid()));

-- budgets
create policy budgets_select on public.budgets for select to authenticated
  using (couple_id = public.my_couple_id() and (scope = 'shared' or user_id = auth.uid()));
create policy budgets_insert on public.budgets for insert to authenticated
  with check (couple_id = public.my_couple_id()
    and ((scope = 'shared' and user_id is null) or (scope = 'personal' and user_id = auth.uid())));
create policy budgets_update on public.budgets for update to authenticated
  using (couple_id = public.my_couple_id() and (scope = 'shared' or user_id = auth.uid()))
  with check (couple_id = public.my_couple_id()
    and ((scope = 'shared' and user_id is null) or (scope = 'personal' and user_id = auth.uid())));
create policy budgets_delete on public.budgets for delete to authenticated
  using (couple_id = public.my_couple_id() and (scope = 'shared' or user_id = auth.uid()));

-- transactions (a linked goal must be visible to the caller and have the same scope)
create policy transactions_select on public.transactions for select to authenticated
  using (couple_id = public.my_couple_id() and (scope = 'shared' or user_id = auth.uid()));
create policy transactions_insert on public.transactions for insert to authenticated
  with check (couple_id = public.my_couple_id()
    and ((scope = 'personal' and user_id = auth.uid()) or (scope = 'shared' and public.in_my_couple(user_id)))
    and (goal_id is null or exists (
      select 1 from public.goals g where g.id = transactions.goal_id and g.couple_id = transactions.couple_id and g.scope = transactions.scope)));
create policy transactions_update on public.transactions for update to authenticated
  using (couple_id = public.my_couple_id() and (scope = 'shared' or user_id = auth.uid()))
  with check (couple_id = public.my_couple_id()
    and ((scope = 'personal' and user_id = auth.uid()) or (scope = 'shared' and public.in_my_couple(user_id)))
    and (goal_id is null or exists (
      select 1 from public.goals g where g.id = transactions.goal_id and g.couple_id = transactions.couple_id and g.scope = transactions.scope)));
create policy transactions_delete on public.transactions for delete to authenticated
  using (couple_id = public.my_couple_id() and (scope = 'shared' or user_id = auth.uid()));

-- settlements
create policy settlements_select on public.settlements for select to authenticated
  using (couple_id = public.my_couple_id());
create policy settlements_insert on public.settlements for insert to authenticated
  with check (couple_id = public.my_couple_id() and from_user = auth.uid() and public.in_my_couple(to_user));
create policy settlements_delete on public.settlements for delete to authenticated
  using (couple_id = public.my_couple_id());

-- ───────── realtime ─────────

alter table public.transactions replica identity full;
alter table public.budgets      replica identity full;
alter table public.goals        replica identity full;
alter table public.settlements  replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.transactions, public.budgets, public.goals, public.settlements;
  end if;
end $$;
