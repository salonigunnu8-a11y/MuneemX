-- =====================================================================
-- MuneemX — suppliers & purchases, customer profiles & loyalty
--   suppliers           : depot / distributor list with opening balance
--   purchases           : supplier invoices (linked to a stock-inward ref)
--   supplier_payments   : money paid to suppliers (cash paid from a shop counts in day close)
--   customers.flag      : '' or 'defaulter' (shown at billing and in Udhar)
--   customer_profiles() : visits, spend, first/last visit, favourite product, udhar due + age
-- =====================================================================

create table if not exists public.suppliers (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null references public.tenants(id) on delete cascade,
  name            text not null check (length(trim(name)) > 0),
  phone           text not null default '',
  gstin           text not null default '',
  address         text not null default '',
  opening_balance numeric not null default 0,
  active          boolean not null default true,
  created_at      timestamptz not null default now(),
  unique (tenant_id, name)
);

create table if not exists public.purchases (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants(id) on delete cascade,
  shop_id      uuid not null references public.shops(id) on delete cascade,
  supplier_id  uuid not null references public.suppliers(id) on delete restrict,
  invoice_no   text not null default '',
  invoice_date date not null default current_date,
  amount       numeric not null check (amount >= 0),
  bottles      int not null default 0,
  ref          text not null default '',          -- stock-inward reference
  note         text not null default '',
  member_id    uuid references public.members(id),
  created_at   timestamptz not null default now()
);
create index if not exists purchases_supplier on public.purchases (supplier_id, invoice_date desc);

create table if not exists public.supplier_payments (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  shop_id     uuid references public.shops(id) on delete set null,   -- set when cash left a shop's drawer
  amount      numeric not null check (amount > 0),
  mode        text not null default 'Cash',
  ref         text not null default '',
  paid_on     date not null default current_date,
  ts          timestamptz not null default now(),
  note        text not null default '',
  member_id   uuid references public.members(id)
);
create index if not exists supplier_payments_supplier on public.supplier_payments (supplier_id, paid_on desc);

alter table public.customers add column if not exists flag text not null default '';
alter table public.customers add column if not exists note text not null default '';

alter table public.suppliers enable row level security;
alter table public.purchases enable row level security;
alter table public.supplier_payments enable row level security;

-- owners and managers see and record purchases; salesmen do not
drop policy if exists suppliers_read on public.suppliers;
create policy suppliers_read on public.suppliers for select to authenticated
  using ((tenant_id = public.my_tenant() and public.my_role() in ('owner','manager')) or public.is_platform_admin());
drop policy if exists suppliers_write on public.suppliers;
create policy suppliers_write on public.suppliers for insert to authenticated
  with check (tenant_id = public.my_tenant() and public.my_role() in ('owner','manager'));
drop policy if exists suppliers_update on public.suppliers;
create policy suppliers_update on public.suppliers for update to authenticated
  using (tenant_id = public.my_tenant() and public.my_role() in ('owner','manager'))
  with check (tenant_id = public.my_tenant());

drop policy if exists purchases_read on public.purchases;
create policy purchases_read on public.purchases for select to authenticated
  using ((tenant_id = public.my_tenant() and public.my_role() in ('owner','manager')) or public.is_platform_admin());
drop policy if exists purchases_insert on public.purchases;
create policy purchases_insert on public.purchases for insert to authenticated
  with check (tenant_id = public.my_tenant() and public.can_manage_shop(shop_id) and member_id = public.my_member_id()
              and exists (select 1 from public.suppliers s where s.id = purchases.supplier_id and s.tenant_id = purchases.tenant_id));

drop policy if exists supplier_payments_read on public.supplier_payments;
create policy supplier_payments_read on public.supplier_payments for select to authenticated
  using ((tenant_id = public.my_tenant() and public.my_role() in ('owner','manager')) or public.is_platform_admin());
drop policy if exists supplier_payments_insert on public.supplier_payments;
create policy supplier_payments_insert on public.supplier_payments for insert to authenticated
  with check (tenant_id = public.my_tenant() and public.my_role() in ('owner','manager') and member_id = public.my_member_id()
              and (shop_id is null or public.can_manage_shop(shop_id))
              and exists (select 1 from public.suppliers s where s.id = supplier_payments.supplier_id and s.tenant_id = supplier_payments.tenant_id));

