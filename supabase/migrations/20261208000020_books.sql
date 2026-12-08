-- =========================================================
-- MuneemX — Cash book, bank book, excise accounts (RSBCL / RSGSM VAN, IEMS wallet), closing the books
--   Sales, udhar received and expenses post themselves (read from their own tables).
--   ledger_entries holds everything else: cash → bank deposits, VAN transfers, excise challans,
--   refunds, loading charges, TCS, purchase debits, other income / payments.
-- =========================================================

create table if not exists public.book_openings (
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  shop_id    uuid not null references public.shops(id) on delete cascade,
  account    text not null check (account in ('cash','bank','RSBCL','RSGSM','IEMS')),
  amount     numeric(14,2) not null default 0,
  as_of      date not null,
  updated_at timestamptz not null default now(),
  primary key (shop_id, account)
);
alter table public.book_openings enable row level security;
drop policy if exists book_openings_read on public.book_openings;
create policy book_openings_read on public.book_openings for select to authenticated
  using (tenant_id = public.my_tenant() and public.my_role() in ('owner','manager') and (public.my_role() = 'owner' or shop_id = public.my_shop()));

create table if not exists public.ledger_entries (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  shop_id    uuid not null references public.shops(id) on delete cascade,
  day        date not null,
  account    text not null check (account in ('cash','bank','RSBCL','RSGSM','IEMS')),
  dir        text not null check (dir in ('in','out')),          -- in = money comes into this account
  amount     numeric(14,2) not null check (amount > 0),
  kind       text not null check (kind in ('transfer','van','purchase','challan','refund','loading','tcs','income','payment','other')),
  pair_id    uuid,                                                 -- the other side of a transfer between two of our accounts
  ref        text not null default '',
  note       text not null default '',
  src        text not null default 'manual',                      -- manual | purchase:<id> | ai
  member_id  uuid references public.members(id) on delete set null,
  ts         timestamptz not null default now()
);
create index if not exists ledger_entries_shop_day on public.ledger_entries (shop_id, day);
alter table public.ledger_entries enable row level security;
drop policy if exists ledger_entries_read on public.ledger_entries;
create policy ledger_entries_read on public.ledger_entries for select to authenticated
  using (tenant_id = public.my_tenant() and public.my_role() in ('owner','manager') and (public.my_role() = 'owner' or shop_id = public.my_shop()));

-- books closed up to (and including) this business day: nothing on or before it can be added, changed or removed
alter table public.tenants add column if not exists books_closed_until date;

create or replace function public._books_open(p_tenant uuid, p_day date) returns void
language plpgsql stable security definer set search_path = public as $$
declare v date;
begin
  select books_closed_until into v from public.tenants where id = p_tenant;
  if v is not null and p_day <= v then raise exception 'Books are closed up to % — ask the owner to reopen them first', to_char(v, 'DD Mon YYYY'); end if;
end $$;
revoke execute on function public._books_open(uuid, date) from public, anon, authenticated;

-- business day of a timestamp (day runs 05:00 → 05:00 IST)
create or replace function public._bizday(p_ts timestamptz) returns date
language sql immutable set search_path = public as $$ select ((p_ts at time zone 'Asia/Kolkata') - interval '5 hours')::date $$;

-- guard rows that belong to a closed day
create or replace function public._books_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record; d date;
begin
  r := case when tg_op = 'DELETE' then old else new end;
  if tg_table_name = 'ledger_entries' then d := r.day;
  elsif tg_table_name = 'purchases' then d := r.invoice_date;
  else d := public._bizday(r.ts); end if;
  if tg_table_name = 'sales' then
    if tg_op <> 'UPDATE' or new.status is not distinct from old.status then return new; end if;   -- only voiding an old bill is blocked
  end if;
  perform public._books_open(r.tenant_id, d);
  if tg_op = 'UPDATE' and tg_table_name in ('expenses','credit_payments') then perform public._books_open(old.tenant_id, public._bizday(old.ts)); end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists books_guard on public.ledger_entries;
create trigger books_guard before insert or update or delete on public.ledger_entries for each row execute function public._books_guard();
drop trigger if exists books_guard on public.expenses;
create trigger books_guard before insert or update or delete on public.expenses for each row execute function public._books_guard();
drop trigger if exists books_guard on public.credit_payments;
create trigger books_guard before insert or update or delete on public.credit_payments for each row execute function public._books_guard();
drop trigger if exists books_guard on public.purchases;
create trigger books_guard before insert or update or delete on public.purchases for each row execute function public._books_guard();
drop trigger if exists books_guard on public.sales;
create trigger books_guard before update on public.sales for each row execute function public._books_guard();

