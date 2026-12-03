-- =========================================================
-- MuneemX — AI Manager: one saved AI advice report per shop per day
--   Written by the ai-manager edge function (service role) through ai_save_report,
--   read by the shop's owner / manager. Saving it means the advice is paid for once
--   a day and is the same on every device.
-- =========================================================

create table if not exists public.ai_reports (
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  shop_id    uuid not null references public.shops(id) on delete cascade,
  day        date not null,
  data       jsonb not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  primary key (tenant_id, shop_id, day)
);
alter table public.ai_reports enable row level security;
drop policy if exists ai_reports_read on public.ai_reports;
create policy ai_reports_read on public.ai_reports for select to authenticated
  using ((tenant_id = public.my_tenant() and public.my_role() in ('owner', 'manager')) or public.is_platform_admin());

create or replace function public.ai_save_report(p_user uuid, p_shop uuid, p_data jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare m public.members;
begin
  select * into m from public.members where user_id = p_user and active limit 1;
  if m.id is null then raise exception 'Not a member of any workspace'; end if;
  if m.role not in ('owner', 'manager') then raise exception 'Only an owner or manager can use the AI Manager'; end if;
  if not exists (select 1 from public.shops where id = p_shop and tenant_id = m.tenant_id) then raise exception 'Shop not found'; end if;
  if m.role = 'manager' and m.shop_id is distinct from p_shop then raise exception 'You can only see your own shop'; end if;
  insert into public.ai_reports (tenant_id, shop_id, day, data, created_by)
    values (m.tenant_id, p_shop, (now() at time zone 'Asia/Kolkata')::date, p_data, p_user)
  on conflict (tenant_id, shop_id, day) do update set data = excluded.data, created_by = excluded.created_by, created_at = now();
end $$;

revoke execute on function public.ai_save_report(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.ai_save_report(uuid, uuid, jsonb) to service_role;
