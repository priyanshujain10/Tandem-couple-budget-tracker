-- Settle-up fixes found by end-to-end testing.
-- 1) The person who is OWED money also needs to be able to tap "Mark as settled": either member may record a
--    settlement, as long as both ends are members of the caller's couple.
-- 2) A double-tap (or both partners tapping at once) must not create two identical settlements, which would flip the balance.

drop policy if exists settlements_insert on public.settlements;
create policy settlements_insert on public.settlements for insert to authenticated
  with check (couple_id = public.my_couple_id() and public.in_my_couple(from_user) and public.in_my_couple(to_user));

create unique index if not exists settlements_dedupe
  on public.settlements (couple_id, from_user, to_user, amount, settled_on);
