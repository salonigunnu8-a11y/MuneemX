-- =====================================================================
-- MuneemX — subscription plans per client (set by the platform admin)
--   plan_catalog          : Starter / Pro / Ultra / Max with default price, branch price, limits, features
--   subscriptions         : one row per client — plan, CUSTOM price, branches, billing cycle,
--                           CUSTOM discount, GST, start/end dates, status, extra features, notes
--   subscription_payments : payments recorded by the admin (extend the end date)
-- Enforcement (database side, platform admin bypasses):
--   * expired / cancelled  → read-only: no new bills, stock entries, expenses, udhar payments
--   * staff logins limit, shops limit (1 + branches)
--   * udhar sales, discounts and shop-to-shop transfers need a plan that includes them
-- =====================================================================

create table if not exists public.plan_catalog (
  code         text primary key,
  name         text not null,
  price        numeric not null check (price >= 0),
  branch_price numeric not null default 999 check (branch_price >= 0),
  max_logins   int,                         -- null = unlimited
  ai_limit     int not null default 0,      -- AI scans / photo searches per month
  features     text[] not null default '{}',
  sort         int not null default 0,
  active       boolean not null default true
);

insert into public.plan_catalog (code, name, price, branch_price, max_logins, ai_limit, features, sort) values
 ('starter', 'Starter', 3999, 999, 3,    0,    '{}', 1),
 ('pro',     'Pro',     4999, 999, 8,    0,    '{udhar,discount,salary,count,reports_range,pl}', 2),
 ('ultra',   'Ultra',   6999, 999, 20,   300,  '{udhar,discount,salary,count,reports_range,pl,transfers,moves_report,ai,branding}', 3),
 ('max',     'Max',     9999, 999, null, 1000, '{udhar,discount,salary,count,reports_range,pl,transfers,moves_report,ai,branding,accountant,custom_reports}', 4)
on conflict (code) do nothing;

create table if not exists public.subscriptions (
  tenant_id       uuid primary key references public.tenants(id) on delete cascade,
  plan_code       text not null references public.plan_catalog(code),
  monthly_price   numeric not null check (monthly_price >= 0),     -- custom price for this client
  branches        int not null default 0 check (branches >= 0),     -- extra shops allowed
  branch_price    numeric not null default 999 check (branch_price >= 0),
  cycle           text not null default 'monthly' check (cycle in ('monthly','quarterly','half_yearly','annual')),
  discount_pct    numeric not null default 0 check (discount_pct between 0 and 100),
  discount_flat   numeric not null default 0 check (discount_flat >= 0),  -- ₹ off per term
  gst_pct         numeric not null default 18 check (gst_pct between 0 and 28),
  start_date      date not null default current_date,
  end_date        date not null default (current_date + 30),
  grace_days      int not null default 7 check (grace_days between 0 and 60),
  status          text not null default 'trial' check (status in ('trial','active','cancelled')),
  max_logins      int,                       -- null = plan default
  extra_features  text[] not null default '{}',
  notes           text not null default '',
  updated_at      timestamptz not null default now(),
  updated_by      uuid
);

create table if not exists public.subscription_payments (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  amount      numeric not null check (amount > 0),
  paid_on     date not null default current_date,
  mode        text not null default 'UPI',
  ref         text not null default '',
  months      int not null default 0 check (months between 0 and 60),
  period_from date,
  period_to   date,
  note        text not null default '',
  created_by  uuid,
  created_at  timestamptz not null default now()
);
create index if not exists subscription_payments_tenant on public.subscription_payments (tenant_id, paid_on desc);

alter table public.plan_catalog          enable row level security;
alter table public.subscriptions         enable row level security;
alter table public.subscription_payments enable row level security;

drop policy if exists plan_catalog_read on public.plan_catalog;
create policy plan_catalog_read on public.plan_catalog for select to authenticated using (true);
drop policy if exists plan_catalog_admin on public.plan_catalog;
create policy plan_catalog_admin on public.plan_catalog for all to authenticated using (public.is_platform_admin()) with check (public.is_platform_admin());

drop policy if exists subscriptions_read on public.subscriptions;
create policy subscriptions_read on public.subscriptions for select to authenticated
  using (tenant_id = public.my_tenant() or public.is_platform_admin());
drop policy if exists subscription_payments_read on public.subscription_payments;
create policy subscription_payments_read on public.subscription_payments for select to authenticated
  using ((tenant_id = public.my_tenant() and public.my_role() = 'owner') or public.is_platform_admin());
-- writes only through the admin functions below

-- ---------- helpers ----------
create or replace function public._cycle_months(p text) returns int language sql immutable as $$
  select case p when 'quarterly' then 3 when 'half_yearly' then 6 when 'annual' then 12 else 1 end;
$$;

-- trial / active / grace / expired / cancelled / none
create or replace function public.sub_state(p_tenant uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when s.status = 'cancelled' then 'cancelled'
                when current_date <= s.end_date then s.status
                when current_date <= s.end_date + s.grace_days then 'grace'
                else 'expired' end
    from public.subscriptions s where s.tenant_id = p_tenant), 'none');
$$;

