-- =========================================================
-- MuneemX — staff notifications (bell): owner / manager send news, offers and alerts to staff
-- =========================================================
create table if not exists public.notices (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  shop_id uuid references public.shops(id) on delete cascade,          -- null = every shop
  to_role text check (to_role in ('salesman','manager','waiter','housekeeping','auditor')),  -- null = everyone
  to_member uuid references public.members(id) on delete cascade,      -- one person
  kind text not null default 'news' check (kind in ('news','offer','alert')),
  title text not null check (length(title) between 1 and 80),
  body text not null default '' check (length(body) <= 600),
  member_id uuid references public.members(id) on delete set null,     -- sender
  created_at timestamptz not null default now());
create index if not exists notices_tenant_ts on public.notices (tenant_id, created_at desc);
create table if not exists public.notice_reads (
  notice_id uuid not null references public.notices(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (notice_id, member_id));

alter table public.notices enable row level security;
alter table public.notice_reads enable row level security;
drop policy if exists notices_read on public.notices;
-- staff see what is meant for them; the owner and managers also see what they sent
create policy notices_read on public.notices for select to authenticated using (
  tenant_id = public.my_tenant() and (
    member_id = public.my_member_id() or public.my_role() = 'owner'
    or ((to_member is null or to_member = public.my_member_id())
        and (to_role is null or to_role = public.my_role())
        and (shop_id is null or shop_id = public.my_shop()))));
drop policy if exists notice_reads_read on public.notice_reads;
create policy notice_reads_read on public.notice_reads for select to authenticated using (
  tenant_id = public.my_tenant() and (member_id = public.my_member_id() or public.my_role() in ('owner','manager')));

create or replace function public.notice_send(p_shop uuid, p_role text, p_member uuid, p_kind text, p_title text, p_body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare me public.members; v uuid; sh uuid := p_shop;
begin
  me := public._require_member();
  if me.role not in ('owner','manager') then raise exception 'Only the owner or a manager can send notifications'; end if;
  if btrim(coalesce(p_title, '')) = '' then raise exception 'Write a title'; end if;
  if me.role = 'manager' then sh := me.shop_id; end if;   -- a manager writes to his own shop
  if sh is not null and not exists (select 1 from public.shops where id = sh and tenant_id = me.tenant_id) then raise exception 'Shop not found'; end if;
  if p_member is not null and not exists (select 1 from public.members where id = p_member and tenant_id = me.tenant_id) then raise exception 'Staff not found'; end if;
  insert into public.notices (tenant_id, shop_id, to_role, to_member, kind, title, body, member_id)
  values (me.tenant_id, sh, nullif(p_role, ''), p_member, coalesce(nullif(p_kind, ''), 'news'), left(btrim(p_title), 80), left(coalesce(p_body, ''), 600), me.id) returning id into v;
  return v;
end $$;

create or replace function public.notice_read(p_ids uuid[]) returns void
language plpgsql security definer set search_path = public as $$
declare me public.members;
begin
  me := public._require_member();
  insert into public.notice_reads (notice_id, member_id, tenant_id)
  select n.id, me.id, me.tenant_id from public.notices n where n.id = any(p_ids) and n.tenant_id = me.tenant_id
  on conflict do nothing;
end $$;

create or replace function public.notice_delete(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me public.members;
begin
  me := public._require_member();
  delete from public.notices where id = p_id and tenant_id = me.tenant_id and (member_id = me.id or me.role = 'owner');
end $$;

revoke execute on function public.notice_send(uuid, text, uuid, text, text, text) from public, anon;
revoke execute on function public.notice_read(uuid[]) from public, anon;
revoke execute on function public.notice_delete(uuid) from public, anon;
grant execute on function public.notice_send(uuid, text, uuid, text, text, text) to authenticated;
grant execute on function public.notice_read(uuid[]) to authenticated;
grant execute on function public.notice_delete(uuid) to authenticated;
do $$ begin
  begin alter publication supabase_realtime add table public.notices; exception when others then null; end;
end $$;
