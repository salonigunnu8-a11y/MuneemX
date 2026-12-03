-- =========================================================
-- MuneemX — AI credits: monthly allowance per plan + top-up packs
--   1 credit ≈ ₹3.5 of AI cost.  Label scan / add-from-photo = 1 credit,
--   invoice scan = 3 credits (+1 per page after the 2nd), photo finder = 3 credits.
--   Monthly allowance = plan credits + per-branch credits (or a custom number per client),
--   resets on the 1st of every month (India time). Top-up credits never expire and are
--   used only after the month's allowance runs out.
--   Credits are taken by the AI edge functions (service role) before Claude is called,
--   and given back if the AI call fails.
-- =========================================================

alter table public.plan_catalog  add column if not exists ai_per_branch int not null default 0 check (ai_per_branch >= 0);
alter table public.subscriptions add column if not exists ai_limit int check (ai_limit is null or ai_limit >= 0);   -- null = plan default
comment on column public.plan_catalog.ai_limit is 'AI credits per month (1 credit ≈ ₹3.5 AI cost)';

update public.plan_catalog set ai_limit = 150, ai_per_branch = 50 where code = 'ultra';
update public.plan_catalog set ai_limit = 400, ai_per_branch = 50 where code = 'max';

create table if not exists public.ai_usage (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  user_id    uuid,
  kind       text not null,
  credits    int  not null check (credits between 1 and 20),
  from_topup int  not null default 0 check (from_topup >= 0),
  month      text not null,                     -- YYYY-MM, India time
  created_at timestamptz not null default now()
);
create index if not exists ai_usage_tenant_month on public.ai_usage (tenant_id, month);