create or replace function public.sub_has(p_tenant uuid, p_feature text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select p_feature = any(c.features) or p_feature = any(s.extra_features)
                   from public.subscriptions s join public.plan_catalog c on c.code = s.plan_code
                   where s.tenant_id = p_tenant), true);   -- no subscription row = not restricted
$$;

create or replace function public._feature_name(p text) returns text language sql immutable as $$
  select case p when 'udhar' then 'Udhar (credit) sales' when 'discount' then 'Discounts'
    when 'transfers' then 'Shop-to-shop transfers' when 'salary' then 'Staff salary' else p end;
$$;

-- ---------- write guard: expired / cancelled clients become read-only ----------
create or replace function public._sub_write_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare st text; r jsonb := to_jsonb(new);
begin
  if public.is_platform_admin() then return new; end if;
  st := public.sub_state(new.tenant_id);
  if st in ('expired', 'cancelled') then
    raise exception 'MuneemX subscription has %. Renew to continue — the app is read-only until then.', case st when 'expired' then 'expired' else 'been cancelled' end;
  end if;
  if tg_table_name = 'sales' then
    if coalesce((r->>'credit')::numeric, 0) > 0 and not public.sub_has(new.tenant_id, 'udhar') then
      raise exception '% are not included in this plan. Ask MuneemX to upgrade.', public._feature_name('udhar'); end if;
    if coalesce((r->>'discount')::numeric, 0) > 0 and not public.sub_has(new.tenant_id, 'discount') then
      raise exception '% are not included in this plan. Ask MuneemX to upgrade.', public._feature_name('discount'); end if;
  end if;
  if tg_table_name = 'stock_moves' then
    if r->>'type' = 'transfer' and not public.sub_has(new.tenant_id, 'transfers') then
      raise exception '% are not included in this plan. Ask MuneemX to upgrade.', public._feature_name('transfers'); end if;
  end if;
  return new;
end $$;

drop trigger if exists sub_guard on public.sales;
create trigger sub_guard before insert on public.sales for each row execute function public._sub_write_guard();
drop trigger if exists sub_guard on public.stock_moves;
create trigger sub_guard before insert on public.stock_moves for each row execute function public._sub_write_guard();
drop trigger if exists sub_guard on public.expenses;
create trigger sub_guard before insert on public.expenses for each row execute function public._sub_write_guard();
drop trigger if exists sub_guard on public.credit_payments;
create trigger sub_guard before insert on public.credit_payments for each row execute function public._sub_write_guard();

-- ---------- limits: staff logins and shops ----------
create or replace function public._sub_limit_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare lim int; used int; s public.subscriptions;
begin
  if public.is_platform_admin() then return new; end if;
  select * into s from public.subscriptions where tenant_id = new.tenant_id;
  if not found then return new; end if;
  if tg_table_name = 'members' then
    if not coalesce(new.active, true) then return new; end if;
    select coalesce(s.max_logins, c.max_logins) into lim from public.plan_catalog c where c.code = s.plan_code;
    if lim is null then return new; end if;
    select count(*) into used from public.members where tenant_id = new.tenant_id and active and id <> new.id;
    if used >= lim then raise exception 'Your plan allows % staff logins. Ask MuneemX to upgrade the plan.', lim; end if;
  else
    select count(*) into used from public.shops where tenant_id = new.tenant_id;
    if used >= 1 + s.branches then
      raise exception 'Your plan allows % shop(s). Ask MuneemX to add a branch (₹% per month).', 1 + s.branches, s.branch_price; end if;
  end if;
  return new;
end $$;

drop trigger if exists sub_limit on public.members;
create trigger sub_limit before insert on public.members for each row execute function public._sub_limit_guard();
drop trigger if exists sub_limit_upd on public.members;
create trigger sub_limit_upd before update of active on public.members for each row
  when (new.active and not old.active) execute function public._sub_limit_guard();
drop trigger if exists sub_limit on public.shops;
create trigger sub_limit before insert on public.shops for each row execute function public._sub_limit_guard();

-- ---------- new clients start on a 14-day trial ----------
create or replace function public._sub_on_new_tenant() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_code text := case lower(new.plan) when 'pro' then 'pro' when 'ultra' then 'ultra' when 'max' then 'max'
                                          when 'contractor' then 'ultra' else 'starter' end;
begin
  insert into public.subscriptions (tenant_id, plan_code, monthly_price, branch_price, status, start_date, end_date)
  select new.id, c.code, c.price, c.branch_price, 'trial', current_date, current_date + 14
  from public.plan_catalog c where c.code = v_code
  on conflict (tenant_id) do nothing;
  update public.tenants set plan = (select name from public.plan_catalog where plan_catalog.code = v_code) where id = new.id;
  return new;
end $$;
drop trigger if exists sub_new_tenant on public.tenants;
create trigger sub_new_tenant after insert on public.tenants for each row execute function public._sub_on_new_tenant();

-- existing clients: 30-day trial on Max with their current shops counted as branches (nothing gets locked)
insert into public.subscriptions (tenant_id, plan_code, monthly_price, branches, branch_price, status, start_date, end_date, notes)
select t.id, 'max', 9999, greatest(0, (select count(*) from public.shops s where s.tenant_id = t.id) - 1), 999,
       'trial', current_date, current_date + 30, 'Set up automatically — choose the real plan and price.'