-- one entry: money from p_from to p_to (either may be null = outside the business)
create or replace function public.ledger_add(p_shop uuid, p_day date, p_from text, p_to text, p_amount numeric, p_kind text, p_ref text default '', p_note text default '', p_src text default 'manual')
returns uuid language plpgsql security definer set search_path = public as $$
declare me public.members; a uuid; b uuid;
begin
  me := public._require_member();
  if me.role not in ('owner','manager') then raise exception 'Only the owner or a manager can post to the books'; end if;
  if me.role <> 'owner' and me.shop_id is distinct from p_shop then raise exception 'You can only post for your own shop'; end if;
  if not exists (select 1 from public.shops where id = p_shop and tenant_id = me.tenant_id) then raise exception 'Shop not found'; end if;
  if coalesce(p_amount, 0) <= 0 then raise exception 'Enter an amount'; end if;
  if p_from is null and p_to is null then raise exception 'Choose an account'; end if;
  if p_from is not distinct from p_to then raise exception 'From and to cannot be the same account'; end if;
  if p_day is null or p_day > public._bizday(now()) + 1 then raise exception 'Bad date'; end if;
  if p_src like 'purchase:%' and exists (select 1 from public.ledger_entries where tenant_id = me.tenant_id and src = p_src) then raise exception 'This purchase is already posted'; end if;
  if p_from is not null then
    insert into public.ledger_entries (tenant_id, shop_id, day, account, dir, amount, kind, ref, note, src, member_id)
    values (me.tenant_id, p_shop, p_day, p_from, 'out', p_amount, p_kind, coalesce(p_ref, ''), coalesce(p_note, ''), coalesce(p_src, 'manual'), me.id) returning id into a;
  end if;
  if p_to is not null then
    insert into public.ledger_entries (tenant_id, shop_id, day, account, dir, amount, kind, pair_id, ref, note, src, member_id)
    values (me.tenant_id, p_shop, p_day, p_to, 'in', p_amount, p_kind, a, coalesce(p_ref, ''), coalesce(p_note, ''), coalesce(p_src, 'manual'), me.id) returning id into b;
    if a is not null then update public.ledger_entries set pair_id = b where id = a; end if;
  end if;
  return coalesce(a, b);
end $$;

create or replace function public.ledger_delete(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me public.members; r public.ledger_entries;
begin
  me := public._require_member();
  if me.role <> 'owner' then raise exception 'Only the owner can delete a book entry'; end if;
  select * into r from public.ledger_entries where id = p_id and tenant_id = me.tenant_id;
  if r.id is null then return; end if;
  delete from public.ledger_entries where tenant_id = me.tenant_id and (id = p_id or id = r.pair_id or pair_id = p_id);
  perform public._audit(me.tenant_id, 'Book entry deleted', r.kind || ' · ' || r.account || ' · ₹' || r.amount || ' · ' || r.day);
end $$;

create or replace function public.set_book_opening(p_shop uuid, p_account text, p_amount numeric, p_as_of date) returns void
language plpgsql security definer set search_path = public as $$
declare me public.members;
begin
  me := public._require_member();
  if me.role <> 'owner' then raise exception 'Only the owner can set opening balances'; end if;
  if not exists (select 1 from public.shops where id = p_shop and tenant_id = me.tenant_id) then raise exception 'Shop not found'; end if;
  perform public._books_open(me.tenant_id, p_as_of);
  insert into public.book_openings (tenant_id, shop_id, account, amount, as_of) values (me.tenant_id, p_shop, p_account, coalesce(p_amount, 0), p_as_of)
  on conflict (shop_id, account) do update set amount = excluded.amount, as_of = excluded.as_of, updated_at = now();
  perform public._audit(me.tenant_id, 'Opening balance set', p_account || ' · ₹' || coalesce(p_amount, 0) || ' as on ' || p_as_of);
end $$;

-- close (or reopen) the books up to a day
create or replace function public.close_books(p_until date) returns date
language plpgsql security definer set search_path = public as $$
declare me public.members; old date;
begin
  me := public._require_member();
  if me.role <> 'owner' then raise exception 'Only the owner can close the books'; end if;
  if p_until is not null and p_until >= public._bizday(now()) then raise exception 'You can close the books only up to yesterday'; end if;
  select books_closed_until into old from public.tenants where id = me.tenant_id;
  update public.tenants set books_closed_until = p_until where id = me.tenant_id;
  perform public._audit(me.tenant_id, case when p_until is null or p_until < coalesce(old, p_until) then 'Books reopened' else 'Books closed' end,
    coalesce('up to ' || to_char(p_until, 'DD Mon YYYY'), 'all open'));
  return p_until;
end $$;

revoke execute on function public.ledger_add(uuid, date, text, text, numeric, text, text, text, text) from public, anon;
revoke execute on function public.ledger_delete(uuid) from public, anon;
revoke execute on function public.set_book_opening(uuid, text, numeric, date) from public, anon;
revoke execute on function public.close_books(date) from public, anon;
grant execute on function public.ledger_add(uuid, date, text, text, numeric, text, text, text, text) to authenticated;
grant execute on function public.ledger_delete(uuid) to authenticated;
grant execute on function public.set_book_opening(uuid, text, numeric, date) to authenticated;
grant execute on function public.close_books(date) to authenticated;