-- plan + expiry rules apply to the new tables too
create or replace function public._sub_purchase_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare st text;
begin
  if public.is_platform_admin() then return new; end if;
  st := public.sub_state(new.tenant_id);
  if st in ('expired', 'cancelled') then raise exception 'MuneemX subscription has expired. Renew to continue — the app is read-only until then.'; end if;
  if not public.sub_has(new.tenant_id, 'purchases') then raise exception 'Suppliers & purchases are not included in this plan. Ask MuneemX to upgrade.'; end if;
  return new;
end $$;
revoke execute on function public._sub_purchase_guard() from public, anon, authenticated;
drop trigger if exists sub_guard on public.purchases;
create trigger sub_guard before insert on public.purchases for each row execute function public._sub_purchase_guard();
drop trigger if exists sub_guard on public.supplier_payments;
create trigger sub_guard before insert on public.supplier_payments for each row execute function public._sub_purchase_guard();

-- new features in the plan list
update public.plan_catalog set features = array(select distinct unnest(features || '{purchases,customers}'::text[])) where code in ('pro','ultra','max');

-- mark / clear a customer as defaulter
create or replace function public.set_customer_flag(p_customer uuid, p_flag text, p_note text default '')
returns void language plpgsql security definer set search_path = public as $$
declare me public.members;
begin
  me := public._require_member();
  if me.role not in ('owner','manager') then raise exception 'Only an owner or manager can change this'; end if;
  if coalesce(p_flag, '') not in ('', 'defaulter') then raise exception 'Unknown flag'; end if;
  update public.customers set flag = coalesce(p_flag, ''), note = coalesce(p_note, note) where id = p_customer and tenant_id = me.tenant_id;
  if not found then raise exception 'Customer not found'; end if;
  perform public.log_audit(case when p_flag = 'defaulter' then 'Customer marked defaulter' else 'Defaulter flag removed' end,
                           (select name || ' ' || phone from public.customers where id = p_customer));
end $$;

-- one row per customer: lifetime visits and spend, favourite product, udhar due and how long it has been due
create or replace function public.customer_profiles()
returns table (customer_id uuid, name text, phone text, flag text, visits int, spend numeric, first_visit timestamptz, last_visit timestamptz,
               fav_product uuid, fav_qty int, credit_total numeric, paid_total numeric, due numeric, last_paid timestamptz, oldest_credit timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare me public.members;
begin
  me := public._require_member();
  if me.role not in ('owner','manager') then raise exception 'Only an owner or manager can see customers'; end if;
  return query
  with s as (select x.customer_id, count(*) n, sum(x.total) sp, min(x.ts) f, max(x.ts) l, sum(x.credit) cr
             from public.sales x where x.tenant_id = me.tenant_id and x.status = 'locked' and x.customer_id is not null group by x.customer_id),
       pm as (select y.customer_id, sum(y.amount) pd, max(y.ts) lp from public.credit_payments y where y.tenant_id = me.tenant_id group by y.customer_id),
       fav as (select distinct on (x.customer_id) x.customer_id, i.product_id, sum(i.qty)::int q
               from public.sales x join public.sale_items i on i.sale_id = x.id
               where x.tenant_id = me.tenant_id and x.status = 'locked' and x.customer_id is not null
               group by x.customer_id, i.product_id order by x.customer_id, sum(i.qty) desc),
       -- oldest credit bill not yet covered by payments (payments settle the oldest bills first)
       cb as (select x.customer_id, x.ts, x.credit, sum(x.credit) over (partition by x.customer_id order by x.ts) running
              from public.sales x where x.tenant_id = me.tenant_id and x.status = 'locked' and x.credit > 0),
       old as (select cb.customer_id, min(cb.ts) ots from cb left join pm on pm.customer_id = cb.customer_id
               where cb.running > coalesce(pm.pd, 0) group by cb.customer_id)
  select c.id, c.name, c.phone, c.flag, coalesce(s.n, 0)::int, coalesce(s.sp, 0), s.f, s.l, fav.product_id, coalesce(fav.q, 0),
         coalesce(s.cr, 0), coalesce(pm.pd, 0), coalesce(s.cr, 0) - coalesce(pm.pd, 0), pm.lp, old.ots
  from public.customers c
  left join s on s.customer_id = c.id left join pm on pm.customer_id = c.id
  left join fav on fav.customer_id = c.id left join old on old.customer_id = c.id
  where c.tenant_id = me.tenant_id
  order by coalesce(s.sp, 0) desc;
end $$;

revoke execute on function public.set_customer_flag(uuid, text, text) from public, anon;
revoke execute on function public.customer_profiles() from public, anon;
grant execute on function public.set_customer_flag(uuid, text, text) to authenticated;
grant execute on function public.customer_profiles() to authenticated;
