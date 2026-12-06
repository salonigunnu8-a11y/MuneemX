-- =========================================================
-- MuneemX — live open bills shared by everyone billing at a shop
--   Each person billing holds their own open bill(s): Bill 1, Bill 2 … numbered per shop
--   (lowest free number). Others see them live (realtime) but cannot change them.
--   The owner or a manager can take over a bill. A bill is removed once it is locked as a sale.
-- =========================================================

create table if not exists public.open_bills (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  shop_id    uuid not null references public.shops(id) on delete cascade,
  no         int  not null check (no between 1 and 99),
  member_id  uuid references public.members(id) on delete set null,
  data       jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop_id, no)
);
create index if not exists open_bills_shop on public.open_bills (shop_id);
alter table public.open_bills enable row level security;
alter table public.open_bills replica identity full;
drop policy if exists open_bills_read on public.open_bills;
create policy open_bills_read on public.open_bills for select to authenticated
  using (tenant_id = public.my_tenant() and (public.my_role() = 'owner' or shop_id = public.my_shop()));
-- writes only through the functions below

create or replace function public._open_bill_shop(p_shop uuid) returns public.members
language plpgsql security definer set search_path = public as $$
declare me public.members;
begin
  me := public._require_member();
  if not exists (select 1 from public.shops where id = p_shop and tenant_id = me.tenant_id) then raise exception 'Shop not found'; end if;
  if me.role <> 'owner' and me.shop_id is distinct from p_shop then raise exception 'You can only bill at your own shop'; end if;
  return me;
end $$;

-- a new empty bill for me, numbered with the lowest free number at this shop
create or replace function public.open_bill_new(p_shop uuid) returns public.open_bills
language plpgsql security definer set search_path = public as $$
declare me public.members; v_no int; r public.open_bills;
begin
  me := public._open_bill_shop(p_shop);
  perform 1 from public.shops where id = p_shop for update;          -- one numbering at a time per shop
  -- tidy up: other people's empty bills idle for 20 min, and any bill idle for 18 hours
  delete from public.open_bills b where b.shop_id = p_shop and (
      (b.member_id is distinct from me.id and coalesce(jsonb_array_length(b.data->'lines'), 0) = 0 and b.updated_at < now() - interval '20 minutes')
   or b.updated_at < now() - interval '18 hours'
   or b.member_id is null
   or not exists (select 1 from public.members m where m.id = b.member_id and m.active));
  if (select count(*) from public.open_bills where shop_id = p_shop) >= 99 then raise exception 'Too many open bills at this shop'; end if;
  select min(g) into v_no from generate_series(1, 99) g where not exists (select 1 from public.open_bills where shop_id = p_shop and no = g);
  insert into public.open_bills (tenant_id, shop_id, no, member_id) values (me.tenant_id, p_shop, v_no, me.id) returning * into r;
  return r;
end $$;

-- save my bill (only the person holding it can change it)
create or replace function public.open_bill_save(p_id uuid, p_data jsonb) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare me public.members; v_ts timestamptz;
begin
  me := public._require_member();
  if length(p_data::text) > 60000 then raise exception 'Bill is too large'; end if;
  update public.open_bills set data = p_data, updated_at = now()
   where id = p_id and tenant_id = me.tenant_id and member_id = me.id returning updated_at into v_ts;
  if v_ts is null then raise exception 'This bill is now with someone else'; end if;
  return v_ts;
end $$;

-- owner / manager takes over someone else's bill
create or replace function public.open_bill_take(p_id uuid) returns public.open_bills
language plpgsql security definer set search_path = public as $$
declare me public.members; r public.open_bills;
begin
  me := public._require_member();
  select * into r from public.open_bills where id = p_id and tenant_id = me.tenant_id for update;
  if r.id is null then raise exception 'This bill is already closed'; end if;
  perform public._open_bill_shop(r.shop_id);
  if r.member_id is distinct from me.id and me.role not in ('owner', 'manager') then raise exception 'Only the owner or a manager can take over a bill'; end if;
  update public.open_bills set member_id = me.id, updated_at = now() where id = p_id returning * into r;
  perform public._audit(me.tenant_id, 'Open bill taken over', 'Bill ' || r.no);
  return r;
end $$;

-- remove a bill (after it is locked as a sale, or discarded)
create or replace function public.open_bill_close(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me public.members;
begin
  me := public._require_member();
  delete from public.open_bills where id = p_id and tenant_id = me.tenant_id
    and (member_id = me.id or member_id is null or me.role in ('owner', 'manager'));
end $$;

revoke execute on function public._open_bill_shop(uuid) from public, anon, authenticated;
revoke execute on function public.open_bill_new(uuid) from public, anon;
revoke execute on function public.open_bill_save(uuid, jsonb) from public, anon;
revoke execute on function public.open_bill_take(uuid) from public, anon;
revoke execute on function public.open_bill_close(uuid) from public, anon;
grant execute on function public.open_bill_new(uuid) to authenticated;
grant execute on function public.open_bill_save(uuid, jsonb) to authenticated;
grant execute on function public.open_bill_take(uuid) to authenticated;
grant execute on function public.open_bill_close(uuid) to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.open_bills; exception when duplicate_object then null; end;
  end if;
end $$;