from public.tenants t
on conflict (tenant_id) do nothing;
alter table public.tenants disable trigger tenants_guard;
update public.tenants t set plan = c.name from public.subscriptions s join public.plan_catalog c on c.code = s.plan_code where s.tenant_id = t.id;
alter table public.tenants enable trigger tenants_guard;

-- ---------- admin functions ----------
create or replace function public.admin_set_subscription(p_tenant uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare c public.plan_catalog;
begin
  if not public.is_platform_admin() then raise exception 'Platform admins only'; end if;
  select * into c from public.plan_catalog where code = p->>'plan_code';
  if not found then raise exception 'Unknown plan'; end if;
  if (p->>'end_date')::date < (p->>'start_date')::date then raise exception 'End date is before the start date'; end if;
  insert into public.subscriptions as s (tenant_id, plan_code, monthly_price, branches, branch_price, cycle, discount_pct, discount_flat,
      gst_pct, start_date, end_date, grace_days, status, max_logins, extra_features, notes, updated_at, updated_by)
  values (p_tenant, c.code, coalesce((p->>'monthly_price')::numeric, c.price), coalesce((p->>'branches')::int, 0),
      coalesce((p->>'branch_price')::numeric, c.branch_price), coalesce(p->>'cycle', 'monthly'), coalesce((p->>'discount_pct')::numeric, 0),
      coalesce((p->>'discount_flat')::numeric, 0), coalesce((p->>'gst_pct')::numeric, 18), coalesce((p->>'start_date')::date, current_date),
      coalesce((p->>'end_date')::date, current_date + 30), coalesce((p->>'grace_days')::int, 7), coalesce(p->>'status', 'active'),
      nullif(p->>'max_logins', '')::int, case when jsonb_typeof(p->'extra_features') = 'array' then array(select jsonb_array_elements_text(p->'extra_features')) else '{}'::text[] end,
      coalesce(p->>'notes', ''), now(), auth.uid())
  on conflict (tenant_id) do update set plan_code = excluded.plan_code, monthly_price = excluded.monthly_price, branches = excluded.branches,
      branch_price = excluded.branch_price, cycle = excluded.cycle, discount_pct = excluded.discount_pct, discount_flat = excluded.discount_flat,
      gst_pct = excluded.gst_pct, start_date = excluded.start_date, end_date = excluded.end_date, grace_days = excluded.grace_days,
      status = excluded.status, max_logins = excluded.max_logins, extra_features = excluded.extra_features, notes = excluded.notes,
      updated_at = now(), updated_by = auth.uid();
  update public.tenants set plan = c.name, status = case when p->>'status' = 'cancelled' then 'suspended' else 'active' end where id = p_tenant;
end $$;

-- record a payment; when p_months > 0 the end date moves forward that many months
create or replace function public.admin_add_payment(p_tenant uuid, p_amount numeric, p_paid_on date, p_mode text, p_ref text, p_months int, p_note text)
returns date
language plpgsql security definer set search_path = public as $$
declare s public.subscriptions; f date; t date;
begin
  if not public.is_platform_admin() then raise exception 'Platform admins only'; end if;
  select * into s from public.subscriptions where tenant_id = p_tenant for update;
  if not found then raise exception 'Set a plan for this client first'; end if;
  if coalesce(p_months, 0) > 0 then
    f := greatest(s.end_date + 1, coalesce(p_paid_on, current_date));
    t := (f + make_interval(months => p_months))::date - 1;
    update public.subscriptions set end_date = t, status = 'active', start_date = least(start_date, f), updated_at = now(), updated_by = auth.uid()
     where tenant_id = p_tenant;
    update public.tenants set status = 'active' where id = p_tenant;
  end if;
  insert into public.subscription_payments (tenant_id, amount, paid_on, mode, ref, months, period_from, period_to, note, created_by)
  values (p_tenant, p_amount, coalesce(p_paid_on, current_date), coalesce(p_mode, 'UPI'), coalesce(p_ref, ''), coalesce(p_months, 0), f, t, coalesce(p_note, ''), auth.uid());
  return coalesce(t, s.end_date);
end $$;

create or replace function public.admin_delete_payment(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'Platform admins only'; end if;
  delete from public.subscription_payments where id = p_id;   -- the end date is not moved back automatically
end $$;

revoke execute on function public.admin_set_subscription(uuid, jsonb) from public, anon;
revoke execute on function public.admin_add_payment(uuid, numeric, date, text, text, int, text) from public, anon;
revoke execute on function public.admin_delete_payment(uuid) from public, anon;
grant execute on function public.admin_set_subscription(uuid, jsonb) to authenticated;
grant execute on function public.admin_add_payment(uuid, numeric, date, text, text, int, text) to authenticated;
grant execute on function public.admin_delete_payment(uuid) to authenticated;
grant execute on function public.sub_state(uuid) to authenticated;
grant execute on function public.sub_has(uuid, text) to authenticated;