create table if not exists public.ai_topups (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  credits    int not null check (credits > 0 and credits <= 100000),
  amount     numeric not null default 0 check (amount >= 0),
  paid_on    date not null default current_date,
  mode       text not null default 'UPI',
  ref        text not null default '',
  note       text not null default '',
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists ai_topups_tenant on public.ai_topups (tenant_id, created_at desc);

alter table public.ai_usage  enable row level security;
alter table public.ai_topups enable row level security;
drop policy if exists ai_usage_read on public.ai_usage;
create policy ai_usage_read on public.ai_usage for select to authenticated
  using ((tenant_id = public.my_tenant() and public.my_role() = 'owner') or public.is_platform_admin());
drop policy if exists ai_topups_read on public.ai_topups;
create policy ai_topups_read on public.ai_topups for select to authenticated
  using ((tenant_id = public.my_tenant() and public.my_role() = 'owner') or public.is_platform_admin());
-- writes only through the functions below

create or replace function public._ai_month() returns text language sql stable set search_path = public as $$
  select to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM');
$$;

-- {monthly, used, month_left, topup_left, left, month}
create or replace function public._ai_balance(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_monthly int; v_used int; v_topin int; v_topout int; v_m text := public._ai_month();
begin
  select coalesce(s.ai_limit, c.ai_limit + s.branches * c.ai_per_branch) into v_monthly
    from public.subscriptions s join public.plan_catalog c on c.code = s.plan_code where s.tenant_id = p_tenant;
  v_monthly := coalesce(v_monthly, 0);
  select coalesce(sum(credits - from_topup), 0) into v_used from public.ai_usage where tenant_id = p_tenant and month = v_m;
  select coalesce(sum(credits), 0) into v_topin from public.ai_topups where tenant_id = p_tenant;
  select coalesce(sum(from_topup), 0) into v_topout from public.ai_usage where tenant_id = p_tenant;
  return jsonb_build_object('monthly', v_monthly, 'used', v_used, 'month_left', greatest(v_monthly - v_used, 0),
    'topup_left', greatest(v_topin - v_topout, 0), 'left', greatest(v_monthly - v_used, 0) + greatest(v_topin - v_topout, 0), 'month', v_m);
end $$;

-- for the app: this workspace's balance
create or replace function public.ai_status() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me public.members;
begin
  me := public._require_member();
  return public._ai_balance(me.tenant_id);
end $$;

-- called by the AI edge functions with the service role, before Claude is called
create or replace function public.ai_take(p_user uuid, p_kind text, p_credits int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare m public.members; st text; b jsonb; v_top int; v_id uuid;
begin
  select * into m from public.members where user_id = p_user and active limit 1;
  if m.id is null then raise exception 'Not a member of any workspace'; end if;
  if p_credits is null or p_credits < 1 or p_credits > 20 then raise exception 'Bad credit amount'; end if;
  st := public.sub_state(m.tenant_id);
  if st in ('expired', 'cancelled') then raise exception 'Your MuneemX plan has expired — renew it to use AI.'; end if;
  if not public.sub_has(m.tenant_id, 'ai') then raise exception 'AI features are in the Ultra and Max plans — ask MuneemX to upgrade.'; end if;
  perform pg_advisory_xact_lock(hashtext('ai:' || m.tenant_id::text));
  b := public._ai_balance(m.tenant_id);
  if (b->>'left')::int < p_credits then
    raise exception 'AI credits used up for this month (% of % used). Ask MuneemX for a top-up pack — it adds credits instantly.', b->>'used', b->>'monthly';
  end if;
  v_top := greatest(p_credits - (b->>'month_left')::int, 0);
  insert into public.ai_usage (tenant_id, user_id, kind, credits, from_topup, month)
    values (m.tenant_id, p_user, left(coalesce(p_kind, 'ai'), 30), p_credits, v_top, b->>'month') returning id into v_id;
  return jsonb_build_object('id', v_id, 'left', (b->>'left')::int - p_credits);
end $$;

-- the AI call failed: give the credits back (only recent rows)
create or replace function public.ai_refund(p_id uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.ai_usage where id = p_id and created_at > now() - interval '15 minutes';
$$;

-- ---------- platform admin ----------
create or replace function public.admin_ai_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'Platform admins only'; end if;
  return coalesce((select jsonb_object_agg(t.id, public._ai_balance(t.id)) from public.tenants t), '{}'::jsonb);
end $$;

create or replace function public.admin_add_ai_topup(p_tenant uuid, p_credits int, p_amount numeric, p_paid_on date, p_mode text, p_ref text, p_note text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'Platform admins only'; end if;
  if p_credits is null or p_credits < 1 then raise exception 'Enter the number of credits'; end if;
  insert into public.ai_topups (tenant_id, credits, amount, paid_on, mode, ref, note, created_by)
    values (p_tenant, p_credits, coalesce(p_amount, 0), coalesce(p_paid_on, current_date), coalesce(p_mode, 'UPI'), coalesce(p_ref, ''), coalesce(p_note, ''), auth.uid());
  return public._ai_balance(p_tenant);
end $$;

create or replace function public.admin_delete_ai_topup(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'Platform admins only'; end if;
  delete from public.ai_topups where id = p_id;
end $$;

-- admin_set_subscription now also stores a custom monthly AI credit number (blank = plan default)
create or replace function public.admin_set_subscription(p_tenant uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare c public.plan_catalog;
begin
  if not public.is_platform_admin() then raise exception 'Platform admins only'; end if;
  select * into c from public.plan_catalog where code = p->>'plan_code';
  if not found then raise exception 'Unknown plan'; end if;
  if (p->>'end_date')::date < (p->>'start_date')::date then raise exception 'End date is before the start date'; end if;
  insert into public.subscriptions as s (tenant_id, plan_code, monthly_price, branches, branch_price, cycle, discount_pct, discount_flat,
      gst_pct, start_date, end_date, grace_days, status, max_logins, extra_features, notes, ai_limit, updated_at, updated_by)
  values (p_tenant, c.code, coalesce((p->>'monthly_price')::numeric, c.price), coalesce((p->>'branches')::int, 0),
      coalesce((p->>'branch_price')::numeric, c.branch_price), coalesce(p->>'cycle', 'monthly'), coalesce((p->>'discount_pct')::numeric, 0),
      coalesce((p->>'discount_flat')::numeric, 0), coalesce((p->>'gst_pct')::numeric, 18), coalesce((p->>'start_date')::date, current_date),
      coalesce((p->>'end_date')::date, current_date + 30), coalesce((p->>'grace_days')::int, 7), coalesce(p->>'status', 'active'),
      nullif(p->>'max_logins', '')::int, case when jsonb_typeof(p->'extra_features') = 'array' then array(select jsonb_array_elements_text(p->'extra_features')) else '{}'::text[] end,
      coalesce(p->>'notes', ''), nullif(p->>'ai_limit', '')::int, now(), auth.uid())
  on conflict (tenant_id) do update set plan_code = excluded.plan_code, monthly_price = excluded.monthly_price, branches = excluded.branches,
      branch_price = excluded.branch_price, cycle = excluded.cycle, discount_pct = excluded.discount_pct, discount_flat = excluded.discount_flat,
      gst_pct = excluded.gst_pct, start_date = excluded.start_date, end_date = excluded.end_date, grace_days = excluded.grace_days,
      status = excluded.status, max_logins = excluded.max_logins, extra_features = excluded.extra_features, notes = excluded.notes,
      ai_limit = excluded.ai_limit, updated_at = now(), updated_by = auth.uid();
  update public.tenants set plan = c.name, status = case when p->>'status' = 'cancelled' then 'suspended' else 'active' end where id = p_tenant;
end $$;

revoke execute on function public._ai_month() from public, anon, authenticated;
revoke execute on function public._ai_balance(uuid) from public, anon, authenticated;
revoke execute on function public.ai_take(uuid, text, int) from public, anon, authenticated;
revoke execute on function public.ai_refund(uuid) from public, anon, authenticated;
grant execute on function public.ai_take(uuid, text, int) to service_role;
grant execute on function public.ai_refund(uuid) to service_role;
revoke execute on function public.ai_status() from public, anon;
grant execute on function public.ai_status() to authenticated;
revoke execute on function public.admin_ai_overview() from public, anon;
revoke execute on function public.admin_add_ai_topup(uuid, int, numeric, date, text, text, text) from public, anon;
revoke execute on function public.admin_delete_ai_topup(uuid) from public, anon;
grant execute on function public.admin_ai_overview() to authenticated;
grant execute on function public.admin_add_ai_topup(uuid, int, numeric, date, text, text, text) to authenticated;
grant execute on function public.admin_delete_ai_topup(uuid) to authenticated;
