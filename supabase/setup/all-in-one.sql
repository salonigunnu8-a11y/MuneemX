-- MuneemX — ALL MIGRATIONS IN ONE FILE (paste into Supabase → SQL Editor → Run, once)

-- >>> 20261123000001_schema.sql
-- =====================================================================
-- MuneemX — core schema (multi-tenant, white-label liquor retail OS)
-- Run in Supabase: SQL Editor → paste each migration in order → Run.
-- =====================================================================
create extension if not exists pgcrypto with schema extensions;

-- ---------- tenants (one per client business) ----------
create table if not exists public.tenants (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,40}$'),
  name        text not null,
  tagline     text default '',
  color       text not null default '#6d28d9',
  logo        text not null default 'MX',
  type        text not null default 'Individual shop',
  plan        text not null default 'Starter',
  city        text default '',
  status      text not null default 'active',
  footer      text default 'Please drink responsibly. Sale to persons below the legal age is prohibited.',
  policies    jsonb not null default '{"requireScan":true,"override":true,"mrpLock":true,"stockLock":true,"ageCheck":true,"ageLimit":21}',
  created_at  timestamptz not null default now()
);

create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- ---------- shops ----------
create table if not exists public.shops (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  name        text not null,
  code        text not null,
  address     text default '',
  license     text default '',
  upi         text default '',
  seq         integer not null default 0,
  last_hash   text not null default '0000000000000000',
  created_at  timestamptz not null default now(),
  unique (tenant_id, code)
);

-- ---------- members (staff & owners; one membership per login) ----------
create table if not exists public.members (
  id                 uuid primary key default gen_random_uuid(),
  tenant_id          uuid not null references public.tenants(id) on delete cascade,
  user_id            uuid unique references auth.users(id) on delete set null,
  name               text not null,
  username           text not null check (username ~ '^[a-z0-9][a-z0-9._-]{1,30}$'),
  role               text not null check (role in ('owner','manager','salesman')),
  shop_id            uuid references public.shops(id) on delete set null,
  phone              text default '',
  salary             numeric(12,2) not null default 0,
  commission         numeric(5,2) not null default 0,
  active             boolean not null default true,
  joined_at          timestamptz not null default now(),
  unique (tenant_id, username)
);

-- approval PINs live in their own table with no read policy at all
create table if not exists public.member_secrets (
  member_id  uuid primary key references public.members(id) on delete cascade,
  pin_hash   text not null
);

-- ---------- products (tenant_id null = MuneemX master catalog) ----------
create table if not exists public.products (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid references public.tenants(id) on delete cascade,
  brand       text not null,
  name        text not null default '',
  category    text not null,
  pack        text not null,
  size_ml     integer not null default 0,
  mrp         numeric(10,2) not null check (mrp >= 0),
  cost        numeric(10,2) not null default 0,
  barcode     text not null,
  popularity  numeric not null default 1,
  source      text not null default 'manual',
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);
create unique index if not exists products_barcode_scope
  on public.products (coalesce(tenant_id, '00000000-0000-0000-0000-000000000000'::uuid), barcode);

-- ---------- stock (current quantity per shop & product) ----------
create table if not exists public.stock (
  shop_id     uuid not null references public.shops(id) on delete cascade,
  product_id  uuid not null references public.products(id) on delete cascade,
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  qty         integer not null default 0,
  primary key (shop_id, product_id)
);

-- ---------- sales (locked bills) ----------
create table if not exists public.sales (
  id           uuid primary key default gen_random_uuid(),
  bill_no      text not null,
  tenant_id    uuid not null references public.tenants(id) on delete cascade,
  shop_id      uuid not null references public.shops(id) on delete cascade,
  member_id    uuid not null references public.members(id),
  ts           timestamptz not null default now(),
  total        numeric(12,2) not null,
  cost         numeric(12,2) not null,
  mode         text not null check (mode in ('Cash','UPI','Split')),
  cash         numeric(12,2) not null default 0,
  upi          numeric(12,2) not null default 0,
  upi_ref      text default '',
  status       text not null default 'locked' check (status in ('locked','void')),
  prev_hash    text not null,
  hash         text not null,
  void_by      uuid references public.members(id),
  void_reason  text,
  void_ts      timestamptz,
  unique (shop_id, bill_no)
);
create index if not exists sales_tenant_ts on public.sales (tenant_id, ts desc);
create index if not exists sales_shop_ts on public.sales (shop_id, ts);

create table if not exists public.sale_items (
  id          bigserial primary key,
  sale_id     uuid not null references public.sales(id) on delete cascade,
  product_id  uuid not null references public.products(id),
  qty         integer not null check (qty > 0),
  price       numeric(10,2) not null,
  cost        numeric(10,2) not null,
  method      text not null check (method in ('scan','ai','ovr','man'))
);
create index if not exists sale_items_sale on public.sale_items (sale_id);

-- ---------- stock movements (opening, inward, transfer, adjust) ----------
create table if not exists public.stock_moves (
  id          bigserial primary key,
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  shop_id     uuid not null references public.shops(id) on delete cascade,
  product_id  uuid not null references public.products(id),
  qty         integer not null,
  type        text not null check (type in ('opening','inward','transfer','adjust')),
  ref         text default '',
  party       text default '',
  member_id   uuid references public.members(id),
  ts          timestamptz not null default now()
);
create index if not exists stock_moves_shop_ts on public.stock_moves (shop_id, ts);

-- ---------- expenses ----------
create table if not exists public.expenses (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  shop_id     uuid not null references public.shops(id) on delete cascade,
  ts          timestamptz not null default now(),
  category    text not null,
  amount      numeric(12,2) not null check (amount > 0),
  note        text default '',
  mode        text not null default 'Cash' check (mode in ('Cash','UPI','Bank')),
  member_id   uuid references public.members(id)
);
create index if not exists expenses_shop_ts on public.expenses (shop_id, ts);

-- ---------- staff: attendance, advances, payroll ----------
create table if not exists public.attendance (
  member_id   uuid not null references public.members(id) on delete cascade,
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  day         date not null,
  status      text not null check (status in ('P','H','A')),
  primary key (member_id, day)
);

create table if not exists public.advances (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  member_id   uuid not null references public.members(id) on delete cascade,
  ts          timestamptz not null default now(),
  amount      numeric(12,2) not null check (amount > 0),
  note        text default ''
);

create table if not exists public.payroll (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  member_id   uuid not null references public.members(id) on delete cascade,
  month       text not null check (month ~ '^\d{4}-\d{2}$'),
  net         numeric(12,2) not null,
  approved_by uuid references public.members(id),
  ts          timestamptz not null default now(),
  unique (member_id, month)
);

-- ---------- day close ----------
create table if not exists public.day_closings (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  shop_id     uuid not null references public.shops(id) on delete cascade,
  day         date not null,
  expected    numeric(12,2) not null,
  counted     numeric(12,2) not null,
  variance    numeric(12,2) not null,
  member_id   uuid references public.members(id),
  ts          timestamptz not null default now(),
  unique (shop_id, day)
);

-- ---------- audit trail ----------
create table if not exists public.audit_log (
  id          bigserial primary key,
  tenant_id   uuid references public.tenants(id) on delete cascade,
  ts          timestamptz not null default now(),
  member_id   uuid references public.members(id),
  user_id     uuid,
  action      text not null,
  detail      text default ''
);
create index if not exists audit_tenant_ts on public.audit_log (tenant_id, ts desc);

-- >>> 20261123000002_security.sql
-- =====================================================================
-- MuneemX — helper functions & row-level security
-- Every table is locked down. Reads go through RLS; risky writes
-- (bills, stock, salary) only through SECURITY DEFINER functions.
-- =====================================================================

create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid());
$$;

create or replace function public.my_member() returns public.members
language sql stable security definer set search_path = public as $$
  select * from public.members where user_id = auth.uid() and active limit 1;
$$;

create or replace function public.my_member_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.members where user_id = auth.uid() and active limit 1;
$$;

create or replace function public.my_tenant() returns uuid
language sql stable security definer set search_path = public as $$
  select tenant_id from public.members where user_id = auth.uid() and active limit 1;
$$;

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.members where user_id = auth.uid() and active limit 1;
$$;

create or replace function public.my_shop() returns uuid
language sql stable security definer set search_path = public as $$
  select shop_id from public.members where user_id = auth.uid() and active limit 1;
$$;

-- can the caller see this shop's data at all?
create or replace function public.can_see_shop(p_shop uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_platform_admin() or exists (
    select 1 from public.shops s join public.members m on m.tenant_id = s.tenant_id
    where s.id = p_shop and m.user_id = auth.uid() and m.active
      and (m.role = 'owner' or m.shop_id = s.id));
$$;

-- can the caller manage this shop (owner, or manager of that shop)?
create or replace function public.can_manage_shop(p_shop uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.shops s join public.members m on m.tenant_id = s.tenant_id
    where s.id = p_shop and m.user_id = auth.uid() and m.active
      and (m.role = 'owner' or (m.role = 'manager' and m.shop_id = s.id)));
$$;

create or replace function public.can_manage_member(p_member uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.members t join public.members m on m.tenant_id = t.tenant_id
    where t.id = p_member and m.user_id = auth.uid() and m.active
      and (m.role = 'owner' or (m.role = 'manager' and m.shop_id = t.shop_id)));
$$;

-- ---------------- enable RLS everywhere ----------------
alter table public.tenants         enable row level security;
alter table public.platform_admins enable row level security;
alter table public.shops           enable row level security;
alter table public.members         enable row level security;
alter table public.member_secrets  enable row level security;
alter table public.products        enable row level security;
alter table public.stock           enable row level security;
alter table public.sales           enable row level security;
alter table public.sale_items      enable row level security;
alter table public.stock_moves     enable row level security;
alter table public.expenses        enable row level security;
alter table public.attendance      enable row level security;
alter table public.advances        enable row level security;
alter table public.payroll         enable row level security;
alter table public.day_closings    enable row level security;
alter table public.audit_log       enable row level security;

-- tenants
create policy tenants_read on public.tenants for select
  using (id = public.my_tenant() or public.is_platform_admin());
create policy tenants_owner_update on public.tenants for update
  using (id = public.my_tenant() and public.my_role() = 'owner')
  with check (id = public.my_tenant());
create policy tenants_admin_update on public.tenants for update
  using (public.is_platform_admin()) with check (true);

create policy admins_self on public.platform_admins for select using (user_id = auth.uid());

-- shops
create policy shops_read on public.shops for select
  using (tenant_id = public.my_tenant() or public.is_platform_admin());
create policy shops_owner_insert on public.shops for insert
  with check (tenant_id = public.my_tenant() and public.my_role() = 'owner');
create policy shops_owner_update on public.shops for update
  using (tenant_id = public.my_tenant() and public.my_role() = 'owner')
  with check (tenant_id = public.my_tenant());

-- members (PIN hashes are in member_secrets, which has RLS on and no policies)
create policy members_read on public.members for select
  using (tenant_id = public.my_tenant() or public.is_platform_admin());
create policy members_owner_update on public.members for update
  using (tenant_id = public.my_tenant() and public.my_role() = 'owner')
  with check (tenant_id = public.my_tenant());

-- products
create policy products_read on public.products for select
  using (tenant_id is null or tenant_id = public.my_tenant() or public.is_platform_admin());
create policy products_insert on public.products for insert
  with check (tenant_id = public.my_tenant() and public.my_role() in ('owner','manager'));
create policy products_update on public.products for update
  using (tenant_id = public.my_tenant() and public.my_role() in ('owner','manager'))
  with check (tenant_id = public.my_tenant());
create policy products_admin_master on public.products for all
  using (public.is_platform_admin()) with check (public.is_platform_admin());

-- stock (writes only via functions)
create policy stock_read on public.stock for select using (public.can_see_shop(shop_id));

-- sales
create policy sales_read on public.sales for select using (
  public.is_platform_admin() or (
    tenant_id = public.my_tenant() and (
      public.my_role() = 'owner'
      or (public.my_role() = 'manager' and shop_id = public.my_shop())
      or (public.my_role() = 'salesman' and member_id = public.my_member_id()))));
create policy sale_items_read on public.sale_items for select
  using (exists (select 1 from public.sales s where s.id = sale_id));

-- stock moves
create policy moves_read on public.stock_moves for select
  using (public.can_manage_shop(shop_id) or public.is_platform_admin());

-- expenses
create policy expenses_read on public.expenses for select
  using (public.can_manage_shop(shop_id) or public.is_platform_admin());
create policy expenses_insert on public.expenses for insert
  with check (public.can_manage_shop(shop_id) and tenant_id = public.my_tenant()
              and member_id = public.my_member_id());

-- attendance
create policy att_read on public.attendance for select
  using (public.can_manage_member(member_id) or member_id = public.my_member_id() or public.is_platform_admin());
create policy att_write on public.attendance for insert
  with check (public.can_manage_member(member_id) and tenant_id = public.my_tenant());
create policy att_update on public.attendance for update
  using (public.can_manage_member(member_id)) with check (public.can_manage_member(member_id));

-- advances
create policy adv_read on public.advances for select
  using (public.can_manage_member(member_id) or member_id = public.my_member_id() or public.is_platform_admin());
create policy adv_insert on public.advances for insert
  with check (public.can_manage_member(member_id) and tenant_id = public.my_tenant());

-- payroll (insert via pay_salary)
create policy pay_read on public.payroll for select
  using (public.can_manage_member(member_id) or member_id = public.my_member_id() or public.is_platform_admin());

-- day closings
create policy close_read on public.day_closings for select
  using (public.can_manage_shop(shop_id) or public.is_platform_admin());
create policy close_insert on public.day_closings for insert
  with check (public.can_manage_shop(shop_id) and tenant_id = public.my_tenant()
              and member_id = public.my_member_id());

-- audit
create policy audit_read on public.audit_log for select using (
  public.is_platform_admin() or (tenant_id = public.my_tenant() and public.my_role() in ('owner','manager')));

-- >>> 20261123000003_functions.sql
-- =====================================================================
-- MuneemX — business functions (called from the app with supabase.rpc)
-- =====================================================================

-- ---------- internal helpers ----------
create or replace function public._audit(p_tenant uuid, p_action text, p_detail text)
returns void language sql security definer set search_path = public as $$
  insert into public.audit_log (tenant_id, member_id, user_id, action, detail)
  values (p_tenant, public.my_member_id(), auth.uid(), p_action, coalesce(p_detail,''));
$$;

create or replace function public._require_member() returns public.members
language plpgsql stable security definer set search_path = public as $$
declare m public.members;
begin
  select * into m from public.members where user_id = auth.uid() and active limit 1;
  if m.id is null then raise exception 'Not a member of any workspace' using errcode = '42501'; end if;
  return m;
end $$;

create or replace function public._check_pin(p_member uuid, p_pin text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from public.member_secrets
                 where member_id = p_member and pin_hash = extensions.crypt(p_pin, pin_hash));
$$;

-- approver must be owner of the tenant, or manager of the given shop
create or replace function public._approve(p_tenant uuid, p_shop uuid, p_approver uuid, p_pin text)
returns public.members language plpgsql stable security definer set search_path = public as $$
declare a public.members;
begin
  select * into a from public.members where id = p_approver and tenant_id = p_tenant and active;
  if a.id is null or not (a.role = 'owner' or (a.role = 'manager' and (p_shop is null or a.shop_id = p_shop))) then
    raise exception 'Approver is not allowed for this shop' using errcode = '42501';
  end if;
  if not public._check_pin(a.id, coalesce(p_pin,'')) then
    raise exception 'Wrong approval PIN' using errcode = '28P01';
  end if;
  return a;
end $$;

-- ---------- public: branding for the sign-in page (no login needed) ----------
create or replace function public.workspace_public(p_slug text)
returns table (id uuid, slug text, name text, tagline text, color text, logo text)
language sql stable security definer set search_path = public as $$
  select id, slug, name, tagline, color, logo from public.tenants
  where slug = lower(p_slug) and status = 'active';
$$;
grant execute on function public.workspace_public(text) to anon, authenticated;

-- ---------- create a workspace (self sign-up, or by platform admin) ----------
create or replace function public.create_workspace(
  p_name text, p_slug text, p_city text, p_type text, p_plan text, p_color text,
  p_owner_name text, p_owner_username text, p_owner_pin text, p_first_shop text,
  p_owner_user uuid default null)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare t uuid; s uuid; m uuid; owner_uid uuid; code text;
begin
  if p_owner_user is not null then
    if not public.is_platform_admin() then raise exception 'Only platform admins can create workspaces for others'; end if;
    owner_uid := p_owner_user;
  else
    owner_uid := auth.uid();
    if owner_uid is null then raise exception 'Sign in first'; end if;
  end if;
  if exists (select 1 from public.members where user_id = owner_uid) then
    raise exception 'This login already belongs to a workspace';
  end if;
  if length(coalesce(p_owner_pin,'')) < 4 then raise exception 'Approval PIN must have at least 4 digits'; end if;

  insert into public.tenants (slug, name, tagline, color, logo, type, plan, city)
  values (lower(p_slug), p_name, coalesce(p_type,'') || case when coalesce(p_city,'') <> '' then ' · ' || p_city else '' end,
          coalesce(nullif(p_color,''),'#6d28d9'),
          upper(left(regexp_replace(initcap(p_name), '[^A-Z]', '', 'g') || 'MX', 2)),
          coalesce(nullif(p_type,''),'Individual shop'), coalesce(nullif(p_plan,''),'Starter'), coalesce(p_city,''))
  returning id into t;

  code := upper(left(regexp_replace(p_name, '[^A-Za-z]', '', 'g') || 'SHP', 3));
  insert into public.shops (tenant_id, name, code, address)
  values (t, coalesce(nullif(p_first_shop,''),'Main shop'), code, coalesce(p_city,'')) returning id into s;

  insert into public.members (tenant_id, user_id, name, username, role)
  values (t, owner_uid, p_owner_name, lower(p_owner_username), 'owner') returning id into m;
  insert into public.member_secrets values (m, extensions.crypt(p_owner_pin, extensions.gen_salt('bf')));

  insert into public.stock (shop_id, product_id, tenant_id, qty)
  select s, p.id, t, 0 from public.products p where p.tenant_id is null;

  insert into public.audit_log (tenant_id, member_id, user_id, action, detail)
  values (t, m, auth.uid(), 'Workspace provisioned', coalesce(p_plan,'Starter'));
  return t;
end $$;

-- ---------- staff ----------
create or replace function public.add_staff(
  p_user uuid, p_name text, p_username text, p_role text, p_shop uuid,
  p_phone text, p_salary numeric, p_commission numeric, p_pin text)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare me public.members; m uuid;
begin
  me := public._require_member();
  if me.role <> 'owner' then raise exception 'Only the owner can add staff'; end if;
  if p_role not in ('manager','salesman') then raise exception 'Role must be manager or salesman'; end if;
  if not exists (select 1 from public.shops where id = p_shop and tenant_id = me.tenant_id) then
    raise exception 'Shop not found in your workspace';
  end if;
  if exists (select 1 from public.members where user_id = p_user) then raise exception 'Login already used'; end if;
  insert into public.members (tenant_id, user_id, name, username, role, shop_id, phone, salary, commission)
  values (me.tenant_id, p_user, p_name, lower(p_username), p_role, p_shop, coalesce(p_phone,''),
          coalesce(p_salary,0), coalesce(p_commission,0)) returning id into m;
  insert into public.member_secrets values (m, extensions.crypt(p_pin, extensions.gen_salt('bf')));
  perform public._audit(me.tenant_id, 'Staff added', p_name || ' (' || p_role || ')');
  return m;
end $$;

create or replace function public.set_approval_pin(p_member uuid, p_pin text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare me public.members;
begin
  me := public._require_member();
  if not (p_member = me.id or (me.role = 'owner' and exists (select 1 from public.members where id = p_member and tenant_id = me.tenant_id))) then
    raise exception 'Not allowed';
  end if;
  insert into public.member_secrets values (p_member, extensions.crypt(p_pin, extensions.gen_salt('bf')))
  on conflict (member_id) do update set pin_hash = excluded.pin_hash;
  perform public._audit(me.tenant_id, 'Approval PIN changed', p_member::text);
end $$;

create or replace function public.verify_approval(p_shop uuid, p_approver uuid, p_pin text)
returns boolean language plpgsql security definer set search_path = public as $$
declare me public.members;
begin
  me := public._require_member();
  perform public._approve(me.tenant_id, p_shop, p_approver, p_pin);
  return true;
exception when others then
  return false;
end $$;

-- ---------- billing: lock a sale ----------
-- p_lines: [{"product_id":uuid,"qty":int,"method":"scan|ai|ovr|man"}]
create or replace function public.lock_sale(
  p_shop uuid, p_lines jsonb, p_mode text, p_cash numeric default 0,
  p_upi_ref text default '', p_approver uuid default null, p_pin text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  me public.members; sh public.shops; pol jsonb; ln jsonb; p public.products;
  q int; meth text; have int; total numeric := 0; cst numeric := 0; has_ovr boolean := false;
  v_cash numeric; v_upi numeric; v_no text; v_ts timestamptz := now(); v_hash text; v_id uuid; items text := '';
begin
  me := public._require_member();
  select * into sh from public.shops where id = p_shop and tenant_id = me.tenant_id for update;
  if sh.id is null then raise exception 'Shop not found'; end if;
  if me.role <> 'owner' and me.shop_id is distinct from p_shop then raise exception 'You can only bill at your own shop'; end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then raise exception 'Bill is empty'; end if;
  if p_mode not in ('Cash','UPI','Split') then raise exception 'Unknown payment mode'; end if;
  select policies into pol from public.tenants where id = me.tenant_id;

  -- validate every line first
  for ln in select * from jsonb_array_elements(p_lines) loop
    q := (ln->>'qty')::int; meth := coalesce(ln->>'method','scan');
    if q is null or q <= 0 then raise exception 'Bad quantity'; end if;
    select * into p from public.products where id = (ln->>'product_id')::uuid
      and (tenant_id is null or tenant_id = me.tenant_id) and active;
    if p.id is null then raise exception 'Product not in database — sale locked'; end if;
    if meth = 'ovr' then has_ovr := true;
    elsif meth = 'man' and coalesce((pol->>'requireScan')::boolean, true) then raise exception 'Scan required for %', p.brand;
    elsif meth not in ('scan','ai','man') then raise exception 'Bad method'; end if;
    if coalesce((pol->>'stockLock')::boolean, true) then
      select coalesce(qty,0) into have from public.stock where shop_id = p_shop and product_id = p.id;
      if coalesce(have,0) < q then raise exception 'Stock lock: only % of % % in stock', coalesce(have,0), p.brand, p.pack; end if;
    end if;
    total := total + p.mrp * q; cst := cst + p.cost * q;   -- price is always MRP (server decides)
    items := items || p.id::text || 'x' || q || '@' || p.mrp || ',';
  end loop;

  if has_ovr then
    if not coalesce((pol->>'override')::boolean, true) then raise exception 'Manual override is disabled'; end if;
    perform public._approve(me.tenant_id, p_shop, p_approver, p_pin);
  end if;

  if p_mode = 'Cash' then v_cash := total; elsif p_mode = 'UPI' then v_cash := 0;
  else
    if coalesce(p_cash,0) <= 0 or p_cash >= total then raise exception 'Split: cash part must be between 0 and the total'; end if;
    v_cash := p_cash;
  end if;
  v_upi := total - v_cash;

  v_no := sh.code || '-' || lpad((sh.seq + 1)::text, 5, '0');
  v_hash := left(encode(extensions.digest(sh.last_hash || '|' || v_no || '|' || (extract(epoch from v_ts)*1000)::bigint
            || '|' || total || '|' || p_mode || '|' || items, 'sha256'), 'hex'), 16);

  insert into public.sales (bill_no, tenant_id, shop_id, member_id, ts, total, cost, mode, cash, upi, upi_ref, prev_hash, hash)
  values (v_no, me.tenant_id, p_shop, me.id, v_ts, total, cst, p_mode, v_cash, v_upi, coalesce(p_upi_ref,''), sh.last_hash, v_hash)
  returning id into v_id;

  for ln in select * from jsonb_array_elements(p_lines) loop
    select * into p from public.products where id = (ln->>'product_id')::uuid;
    insert into public.sale_items (sale_id, product_id, qty, price, cost, method)
    values (v_id, p.id, (ln->>'qty')::int, p.mrp, p.cost, coalesce(ln->>'method','scan'));
    insert into public.stock (shop_id, product_id, tenant_id, qty) values (p_shop, p.id, me.tenant_id, -(ln->>'qty')::int)
    on conflict (shop_id, product_id) do update set qty = public.stock.qty - (ln->>'qty')::int;
  end loop;

  update public.shops set seq = seq + 1, last_hash = v_hash where id = p_shop;
  if has_ovr then perform public._audit(me.tenant_id, 'Bill with manual override', v_no); end if;

  return jsonb_build_object('id', v_id, 'bill_no', v_no, 'ts', v_ts, 'total', total, 'cost', cst, 'mode', p_mode,
    'cash', v_cash, 'upi', v_upi, 'prev_hash', sh.last_hash, 'hash', v_hash);
end $$;

-- ---------- void a sale (keeps the record, restores stock) ----------
create or replace function public.void_sale(p_sale uuid, p_reason text, p_approver uuid, p_pin text)
returns void language plpgsql security definer set search_path = public as $$
declare me public.members; s public.sales; a public.members;
begin
  me := public._require_member();
  select * into s from public.sales where id = p_sale and tenant_id = me.tenant_id for update;
  if s.id is null then raise exception 'Bill not found'; end if;
  if s.status = 'void' then raise exception 'Bill already void'; end if;
  if not public.can_manage_shop(s.shop_id) then raise exception 'Only a manager or owner can void'; end if;
  a := public._approve(me.tenant_id, s.shop_id, p_approver, p_pin);
  update public.sales set status = 'void', void_by = a.id, void_reason = p_reason, void_ts = now() where id = s.id;
  update public.stock st set qty = st.qty + i.qty from public.sale_items i
    where i.sale_id = s.id and st.shop_id = s.shop_id and st.product_id = i.product_id;
  perform public._audit(me.tenant_id, 'Bill voided', s.bill_no || ' · ₹' || s.total || ' · ' || p_reason || ' · approved by ' || a.name);
end $$;

-- ---------- ledger integrity check ----------
create or replace function public.verify_ledger(p_shop uuid)
returns table (bills int, broken int) language plpgsql stable security definer set search_path = public, extensions as $$
declare r record; prev text := '0000000000000000'; n int := 0; b int := 0; items text; h text;
begin
  if not public.can_see_shop(p_shop) then raise exception 'Not allowed'; end if;
  for r in select * from public.sales where shop_id = p_shop order by ts, bill_no loop
    select string_agg(product_id::text || 'x' || qty || '@' || price, ',' order by id) || ',' into items
      from public.sale_items where sale_id = r.id;
    h := left(encode(extensions.digest(r.prev_hash || '|' || r.bill_no || '|' || (extract(epoch from r.ts)*1000)::bigint
         || '|' || r.total || '|' || r.mode || '|' || coalesce(items,''), 'sha256'), 'hex'), 16);
    if r.prev_hash <> prev or h <> r.hash then b := b + 1; end if;
    prev := r.hash; n := n + 1;
  end loop;
  return query select n, b;
end $$;

-- ---------- stock: receive, transfer, count ----------
create or replace function public.receive_stock(p_shop uuid, p_ref text, p_party text, p_lines jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare me public.members; ln jsonb; n int := 0; q int; pid uuid;
begin
  me := public._require_member();
  if not public.can_manage_shop(p_shop) then raise exception 'Not allowed for this shop'; end if;
  for ln in select * from jsonb_array_elements(p_lines) loop
    q := (ln->>'qty')::int; pid := (ln->>'product_id')::uuid;
    if q is null or q <= 0 then continue; end if;
    if not exists (select 1 from public.products where id = pid and (tenant_id is null or tenant_id = me.tenant_id)) then
      raise exception 'Unknown product'; end if;
    insert into public.stock (shop_id, product_id, tenant_id, qty) values (p_shop, pid, me.tenant_id, q)
      on conflict (shop_id, product_id) do update set qty = public.stock.qty + q;
    insert into public.stock_moves (tenant_id, shop_id, product_id, qty, type, ref, party, member_id)
      values (me.tenant_id, p_shop, pid, q, 'inward', coalesce(p_ref,''), coalesce(p_party,''), me.id);
    n := n + q;
  end loop;
  perform public._audit(me.tenant_id, 'Stock received', coalesce(p_ref,'') || ' · ' || n || ' units');
  return n;
end $$;

create or replace function public.transfer_stock(p_from uuid, p_to uuid, p_lines jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare me public.members; ln jsonb; q int; pid uuid; have int; ref text := 'TRF-' || to_char(now(),'YYMMDDHH24MISS');
begin
  me := public._require_member();
  if me.role <> 'owner' then raise exception 'Only the owner can transfer between shops'; end if;
  if p_from = p_to then raise exception 'Pick two different shops'; end if;
  if (select count(*) from public.shops where id in (p_from,p_to) and tenant_id = me.tenant_id) <> 2 then raise exception 'Shop not found'; end if;
  for ln in select * from jsonb_array_elements(p_lines) loop
    q := (ln->>'qty')::int; pid := (ln->>'product_id')::uuid;
    select qty into have from public.stock where shop_id = p_from and product_id = pid for update;
    if coalesce(have,0) < q then raise exception 'Not enough stock at the sending shop'; end if;
    update public.stock set qty = qty - q where shop_id = p_from and product_id = pid;
    insert into public.stock (shop_id, product_id, tenant_id, qty) values (p_to, pid, me.tenant_id, q)
      on conflict (shop_id, product_id) do update set qty = public.stock.qty + q;
    insert into public.stock_moves (tenant_id, shop_id, product_id, qty, type, ref, member_id) values
      (me.tenant_id, p_from, pid, -q, 'transfer', ref, me.id), (me.tenant_id, p_to, pid, q, 'transfer', ref, me.id);
  end loop;
  perform public._audit(me.tenant_id, 'Stock transfer', ref);
  return ref;
end $$;

-- p_counts: [{"product_id":uuid,"counted":int}]
create or replace function public.adjust_stock(p_shop uuid, p_counts jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare me public.members; ln jsonb; pid uuid; c int; cur int; n int := 0;
begin
  me := public._require_member();
  if not public.can_manage_shop(p_shop) then raise exception 'Not allowed for this shop'; end if;
  for ln in select * from jsonb_array_elements(p_counts) loop
    pid := (ln->>'product_id')::uuid; c := greatest(0,(ln->>'counted')::int);
    select qty into cur from public.stock where shop_id = p_shop and product_id = pid for update;
    cur := coalesce(cur,0);
    if c <> cur then
      insert into public.stock (shop_id, product_id, tenant_id, qty) values (p_shop, pid, me.tenant_id, c)
        on conflict (shop_id, product_id) do update set qty = c;
      insert into public.stock_moves (tenant_id, shop_id, product_id, qty, type, ref, member_id)
        values (me.tenant_id, p_shop, pid, c - cur, 'adjust', 'Physical count', me.id);
      n := n + 1;
    end if;
  end loop;
  perform public._audit(me.tenant_id, 'Stock count posted', n || ' variances');
  return n;
end $$;

-- ---------- salary ----------
create or replace function public.pay_salary(p_member uuid, p_month text, p_net numeric, p_approver uuid, p_pin text)
returns void language plpgsql security definer set search_path = public as $$
declare me public.members; t public.members; a public.members;
begin
  me := public._require_member();
  select * into t from public.members where id = p_member and tenant_id = me.tenant_id;
  if t.id is null or not public.can_manage_member(p_member) then raise exception 'Not allowed'; end if;
  a := public._approve(me.tenant_id, t.shop_id, p_approver, p_pin);
  insert into public.payroll (tenant_id, member_id, month, net, approved_by) values (me.tenant_id, p_member, p_month, p_net, a.id);
  insert into public.expenses (tenant_id, shop_id, category, amount, note, mode, member_id)
    values (me.tenant_id, t.shop_id, 'Salary', p_net, t.name || ' · ' || p_month, 'Bank', a.id);
  perform public._audit(me.tenant_id, 'Salary paid', t.name || ' ₹' || p_net);
end $$;

-- ---------- free-form audit entry from the app ----------
create or replace function public.log_audit(p_action text, p_detail text)
returns void language plpgsql security definer set search_path = public as $$
declare me public.members;
begin
  me := public._require_member();
  perform public._audit(me.tenant_id, left(p_action,80), left(p_detail,300));
end $$;

-- ---------- add a shop (owner) with zero stock rows ----------
create or replace function public.add_shop(p_name text, p_address text, p_license text, p_upi text)
returns uuid language plpgsql security definer set search_path = public as $$
declare me public.members; s uuid; n int; code text;
begin
  me := public._require_member();
  if me.role <> 'owner' then raise exception 'Only the owner can add shops'; end if;
  select count(*) + 1 into n from public.shops where tenant_id = me.tenant_id;
  code := upper(left(regexp_replace(coalesce(p_name,'SHOP'), '[^A-Za-z]', '', 'g') || 'XX', 2)) || n;
  insert into public.shops (tenant_id, name, code, address, license, upi)
  values (me.tenant_id, p_name, code, coalesce(p_address,''), coalesce(p_license,''), coalesce(p_upi,'')) returning id into s;
  insert into public.stock (shop_id, product_id, tenant_id, qty)
    select s, p.id, me.tenant_id, 0 from public.products p where p.tenant_id is null or p.tenant_id = me.tenant_id;
  perform public._audit(me.tenant_id, 'Shop added', p_name);
  return s;
end $$;

-- ---------- platform admin overview ----------
create or replace function public.admin_overview(p_since timestamptz)
returns table (id uuid, slug text, name text, type text, plan text, city text, color text, logo text, status text,
               shops int, users int, sales_today numeric, bills_today int, sales_7d numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'Platform admins only'; end if;
  return query
  select t.id, t.slug, t.name, t.type, t.plan, t.city, t.color, t.logo, t.status,
    (select count(*)::int from public.shops s where s.tenant_id = t.id),
    (select count(*)::int from public.members m where m.tenant_id = t.id),
    coalesce((select sum(total) from public.sales x where x.tenant_id = t.id and x.status = 'locked' and x.ts >= p_since),0),
    (select count(*)::int from public.sales x where x.tenant_id = t.id and x.status = 'locked' and x.ts >= p_since),
    coalesce((select sum(total) from public.sales x where x.tenant_id = t.id and x.status = 'locked' and x.ts >= p_since - interval '6 days'),0)
  from public.tenants t order by t.created_at;
end $$;

-- owners can rebrand, but only platform admins change plan, status or workspace code
create or replace function public._guard_tenant() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then
    new.plan := old.plan; new.status := old.status; new.slug := old.slug; new.id := old.id;
  end if;
  return new;
end $$;
drop trigger if exists tenants_guard on public.tenants;
create trigger tenants_guard before update on public.tenants for each row execute function public._guard_tenant();

-- functions are for signed-in users only (except workspace_public)
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
grant execute on function public.workspace_public(text) to anon;

-- realtime: stream new and voided bills to dashboards
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.sales; exception when duplicate_object then null; end;
  end if;
end $$;

-- >>> 20261123000004_master_catalog.sql
-- MuneemX master catalog (shared by every client; tenant_id = null).
-- SAMPLE MRPs — MRPs differ by state; edit before going live.
insert into public.products (tenant_id, brand, name, category, pack, size_ml, mrp, cost, barcode, popularity, source) values
(null, 'Officer''s Choice', 'Blue Whisky', 'Whisky', 'Full', 750, 600, 504, '8901000079190', 0.84, 'master'),
(null, 'Officer''s Choice', 'Blue Whisky', 'Whisky', 'Half', 375, 310, 260, '8901000158383', 1.68, 'master'),
(null, 'Officer''s Choice', 'Blue Whisky', 'Whisky', 'Quarter', 180, 160, 134, '8901000237576', 4.2, 'master'),
(null, 'McDowell''s No.1', 'Reserve Whisky', 'Whisky', 'Full', 750, 760, 638, '8901000316769', 0.9, 'master'),
(null, 'McDowell''s No.1', 'Reserve Whisky', 'Whisky', 'Half', 375, 390, 328, '8901000395955', 1.8, 'master'),
(null, 'McDowell''s No.1', 'Reserve Whisky', 'Whisky', 'Quarter', 180, 200, 168, '8901000475145', 4.5, 'master'),
(null, 'Royal Stag', 'Deluxe Whisky', 'Whisky', 'Full', 750, 880, 739, '8901000554338', 0.96, 'master'),
(null, 'Royal Stag', 'Deluxe Whisky', 'Whisky', 'Half', 375, 450, 378, '8901000633521', 1.92, 'master'),
(null, 'Royal Stag', 'Deluxe Whisky', 'Whisky', 'Quarter', 180, 230, 193, '8901000712714', 4.8, 'master'),
(null, 'Imperial Blue', 'Superior Grain Whisky', 'Whisky', 'Full', 750, 840, 706, '8901000791900', 0.84, 'master'),
(null, 'Imperial Blue', 'Superior Grain Whisky', 'Whisky', 'Half', 375, 430, 361, '8901000871091', 1.68, 'master'),
(null, 'Imperial Blue', 'Superior Grain Whisky', 'Whisky', 'Quarter', 180, 220, 185, '8901000950284', 4.2, 'master'),
(null, '8PM', 'Premium Black Whisky', 'Whisky', 'Full', 750, 820, 689, '8901001029477', 0.6, 'master'),
(null, '8PM', 'Premium Black Whisky', 'Whisky', 'Half', 375, 420, 353, '8901001108660', 1.2, 'master'),
(null, '8PM', 'Premium Black Whisky', 'Whisky', 'Quarter', 180, 210, 176, '8901001187856', 3, 'master'),
(null, 'Blenders Pride', 'Rare Premium Whisky', 'Whisky', 'Full', 750, 1350, 1134, '8901001267046', 0.6, 'master'),
(null, 'Blenders Pride', 'Rare Premium Whisky', 'Whisky', 'Half', 375, 690, 580, '8901001346239', 1.2, 'master'),
(null, 'Blenders Pride', 'Rare Premium Whisky', 'Whisky', 'Quarter', 180, 350, 294, '8901001425422', 3, 'master'),
(null, 'Antiquity', 'Blue Ultra Premium Whisky', 'Whisky', 'Full', 750, 1450, 1218, '8901001504615', 0.3, 'master'),
(null, 'Antiquity', 'Blue Ultra Premium Whisky', 'Whisky', 'Half', 375, 730, 613, '8901001583801', 0.6, 'master'),
(null, 'Antiquity', 'Blue Ultra Premium Whisky', 'Whisky', 'Quarter', 180, 370, 311, '8901001662995', 1.5, 'master'),
(null, 'Signature', 'Rare Aged Whisky', 'Whisky', 'Full', 750, 1500, 1260, '8901001742185', 0.36, 'master'),
(null, 'Signature', 'Rare Aged Whisky', 'Whisky', 'Half', 375, 760, 638, '8901001821378', 0.72, 'master'),
(null, 'Signature', 'Rare Aged Whisky', 'Whisky', 'Quarter', 180, 390, 328, '8901001900561', 1.8, 'master'),
(null, 'Teacher''s', 'Highland Cream Scotch', 'Scotch', 'Full', 750, 2400, 2016, '8901001979758', 0.24, 'master'),
(null, 'Teacher''s', 'Highland Cream Scotch', 'Scotch', 'Half', 375, 1210, 1016, '8901002058940', 0.48, 'master'),
(null, 'Teacher''s', 'Highland Cream Scotch', 'Scotch', 'Quarter', 180, 610, 512, '8901002138130', 1.2, 'master'),
(null, '100 Pipers', 'Deluxe Blended Scotch', 'Scotch', 'Full', 750, 1900, 1596, '8901002217323', 0.24, 'master'),
(null, '100 Pipers', 'Deluxe Blended Scotch', 'Scotch', 'Half', 375, 960, 806, '8901002296519', 0.48, 'master'),
(null, '100 Pipers', 'Deluxe Blended Scotch', 'Scotch', 'Quarter', 180, 490, 412, '8901002375702', 1.2, 'master'),
(null, 'Black Dog', 'Triple Gold Reserve', 'Scotch', 'Full', 750, 2900, 2436, '8901002454896', 0.15, 'master'),
(null, 'Black Dog', 'Triple Gold Reserve', 'Scotch', 'Half', 375, 1460, 1226, '8901002534086', 0.3, 'master'),
(null, 'Black Dog', 'Triple Gold Reserve', 'Scotch', 'Quarter', 180, 730, 613, '8901002613279', 0.75, 'master'),
(null, 'Old Monk', 'XXX Vatted Rum', 'Rum', 'Full', 750, 620, 521, '8901002692465', 0.72, 'master'),
(null, 'Old Monk', 'XXX Vatted Rum', 'Rum', 'Half', 375, 320, 269, '8901002771658', 1.44, 'master'),
(null, 'Old Monk', 'XXX Vatted Rum', 'Rum', 'Quarter', 180, 170, 143, '8901002850841', 3.6, 'master'),
(null, 'McDowell''s', 'Celebration Rum', 'Rum', 'Full', 750, 600, 504, '8901002930031', 0.48, 'master'),
(null, 'McDowell''s', 'Celebration Rum', 'Rum', 'Half', 375, 310, 260, '8901003009224', 0.96, 'master'),
(null, 'McDowell''s', 'Celebration Rum', 'Rum', 'Quarter', 180, 160, 134, '8901003088410', 2.4, 'master'),
(null, 'Bacardi', 'Carta Blanca White Rum', 'Rum', 'Full', 750, 1250, 1050, '8901003167603', 0.3, 'master'),
(null, 'Bacardi', 'Carta Blanca White Rum', 'Rum', 'Half', 375, 630, 529, '8901003246797', 0.6, 'master'),
(null, 'Bacardi', 'Carta Blanca White Rum', 'Rum', 'Quarter', 180, 320, 269, '8901003325980', 1.5, 'master'),
(null, 'Magic Moments', 'Grain Vodka', 'Vodka', 'Full', 750, 900, 756, '8901003405170', 0.48, 'master'),
(null, 'Magic Moments', 'Grain Vodka', 'Vodka', 'Half', 375, 460, 386, '8901003484366', 0.96, 'master'),
(null, 'Magic Moments', 'Grain Vodka', 'Vodka', 'Quarter', 180, 230, 193, '8901003563559', 2.4, 'master'),
(null, 'Smirnoff', 'Triple Distilled Vodka', 'Vodka', 'Full', 750, 1150, 966, '8901003642742', 0.3, 'master'),
(null, 'Smirnoff', 'Triple Distilled Vodka', 'Vodka', 'Half', 375, 590, 496, '8901003721935', 0.6, 'master'),
(null, 'Smirnoff', 'Triple Distilled Vodka', 'Vodka', 'Quarter', 180, 300, 252, '8901003801125', 1.5, 'master'),
(null, 'Mansion House', 'French Brandy', 'Brandy', 'Full', 750, 700, 588, '8901003880311', 0.42, 'master'),
(null, 'Mansion House', 'French Brandy', 'Brandy', 'Half', 375, 360, 302, '8901003959505', 0.84, 'master'),
(null, 'Mansion House', 'French Brandy', 'Brandy', 'Quarter', 180, 190, 160, '8901004038698', 2.1, 'master'),
(null, 'Honey Bee', 'Brandy', 'Brandy', 'Full', 750, 640, 538, '8901004117881', 0.36, 'master'),
(null, 'Honey Bee', 'Brandy', 'Brandy', 'Half', 375, 330, 277, '8901004197074', 0.72, 'master'),
(null, 'Honey Bee', 'Brandy', 'Brandy', 'Quarter', 180, 170, 143, '8901004276267', 1.8, 'master'),
(null, 'Blue Riband', 'London Dry Gin', 'Gin', 'Full', 750, 900, 756, '8901004355450', 0.15, 'master'),
(null, 'Blue Riband', 'London Dry Gin', 'Gin', 'Half', 375, 460, 386, '8901004434643', 0.3, 'master'),
(null, 'Blue Riband', 'London Dry Gin', 'Gin', 'Quarter', 180, 230, 193, '8901004513836', 0.75, 'master'),
(null, 'Kingfisher', 'Premium Lager', 'Beer', 'Pint', 650, 180, 155, '8901004593029', 4.8, 'master'),
(null, 'Kingfisher', 'Premium Lager', 'Beer', 'Can', 500, 150, 129, '8901004672212', 2.4, 'master'),
(null, 'Kingfisher', 'Ultra Lager', 'Beer', 'Pint', 650, 230, 198, '8901004751405', 1.6, 'master'),
(null, 'Tuborg', 'Strong', 'Beer', 'Pint', 650, 190, 163, '8901004830599', 2.56, 'master'),
(null, 'Budweiser', 'Premium Lager', 'Beer', 'Pint', 650, 240, 206, '8901004909783', 1.92, 'master'),
(null, 'Budweiser', 'Magnum Strong', 'Beer', 'Can', 500, 190, 163, '8901004988979', 1.28, 'master'),
(null, 'Bira 91', 'White Wheat', 'Beer', 'Pint', 650, 220, 189, '8901005068168', 1.12, 'master'),
(null, 'Haywards 5000', 'Super Strong', 'Beer', 'Pint', 650, 170, 146, '8901005147351', 2.24, 'master'),
(null, 'Carlsberg', 'Elephant Strong', 'Beer', 'Pint', 650, 230, 198, '8901005226544', 1.28, 'master'),
(null, 'Sula', 'Shiraz Cabernet', 'Wine', 'Full', 750, 950, 817, '8901005305737', 0.24, 'master'),
(null, 'Bacardi Breezer', 'Cranberry', 'RTD', 'Bottle', 275, 120, 103, '8901005384923', 0.8, 'master')
on conflict do nothing;

-- >>> 20261123000005_pin_hardening.sql
-- =====================================================================
-- MuneemX — PIN hardening
-- * Internal helpers can no longer be called from the app.
-- * Approval PINs are checked in ONE place (verify_approval), which
--   locks an approver after 5 wrong PINs in 15 minutes and, on success,
--   issues a one-time token valid for 5 minutes. Bills, voids and salary
--   accept that token instead of the PIN.
-- =====================================================================

create table if not exists public.pin_failures (
  id         bigserial primary key,
  member_id  uuid not null references public.members(id) on delete cascade,
  ts         timestamptz not null default now()
);
create index if not exists pin_failures_member_ts on public.pin_failures (member_id, ts);

create table if not exists public.approval_tokens (
  token         uuid primary key default gen_random_uuid(),
  approver      uuid not null references public.members(id) on delete cascade,
  requested_by  uuid not null references public.members(id) on delete cascade,
  expires_at    timestamptz not null default now() + interval '5 minutes',
  used          boolean not null default false
);
alter table public.pin_failures    enable row level security;
alter table public.approval_tokens enable row level security;
-- (no policies: only the functions below touch these tables)

-- returns a one-time approval token, or null if the PIN is wrong
drop function if exists public.verify_approval(uuid, uuid, text);
create function public.verify_approval(p_shop uuid, p_approver uuid, p_pin text)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare me public.members; a public.members; fails int; tok uuid;
begin
  me := public._require_member();
  select * into a from public.members where id = p_approver and tenant_id = me.tenant_id and active;
  if a.id is null or not (a.role = 'owner' or (a.role = 'manager' and (p_shop is null or a.shop_id = p_shop))) then
    return null;
  end if;
  select count(*) into fails from public.pin_failures where member_id = a.id and ts > now() - interval '15 minutes';
  if fails >= 5 then raise exception 'Too many wrong PINs for %. Try again in 15 minutes.', a.name; end if;
  if not exists (select 1 from public.member_secrets where member_id = a.id and pin_hash = extensions.crypt(coalesce(p_pin,''), pin_hash)) then
    insert into public.pin_failures (member_id) values (a.id);
    insert into public.audit_log (tenant_id, member_id, user_id, action, detail)
      values (me.tenant_id, me.id, auth.uid(), 'Wrong approval PIN', 'for ' || a.name);
    return null;
  end if;
  delete from public.approval_tokens where expires_at < now() - interval '1 day';
  insert into public.approval_tokens (approver, requested_by) values (a.id, me.id) returning token into tok;
  return tok::text;
end $$;

-- consume a token (called inside lock_sale / void_sale / pay_salary)
create or replace function public._approve(p_tenant uuid, p_shop uuid, p_approver uuid, p_pin text)
returns public.members language plpgsql security definer set search_path = public as $$
declare a public.members; t uuid;
begin
  select * into a from public.members where id = p_approver and tenant_id = p_tenant and active;
  if a.id is null or not (a.role = 'owner' or (a.role = 'manager' and (p_shop is null or a.shop_id = p_shop))) then
    raise exception 'Approver is not allowed for this shop' using errcode = '42501';
  end if;
  -- p_pin now carries the one-time token issued by verify_approval
  begin t := p_pin::uuid; exception when others then t := null; end;
  update public.approval_tokens set used = true
   where token = t and approver = a.id and requested_by = public.my_member_id() and not used and expires_at > now()
   returning token into t;
  if t is null then raise exception 'Approval expired — ask the manager to enter the PIN again' using errcode = '28P01'; end if;
  return a;
end $$;

-- internal helpers: not callable from the app
revoke execute on function public._approve(uuid, uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public._check_pin(uuid, text) from public, anon, authenticated;
revoke execute on function public._audit(uuid, text, text) from public, anon, authenticated;
revoke execute on function public._require_member() from public, anon, authenticated;
revoke execute on function public._guard_tenant() from public, anon, authenticated;
grant execute on function public.verify_approval(uuid, uuid, text) to authenticated;
revoke execute on function public.verify_approval(uuid, uuid, text) from public, anon;

-- >>> 20261124000006_barcode_links.sql
-- =====================================================================
-- MuneemX — linked barcodes
-- Real bottles carry the manufacturer's barcode. A workspace can link any
-- scanned barcode to a catalog product once; after that it bills normally.
-- Owners and managers link directly; a salesman needs a manager approval token.
-- =====================================================================
create table if not exists public.product_barcodes (
  id          bigserial primary key,
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  product_id  uuid not null references public.products(id) on delete cascade,
  barcode     text not null check (length(barcode) between 3 and 64),
  member_id   uuid references public.members(id),
  created_at  timestamptz not null default now(),
  unique (tenant_id, barcode)
);
alter table public.product_barcodes enable row level security;
create policy barcodes_read on public.product_barcodes for select
  using (tenant_id = public.my_tenant() or public.is_platform_admin());

create or replace function public.link_barcode(p_product uuid, p_barcode text, p_approver uuid default null, p_pin text default null)
returns void language plpgsql security definer set search_path = public as $$
declare me public.members; code text := btrim(p_barcode); p public.products;
begin
  me := public._require_member();
  if me.role = 'salesman' then perform public._approve(me.tenant_id, me.shop_id, p_approver, p_pin); end if;
  select * into p from public.products where id = p_product and (tenant_id is null or tenant_id = me.tenant_id);
  if p.id is null then raise exception 'Product not found'; end if;
  if exists (select 1 from public.products where barcode = code and (tenant_id is null or tenant_id = me.tenant_id) and id <> p_product) then
    raise exception 'This barcode already belongs to another product';
  end if;
  insert into public.product_barcodes (tenant_id, product_id, barcode, member_id) values (me.tenant_id, p_product, code, me.id)
  on conflict (tenant_id, barcode) do update set product_id = excluded.product_id, member_id = excluded.member_id, created_at = now();
  perform public._audit(me.tenant_id, 'Barcode linked', code || ' → ' || p.brand || ' ' || p.name || ' ' || p.pack);
end $$;

create or replace function public.unlink_barcode(p_barcode text)
returns void language plpgsql security definer set search_path = public as $$
declare me public.members;
begin
  me := public._require_member();
  if me.role not in ('owner','manager') then raise exception 'Only an owner or manager can remove a barcode link'; end if;
  delete from public.product_barcodes where tenant_id = me.tenant_id and barcode = btrim(p_barcode);
  perform public._audit(me.tenant_id, 'Barcode unlinked', p_barcode);
end $$;

revoke execute on function public.link_barcode(uuid, text, uuid, text) from public, anon;
revoke execute on function public.unlink_barcode(text) from public, anon;
grant execute on function public.link_barcode(uuid, text, uuid, text) to authenticated;
grant execute on function public.unlink_barcode(text) to authenticated;

-- >>> 20261125000007_discount_credit.sql
-- =====================================================================
-- MuneemX — discounts, customers and udhar (credit) bills
-- * Bills can carry a discount (₹ off the MRP total; the app lets staff enter % or ₹).
-- * Optional customer name + mobile on any bill; required for an Udhar (Credit) bill.
-- * Udhar repayments are recorded per customer; dues = credit bills − repayments.
-- =====================================================================

create table if not exists public.customers (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  name        text not null default '',
  phone       text not null default '',
  created_at  timestamptz not null default now()
);
create unique index if not exists customers_tenant_phone on public.customers (tenant_id, phone) where phone <> '';
alter table public.customers enable row level security;
create policy customers_read on public.customers for select
  using (tenant_id = public.my_tenant() or public.is_platform_admin());

alter table public.sales add column if not exists gross       numeric(12,2);
alter table public.sales add column if not exists discount    numeric(12,2) not null default 0;
alter table public.sales add column if not exists credit      numeric(12,2) not null default 0;
alter table public.sales add column if not exists customer_id uuid references public.customers(id);
update public.sales set gross = total where gross is null;
alter table public.sales drop constraint if exists sales_mode_check;
alter table public.sales add constraint sales_mode_check check (mode in ('Cash','UPI','Split','Credit'));
create index if not exists sales_customer on public.sales (customer_id) where customer_id is not null;

create table if not exists public.credit_payments (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  shop_id     uuid not null references public.shops(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  amount      numeric(12,2) not null check (amount > 0),
  mode        text not null check (mode in ('Cash','UPI')),
  note        text default '',
  member_id   uuid references public.members(id),
  ts          timestamptz not null default now()
);
create index if not exists credit_payments_tenant_ts on public.credit_payments (tenant_id, ts);
alter table public.credit_payments enable row level security;
create policy credit_payments_read on public.credit_payments for select
  using (public.is_platform_admin() or (tenant_id = public.my_tenant() and (public.my_role() = 'owner' or shop_id = public.my_shop())));

-- find or create a customer (internal)
create or replace function public._customer(p_tenant uuid, p_name text, p_phone text)
returns uuid language plpgsql security definer set search_path = public as $$
declare ph text := regexp_replace(coalesce(p_phone,''), '\D', '', 'g'); nm text := btrim(coalesce(p_name,'')); cid uuid;
begin
  if length(ph) = 12 and left(ph,2) = '91' then ph := right(ph,10); end if;
  if ph = '' and nm = '' then return null; end if;
  if ph <> '' then
    select id into cid from public.customers where tenant_id = p_tenant and phone = ph;
    if cid is not null then
      if nm <> '' then update public.customers set name = nm where id = cid; end if;
      return cid;
    end if;
  end if;
  insert into public.customers (tenant_id, name, phone) values (p_tenant, nm, ph) returning id into cid;
  return cid;
end $$;

-- lock_sale v2: discount + customer + Credit (udhar)
drop function if exists public.lock_sale(uuid, jsonb, text, numeric, text, uuid, text);
create or replace function public.lock_sale(
  p_shop uuid, p_lines jsonb, p_mode text, p_cash numeric default 0,
  p_upi_ref text default '', p_approver uuid default null, p_pin text default null,
  p_discount numeric default 0, p_cust_name text default '', p_cust_phone text default '')
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  me public.members; sh public.shops; pol jsonb; ln jsonb; p public.products;
  q int; meth text; have int; gross numeric := 0; cst numeric := 0; has_ovr boolean := false;
  disc numeric := round(coalesce(p_discount,0), 2); net numeric; v_cash numeric := 0; v_upi numeric := 0; v_credit numeric := 0;
  v_no text; v_ts timestamptz := now(); v_hash text; v_id uuid; items text := ''; cid uuid; ph text;
begin
  me := public._require_member();
  select * into sh from public.shops where id = p_shop and tenant_id = me.tenant_id for update;
  if sh.id is null then raise exception 'Shop not found'; end if;
  if me.role <> 'owner' and me.shop_id is distinct from p_shop then raise exception 'You can only bill at your own shop'; end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then raise exception 'Bill is empty'; end if;
  if p_mode not in ('Cash','UPI','Split','Credit') then raise exception 'Unknown payment mode'; end if;
  select policies into pol from public.tenants where id = me.tenant_id;

  for ln in select * from jsonb_array_elements(p_lines) loop
    q := (ln->>'qty')::int; meth := coalesce(ln->>'method','scan');
    if q is null or q <= 0 then raise exception 'Bad quantity'; end if;
    select * into p from public.products where id = (ln->>'product_id')::uuid
      and (tenant_id is null or tenant_id = me.tenant_id) and active;
    if p.id is null then raise exception 'Product not in database — sale locked'; end if;
    if meth = 'ovr' then has_ovr := true;
    elsif meth = 'man' and coalesce((pol->>'requireScan')::boolean, true) then raise exception 'Scan required for %', p.brand;
    elsif meth not in ('scan','ai','man') then raise exception 'Bad method'; end if;
    if coalesce((pol->>'stockLock')::boolean, true) then
      select coalesce(qty,0) into have from public.stock where shop_id = p_shop and product_id = p.id;
      if coalesce(have,0) < q then raise exception 'Stock lock: only % of % % in stock', coalesce(have,0), p.brand, p.pack; end if;
    end if;
    gross := gross + p.mrp * q; cst := cst + p.cost * q;
    items := items || p.id::text || 'x' || q || '@' || p.mrp || ',';
  end loop;

  if has_ovr then
    if not coalesce((pol->>'override')::boolean, true) then raise exception 'Manual override is disabled'; end if;
    perform public._approve(me.tenant_id, p_shop, p_approver, p_pin);
  end if;

  if disc < 0 or disc >= gross then raise exception 'Discount must be less than the bill total'; end if;
  net := gross - disc;

  ph := regexp_replace(coalesce(p_cust_phone,''), '\D', '', 'g');
  if p_mode = 'Credit' then
    if btrim(coalesce(p_cust_name,'')) = '' or length(ph) < 10 then raise exception 'Udhar needs the customer name and a 10-digit mobile number'; end if;
    v_credit := net;
  elsif p_mode = 'Cash' then v_cash := net;
  elsif p_mode = 'UPI' then v_upi := net;
  else
    if coalesce(p_cash,0) <= 0 or p_cash >= net then raise exception 'Split: cash part must be between 0 and the total'; end if;
    v_cash := p_cash; v_upi := net - p_cash;
  end if;
  cid := public._customer(me.tenant_id, p_cust_name, p_cust_phone);

  v_no := sh.code || '-' || lpad((sh.seq + 1)::text, 5, '0');
  v_hash := left(encode(extensions.digest(sh.last_hash || '|' || v_no || '|' || (extract(epoch from v_ts)*1000)::bigint
            || '|' || net || '|' || p_mode || '|' || items, 'sha256'), 'hex'), 16);

  insert into public.sales (bill_no, tenant_id, shop_id, member_id, ts, gross, discount, total, cost, mode, cash, upi, credit, customer_id, upi_ref, prev_hash, hash)
  values (v_no, me.tenant_id, p_shop, me.id, v_ts, gross, disc, net, cst, p_mode, v_cash, v_upi, v_credit, cid, coalesce(p_upi_ref,''), sh.last_hash, v_hash)
  returning id into v_id;

  for ln in select * from jsonb_array_elements(p_lines) loop
    select * into p from public.products where id = (ln->>'product_id')::uuid;
    insert into public.sale_items (sale_id, product_id, qty, price, cost, method)
    values (v_id, p.id, (ln->>'qty')::int, p.mrp, p.cost, coalesce(ln->>'method','scan'));
    insert into public.stock (shop_id, product_id, tenant_id, qty) values (p_shop, p.id, me.tenant_id, -(ln->>'qty')::int)
    on conflict (shop_id, product_id) do update set qty = public.stock.qty - (ln->>'qty')::int;
  end loop;

  update public.shops set seq = seq + 1, last_hash = v_hash where id = p_shop;
  if has_ovr then perform public._audit(me.tenant_id, 'Bill with manual override', v_no); end if;
  if disc > 0 then perform public._audit(me.tenant_id, 'Discount given', v_no || ' · ₹' || disc || ' off ₹' || gross); end if;
  if v_credit > 0 then perform public._audit(me.tenant_id, 'Udhar bill', v_no || ' · ₹' || v_credit || ' · ' || btrim(p_cust_name)); end if;

  return jsonb_build_object('id', v_id, 'bill_no', v_no, 'ts', v_ts, 'gross', gross, 'discount', disc, 'total', net, 'cost', cst, 'mode', p_mode,
    'cash', v_cash, 'upi', v_upi, 'credit', v_credit, 'customer_id', cid, 'prev_hash', sh.last_hash, 'hash', v_hash);
end $$;

-- dues per customer (owner / manager)
create or replace function public.credit_summary()
returns table (customer_id uuid, name text, phone text, credit_total numeric, paid_total numeric, due numeric, bills int, last_bill timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare me public.members;
begin
  me := public._require_member();
  if me.role not in ('owner','manager') then raise exception 'Only an owner or manager can see udhar'; end if;
  return query
  select c.id, c.name, c.phone,
    coalesce(s.cr,0), coalesce(pm.pd,0), coalesce(s.cr,0) - coalesce(pm.pd,0), coalesce(s.n,0)::int, s.last
  from public.customers c
  left join (select x.customer_id, sum(x.credit) cr, count(*) n, max(x.ts) last from public.sales x
             where x.tenant_id = me.tenant_id and x.status = 'locked' and x.credit > 0 group by x.customer_id) s on s.customer_id = c.id
  left join (select y.customer_id, sum(y.amount) pd from public.credit_payments y where y.tenant_id = me.tenant_id group by y.customer_id) pm on pm.customer_id = c.id
  where c.tenant_id = me.tenant_id and (coalesce(s.cr,0) > 0 or coalesce(pm.pd,0) > 0)
  order by coalesce(s.cr,0) - coalesce(pm.pd,0) desc;
end $$;

-- record an udhar repayment
create or replace function public.receive_credit(p_customer uuid, p_amount numeric, p_mode text, p_shop uuid, p_note text default '')
returns void language plpgsql security definer set search_path = public as $$
declare me public.members; c public.customers; due numeric;
begin
  me := public._require_member();
  if me.role not in ('owner','manager') then raise exception 'Only an owner or manager can receive udhar'; end if;
  if not public.can_manage_shop(p_shop) then raise exception 'Not allowed for this shop'; end if;
  select * into c from public.customers where id = p_customer and tenant_id = me.tenant_id;
  if c.id is null then raise exception 'Customer not found'; end if;
  if p_mode not in ('Cash','UPI') then raise exception 'Mode must be Cash or UPI'; end if;
  select coalesce((select sum(credit) from public.sales where customer_id = c.id and status = 'locked'),0)
       - coalesce((select sum(amount) from public.credit_payments where customer_id = c.id),0) into due;
  if p_amount is null or p_amount <= 0 or p_amount > due then raise exception 'Amount must be between ₹1 and the due amount (₹%)', due; end if;
  insert into public.credit_payments (tenant_id, shop_id, customer_id, amount, mode, note, member_id)
  values (me.tenant_id, p_shop, c.id, p_amount, p_mode, coalesce(p_note,''), me.id);
  perform public._audit(me.tenant_id, 'Udhar received', c.name || ' · ₹' || p_amount || ' · ' || p_mode);
end $$;

-- no more age checkbox: switch it off for every workspace
update public.tenants set policies = policies || '{"ageCheck": false}'::jsonb;

revoke execute on function public._customer(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.lock_sale(uuid, jsonb, text, numeric, text, uuid, text, numeric, text, text) from public, anon;
revoke execute on function public.credit_summary() from public, anon;
revoke execute on function public.receive_credit(uuid, numeric, text, uuid, text) from public, anon;
grant execute on function public.lock_sale(uuid, jsonb, text, numeric, text, uuid, text, numeric, text, text) to authenticated;
grant execute on function public.credit_summary() to authenticated;
grant execute on function public.receive_credit(uuid, numeric, text, uuid, text) to authenticated;

-- >>> 20261126000008_catalog_edit.sql
-- =====================================================================
-- MuneemX — edit catalog + product photos
-- * Own products (added by a workspace): fully editable by owner / manager.
-- * Master products: a workspace can set its own MRP, cost and photo
--   (product_overrides) without changing the shared master list.
-- * Bills use the workspace's MRP / cost.
-- =====================================================================
alter table public.products add column if not exists image_url text;

create table if not exists public.product_overrides (
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  product_id  uuid not null references public.products(id) on delete cascade,
  mrp         numeric(10,2) check (mrp >= 0),
  cost        numeric(10,2) check (cost >= 0),
  image_url   text,
  updated_at  timestamptz not null default now(),
  primary key (tenant_id, product_id)
);
alter table public.product_overrides enable row level security;
create policy overrides_read on public.product_overrides for select
  using (tenant_id = public.my_tenant() or public.is_platform_admin());

create or replace function public.set_product_override(p_product uuid, p_mrp numeric, p_cost numeric, p_image text)
returns void language plpgsql security definer set search_path = public as $$
declare me public.members; p public.products;
begin
  me := public._require_member();
  if me.role not in ('owner','manager') then raise exception 'Only an owner or manager can edit the catalog'; end if;
  select * into p from public.products where id = p_product and tenant_id is null;
  if p.id is null then raise exception 'Not a master product'; end if;
  if p_mrp is not null and p_mrp < 0 or p_cost is not null and p_cost < 0 then raise exception 'Price cannot be negative'; end if;
  insert into public.product_overrides (tenant_id, product_id, mrp, cost, image_url)
  values (me.tenant_id, p.id, p_mrp, p_cost, nullif(p_image,''))
  on conflict (tenant_id, product_id) do update set mrp = excluded.mrp, cost = excluded.cost, image_url = excluded.image_url, updated_at = now();
  perform public._audit(me.tenant_id, 'Product edited', p.brand || ' ' || p.name || ' ' || p.pack || ' · MRP ₹' || coalesce(p_mrp, p.mrp));
end $$;

create or replace function public.lock_sale(
  p_shop uuid, p_lines jsonb, p_mode text, p_cash numeric default 0,
  p_upi_ref text default '', p_approver uuid default null, p_pin text default null,
  p_discount numeric default 0, p_cust_name text default '', p_cust_phone text default '')
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  me public.members; sh public.shops; pol jsonb; ln jsonb; p public.products;
  q int; meth text; have int; gross numeric := 0; cst numeric := 0; has_ovr boolean := false;
  disc numeric := round(coalesce(p_discount,0), 2); net numeric; v_cash numeric := 0; v_upi numeric := 0; v_credit numeric := 0;
  om numeric; oc numeric; v_no text; v_ts timestamptz := now(); v_hash text; v_id uuid; items text := ''; cid uuid; ph text;
begin
  me := public._require_member();
  select * into sh from public.shops where id = p_shop and tenant_id = me.tenant_id for update;
  if sh.id is null then raise exception 'Shop not found'; end if;
  if me.role <> 'owner' and me.shop_id is distinct from p_shop then raise exception 'You can only bill at your own shop'; end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then raise exception 'Bill is empty'; end if;
  if p_mode not in ('Cash','UPI','Split','Credit') then raise exception 'Unknown payment mode'; end if;
  select policies into pol from public.tenants where id = me.tenant_id;

  for ln in select * from jsonb_array_elements(p_lines) loop
    q := (ln->>'qty')::int; meth := coalesce(ln->>'method','scan');
    if q is null or q <= 0 then raise exception 'Bad quantity'; end if;
    select * into p from public.products where id = (ln->>'product_id')::uuid
      and (tenant_id is null or tenant_id = me.tenant_id) and active;
    if p.id is null then raise exception 'Product not in database — sale locked'; end if;
    select o.mrp, o.cost into om, oc from public.product_overrides o where o.tenant_id = me.tenant_id and o.product_id = p.id;
    if om is not null then p.mrp := om; end if; if oc is not null then p.cost := oc; end if;
    if meth = 'ovr' then has_ovr := true;
    elsif meth = 'man' and coalesce((pol->>'requireScan')::boolean, true) then raise exception 'Scan required for %', p.brand;
    elsif meth not in ('scan','ai','man') then raise exception 'Bad method'; end if;
    if coalesce((pol->>'stockLock')::boolean, true) then
      select coalesce(qty,0) into have from public.stock where shop_id = p_shop and product_id = p.id;
      if coalesce(have,0) < q then raise exception 'Stock lock: only % of % % in stock', coalesce(have,0), p.brand, p.pack; end if;
    end if;
    gross := gross + p.mrp * q; cst := cst + p.cost * q;
    items := items || p.id::text || 'x' || q || '@' || p.mrp || ',';
  end loop;

  if has_ovr then
    if not coalesce((pol->>'override')::boolean, true) then raise exception 'Manual override is disabled'; end if;
    perform public._approve(me.tenant_id, p_shop, p_approver, p_pin);
  end if;

  if disc < 0 or disc >= gross then raise exception 'Discount must be less than the bill total'; end if;
  net := gross - disc;

  ph := regexp_replace(coalesce(p_cust_phone,''), '\D', '', 'g');
  if p_mode = 'Credit' then
    if btrim(coalesce(p_cust_name,'')) = '' or length(ph) < 10 then raise exception 'Udhar needs the customer name and a 10-digit mobile number'; end if;
    v_credit := net;
  elsif p_mode = 'Cash' then v_cash := net;
  elsif p_mode = 'UPI' then v_upi := net;
  else
    if coalesce(p_cash,0) <= 0 or p_cash >= net then raise exception 'Split: cash part must be between 0 and the total'; end if;
    v_cash := p_cash; v_upi := net - p_cash;
  end if;
  cid := public._customer(me.tenant_id, p_cust_name, p_cust_phone);

  v_no := sh.code || '-' || lpad((sh.seq + 1)::text, 5, '0');
  v_hash := left(encode(extensions.digest(sh.last_hash || '|' || v_no || '|' || (extract(epoch from v_ts)*1000)::bigint
            || '|' || net || '|' || p_mode || '|' || items, 'sha256'), 'hex'), 16);

  insert into public.sales (bill_no, tenant_id, shop_id, member_id, ts, gross, discount, total, cost, mode, cash, upi, credit, customer_id, upi_ref, prev_hash, hash)
  values (v_no, me.tenant_id, p_shop, me.id, v_ts, gross, disc, net, cst, p_mode, v_cash, v_upi, v_credit, cid, coalesce(p_upi_ref,''), sh.last_hash, v_hash)
  returning id into v_id;

  for ln in select * from jsonb_array_elements(p_lines) loop
    select * into p from public.products where id = (ln->>'product_id')::uuid;
    select o.mrp, o.cost into om, oc from public.product_overrides o where o.tenant_id = me.tenant_id and o.product_id = p.id;
    if om is not null then p.mrp := om; end if; if oc is not null then p.cost := oc; end if;
    insert into public.sale_items (sale_id, product_id, qty, price, cost, method)
    values (v_id, p.id, (ln->>'qty')::int, p.mrp, p.cost, coalesce(ln->>'method','scan'));
    insert into public.stock (shop_id, product_id, tenant_id, qty) values (p_shop, p.id, me.tenant_id, -(ln->>'qty')::int)
    on conflict (shop_id, product_id) do update set qty = public.stock.qty - (ln->>'qty')::int;
  end loop;

  update public.shops set seq = seq + 1, last_hash = v_hash where id = p_shop;
  if has_ovr then perform public._audit(me.tenant_id, 'Bill with manual override', v_no); end if;
  if disc > 0 then perform public._audit(me.tenant_id, 'Discount given', v_no || ' · ₹' || disc || ' off ₹' || gross); end if;
  if v_credit > 0 then perform public._audit(me.tenant_id, 'Udhar bill', v_no || ' · ₹' || v_credit || ' · ' || btrim(p_cust_name)); end if;

  return jsonb_build_object('id', v_id, 'bill_no', v_no, 'ts', v_ts, 'gross', gross, 'discount', disc, 'total', net, 'cost', cst, 'mode', p_mode,
    'cash', v_cash, 'upi', v_upi, 'credit', v_credit, 'customer_id', cid, 'prev_hash', sh.last_hash, 'hash', v_hash);
end $$;


revoke execute on function public.set_product_override(uuid, numeric, numeric, text) from public, anon;
grant execute on function public.set_product_override(uuid, numeric, numeric, text) to authenticated;

-- >>> 20261126000009_product_images.sql
-- =====================================================================
-- MuneemX — product photo storage (public bucket, one folder per workspace)
-- Owners / managers upload into <tenant_id>/...; everyone can view.
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 1048576, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy product_images_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images' and (storage.foldername(name))[1] = public.my_tenant()::text and public.my_role() in ('owner','manager'));
create policy product_images_update on storage.objects for update to authenticated
  using (bucket_id = 'product-images' and (storage.foldername(name))[1] = public.my_tenant()::text and public.my_role() in ('owner','manager'));
create policy product_images_delete on storage.objects for delete to authenticated
  using (bucket_id = 'product-images' and (storage.foldername(name))[1] = public.my_tenant()::text and public.my_role() in ('owner','manager'));

-- >>> 20261127000010_cartons_transfers.sql
-- =====================================================================
-- MuneemX — cartons, main store, branch transfers
-- * A linked barcode can stand for a carton of N bottles (units).
-- * One shop can be marked as the main store / godown.
-- * Transfers: owner, or the manager of the sending shop. Each side of a
--   transfer records the other shop's name so registers read clearly.
-- =====================================================================
alter table public.product_barcodes add column if not exists units integer not null default 1 check (units between 1 and 500);
alter table public.shops add column if not exists is_main boolean not null default false;

drop function if exists public.link_barcode(uuid, text, uuid, text);
create or replace function public.link_barcode(p_product uuid, p_barcode text, p_approver uuid default null, p_pin text default null, p_units integer default 1)
returns void language plpgsql security definer set search_path = public as $$
declare me public.members; code text := btrim(p_barcode); p public.products; u int := greatest(1, least(coalesce(p_units,1), 500));
begin
  me := public._require_member();
  if me.role = 'salesman' then perform public._approve(me.tenant_id, me.shop_id, p_approver, p_pin); end if;
  select * into p from public.products where id = p_product and (tenant_id is null or tenant_id = me.tenant_id);
  if p.id is null then raise exception 'Product not found'; end if;
  if exists (select 1 from public.products where barcode = code and (tenant_id is null or tenant_id = me.tenant_id) and id <> p_product) then
    raise exception 'This barcode already belongs to another product';
  end if;
  insert into public.product_barcodes (tenant_id, product_id, barcode, member_id, units) values (me.tenant_id, p_product, code, me.id, u)
  on conflict (tenant_id, barcode) do update set product_id = excluded.product_id, member_id = excluded.member_id, units = excluded.units, created_at = now();
  perform public._audit(me.tenant_id, 'Barcode linked', code || ' → ' || p.brand || ' ' || p.name || ' ' || p.pack || case when u > 1 then ' (carton of ' || u || ')' else '' end);
end $$;

create or replace function public.set_main_shop(p_shop uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me public.members;
begin
  me := public._require_member();
  if me.role <> 'owner' then raise exception 'Only the owner can choose the main store'; end if;
  if p_shop is not null and not exists (select 1 from public.shops where id = p_shop and tenant_id = me.tenant_id) then raise exception 'Shop not found'; end if;
  update public.shops set is_main = (id = p_shop) where tenant_id = me.tenant_id;
  perform public._audit(me.tenant_id, 'Main store set', coalesce((select name from public.shops where id = p_shop), 'none'));
end $$;

create or replace function public.transfer_stock(p_from uuid, p_to uuid, p_lines jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare me public.members; ln jsonb; q int; pid uuid; have int; n int := 0; fname text; tname text;
  ref text := 'TRF-' || to_char(now() at time zone 'Asia/Kolkata','YYMMDD-HH24MISS');
begin
  me := public._require_member();
  if not (me.role = 'owner' or (me.role = 'manager' and me.shop_id = p_from)) then
    raise exception 'Only the owner, or the manager of the sending shop, can transfer stock';
  end if;
  if p_from = p_to then raise exception 'Pick two different shops'; end if;
  select name into fname from public.shops where id = p_from and tenant_id = me.tenant_id;
  select name into tname from public.shops where id = p_to and tenant_id = me.tenant_id;
  if fname is null or tname is null then raise exception 'Shop not found'; end if;
  for ln in select * from jsonb_array_elements(p_lines) loop
    q := (ln->>'qty')::int; pid := (ln->>'product_id')::uuid;
    if q is null or q <= 0 then continue; end if;
    select qty into have from public.stock where shop_id = p_from and product_id = pid for update;
    if coalesce(have,0) < q then
      raise exception 'Not enough stock at %: % has only %', fname, (select brand || ' ' || pack from public.products where id = pid), coalesce(have,0);
    end if;
    update public.stock set qty = qty - q where shop_id = p_from and product_id = pid;
    insert into public.stock (shop_id, product_id, tenant_id, qty) values (p_to, pid, me.tenant_id, q)
      on conflict (shop_id, product_id) do update set qty = public.stock.qty + q;
    insert into public.stock_moves (tenant_id, shop_id, product_id, qty, type, ref, party, member_id) values
      (me.tenant_id, p_from, pid, -q, 'transfer', ref, 'To ' || tname, me.id),
      (me.tenant_id, p_to, pid, q, 'transfer', ref, 'From ' || fname, me.id);
    n := n + q;
  end loop;
  if n = 0 then raise exception 'Nothing to transfer'; end if;
  perform public._audit(me.tenant_id, 'Stock transfer', ref || ' · ' || fname || ' → ' || tname || ' · ' || n || ' bottles');
  return ref;
end $$;

revoke execute on function public.link_barcode(uuid, text, uuid, text, integer) from public, anon;
revoke execute on function public.set_main_shop(uuid) from public, anon;
grant execute on function public.link_barcode(uuid, text, uuid, text, integer) to authenticated;
grant execute on function public.set_main_shop(uuid) to authenticated;

-- >>> 20261201000011_product_images_select.sql
-- =====================================================================
-- MuneemX — fix: photo uploads failed with "new row violates row-level
-- security policy". Storage returns the saved row after upload, which
-- needs a SELECT policy. Members can see their own workspace's folder.
-- =====================================================================
create policy product_images_select on storage.objects for select to authenticated
  using (bucket_id = 'product-images' and (storage.foldername(name))[1] = public.my_tenant()::text);

-- >>> 20261201000012_subscriptions.sql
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

-- >>> 20261201000013_0_fix_sub_write_guard.sql
-- Fix: the plan write-guard read NEW.type on tables without that column (expenses, udhar payments).
-- The corrected function is in 20261201000012_subscriptions.sql; this file re-applies it on databases that ran the first version.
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


-- >>> 20261201000013_subscriptions_hardening.sql
-- Trigger and helper functions for plans are internal: nobody calls them over the API.
alter function public._cycle_months(text) set search_path = public;
alter function public._feature_name(text) set search_path = public;
revoke execute on function public._sub_write_guard() from public, anon, authenticated;
revoke execute on function public._sub_limit_guard() from public, anon, authenticated;
revoke execute on function public._sub_on_new_tenant() from public, anon, authenticated;
revoke execute on function public.sub_state(uuid) from public, anon, authenticated;
revoke execute on function public.sub_has(uuid, text) from public, anon, authenticated;

-- >>> 20261201000014_suppliers_customers.sql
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

-- >>> 20261203000015_ai_credits.sql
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

-- >>> 20261203000016_ai_manager.sql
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

-- >>> 20261203000017_card_salesperson.sql
-- =========================================================
-- MuneemX — Card payments + salesperson on each bill
--   sales.card: amount paid by card (debit/credit card machine)
--   sales.salesperson_id: who gets credit for the sale when it differs from who billed it
--   lock_sale v3: mode 'Card' and p_salesperson
-- =========================================================
alter table public.sales add column if not exists card numeric(12,2) not null default 0;
alter table public.sales add column if not exists salesperson_id uuid references public.members(id) on delete set null;
alter table public.sales drop constraint if exists sales_mode_check;
alter table public.sales add constraint sales_mode_check check (mode in ('Cash','UPI','Card','Split','Credit'));
create index if not exists sales_salesperson on public.sales (salesperson_id) where salesperson_id is not null;

drop function if exists public.lock_sale(uuid, jsonb, text, numeric, text, uuid, text, numeric, text, text);
create or replace function public.lock_sale(
  p_shop uuid, p_lines jsonb, p_mode text, p_cash numeric default 0,
  p_upi_ref text default '', p_approver uuid default null, p_pin text default null,
  p_discount numeric default 0, p_cust_name text default '', p_cust_phone text default '',
  p_salesperson uuid default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  me public.members; sh public.shops; pol jsonb; ln jsonb; p public.products;
  q int; meth text; have int; gross numeric := 0; cst numeric := 0; has_ovr boolean := false;
  disc numeric := round(coalesce(p_discount,0), 2); net numeric; v_cash numeric := 0; v_upi numeric := 0; v_credit numeric := 0; v_card numeric := 0; v_sp uuid;
  om numeric; oc numeric; v_no text; v_ts timestamptz := now(); v_hash text; v_id uuid; items text := ''; cid uuid; ph text;
begin
  me := public._require_member();
  select * into sh from public.shops where id = p_shop and tenant_id = me.tenant_id for update;
  if sh.id is null then raise exception 'Shop not found'; end if;
  if me.role <> 'owner' and me.shop_id is distinct from p_shop then raise exception 'You can only bill at your own shop'; end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then raise exception 'Bill is empty'; end if;
  if p_mode not in ('Cash','UPI','Card','Split','Credit') then raise exception 'Unknown payment mode'; end if;
  -- salesperson who gets credit for this bill (default: whoever is billing)
  if p_salesperson is not null and p_salesperson <> me.id then
    select id into v_sp from public.members where id = p_salesperson and tenant_id = me.tenant_id and active
      and (shop_id = p_shop or role in ('owner','manager'));
    if v_sp is null then raise exception 'Salesperson not found at this shop'; end if;
  end if;
  select policies into pol from public.tenants where id = me.tenant_id;

  for ln in select * from jsonb_array_elements(p_lines) loop
    q := (ln->>'qty')::int; meth := coalesce(ln->>'method','scan');
    if q is null or q <= 0 then raise exception 'Bad quantity'; end if;
    select * into p from public.products where id = (ln->>'product_id')::uuid
      and (tenant_id is null or tenant_id = me.tenant_id) and active;
    if p.id is null then raise exception 'Product not in database — sale locked'; end if;
    select o.mrp, o.cost into om, oc from public.product_overrides o where o.tenant_id = me.tenant_id and o.product_id = p.id;
    if om is not null then p.mrp := om; end if; if oc is not null then p.cost := oc; end if;
    if meth = 'ovr' then has_ovr := true;
    elsif meth = 'man' and coalesce((pol->>'requireScan')::boolean, true) then raise exception 'Scan required for %', p.brand;
    elsif meth not in ('scan','ai','man') then raise exception 'Bad method'; end if;
    if coalesce((pol->>'stockLock')::boolean, true) then
      select coalesce(qty,0) into have from public.stock where shop_id = p_shop and product_id = p.id;
      if coalesce(have,0) < q then raise exception 'Stock lock: only % of % % in stock', coalesce(have,0), p.brand, p.pack; end if;
    end if;
    gross := gross + p.mrp * q; cst := cst + p.cost * q;
    items := items || p.id::text || 'x' || q || '@' || p.mrp || ',';
  end loop;

  if has_ovr then
    if not coalesce((pol->>'override')::boolean, true) then raise exception 'Manual override is disabled'; end if;
    perform public._approve(me.tenant_id, p_shop, p_approver, p_pin);
  end if;

  if disc < 0 or disc >= gross then raise exception 'Discount must be less than the bill total'; end if;
  net := gross - disc;

  ph := regexp_replace(coalesce(p_cust_phone,''), '\D', '', 'g');
  if p_mode = 'Credit' then
    if btrim(coalesce(p_cust_name,'')) = '' or length(ph) < 10 then raise exception 'Udhar needs the customer name and a 10-digit mobile number'; end if;
    v_credit := net;
  elsif p_mode = 'Cash' then v_cash := net;
  elsif p_mode = 'UPI' then v_upi := net;
  elsif p_mode = 'Card' then v_card := net;
  else
    if coalesce(p_cash,0) <= 0 or p_cash >= net then raise exception 'Split: cash part must be between 0 and the total'; end if;
    v_cash := p_cash; v_upi := net - p_cash;
  end if;
  cid := public._customer(me.tenant_id, p_cust_name, p_cust_phone);

  v_no := sh.code || '-' || lpad((sh.seq + 1)::text, 5, '0');
  v_hash := left(encode(extensions.digest(sh.last_hash || '|' || v_no || '|' || (extract(epoch from v_ts)*1000)::bigint
            || '|' || net || '|' || p_mode || '|' || items, 'sha256'), 'hex'), 16);

  insert into public.sales (bill_no, tenant_id, shop_id, member_id, salesperson_id, ts, gross, discount, total, cost, mode, cash, upi, card, credit, customer_id, upi_ref, prev_hash, hash)
  values (v_no, me.tenant_id, p_shop, me.id, v_sp, v_ts, gross, disc, net, cst, p_mode, v_cash, v_upi, v_card, v_credit, cid, coalesce(p_upi_ref,''), sh.last_hash, v_hash)
  returning id into v_id;

  for ln in select * from jsonb_array_elements(p_lines) loop
    select * into p from public.products where id = (ln->>'product_id')::uuid;
    select o.mrp, o.cost into om, oc from public.product_overrides o where o.tenant_id = me.tenant_id and o.product_id = p.id;
    if om is not null then p.mrp := om; end if; if oc is not null then p.cost := oc; end if;
    insert into public.sale_items (sale_id, product_id, qty, price, cost, method)
    values (v_id, p.id, (ln->>'qty')::int, p.mrp, p.cost, coalesce(ln->>'method','scan'));
    insert into public.stock (shop_id, product_id, tenant_id, qty) values (p_shop, p.id, me.tenant_id, -(ln->>'qty')::int)
    on conflict (shop_id, product_id) do update set qty = public.stock.qty - (ln->>'qty')::int;
  end loop;

  update public.shops set seq = seq + 1, last_hash = v_hash where id = p_shop;
  if has_ovr then perform public._audit(me.tenant_id, 'Bill with manual override', v_no); end if;
  if disc > 0 then perform public._audit(me.tenant_id, 'Discount given', v_no || ' · ₹' || disc || ' off ₹' || gross); end if;
  if v_credit > 0 then perform public._audit(me.tenant_id, 'Udhar bill', v_no || ' · ₹' || v_credit || ' · ' || btrim(p_cust_name)); end if;

  return jsonb_build_object('id', v_id, 'bill_no', v_no, 'ts', v_ts, 'gross', gross, 'discount', disc, 'total', net, 'cost', cst, 'mode', p_mode,
    'cash', v_cash, 'upi', v_upi, 'card', v_card, 'credit', v_credit, 'salesperson_id', v_sp, 'customer_id', cid, 'prev_hash', sh.last_hash, 'hash', v_hash);
end $$;

revoke execute on function public.lock_sale(uuid, jsonb, text, numeric, text, uuid, text, numeric, text, text, uuid) from public, anon;
grant execute on function public.lock_sale(uuid, jsonb, text, numeric, text, uuid, text, numeric, text, text, uuid) to authenticated;

-- >>> 20261206000018_open_bills.sql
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

-- >>> 20261208000019_parcha_guarantee_loans.sql
-- =========================================================
-- MuneemX — Daily parcha, excise guarantee tracker, stock udhaar
-- =========================================================

-- ---------- excise head of a product: IMFL + Beer / RML / CL (country liquor) ----------
alter table public.products add column if not exists head text;
alter table public.products drop constraint if exists products_head_check;
alter table public.products add constraint products_head_check check (head is null or head in ('IMFL_BEER','RML','CL'));

create or replace function public._head(p_cat text, p_head text) returns text
language sql immutable set search_path = public as $$
  select case
    when p_head in ('IMFL_BEER','RML','CL') then p_head
    when p_cat in ('Water','Soda','Soft drink','Snacks','Ice','Disposables','Other') then null
    when p_cat ilike '%desi%' or p_cat ilike '%country%' then 'CL'
    when p_cat ilike 'rml%' or p_cat ilike '%rajasthan made%' then 'RML'
    else 'IMFL_BEER' end
$$;

-- where a sale came from: the counter (pos) or the day's parcha (closing count)
alter table public.sales add column if not exists source text not null default 'pos';
alter table public.sales drop constraint if exists sales_source_check;
alter table public.sales add constraint sales_source_check check (source in ('pos','parcha'));
alter table public.sale_items drop constraint if exists sale_items_method_check;
alter table public.sale_items add constraint sale_items_method_check check (method in ('scan','ai','ovr','man','parcha'));

-- ---------- guarantee targets ----------
create table if not exists public.guarantees (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references public.tenants(id) on delete cascade,
  shop_id       uuid not null references public.shops(id) on delete cascade,
  fy            int  not null check (fy between 2020 and 2100),       -- 2026 = FY 2026-27 (Apr–Mar)
  head          text not null check (head in ('IMFL_BEER','RML','CL')),
  year_target   numeric(14,2) not null default 0 check (year_target >= 0),
  month_targets jsonb not null default '{}'::jsonb,                   -- {"2026-04": 1200000, …}; empty = year ÷ 12
  basis         text not null default 'purchase' check (basis in ('purchase','sale')),
  updated_at    timestamptz not null default now(),
  unique (shop_id, fy, head)
);
alter table public.guarantees enable row level security;
drop policy if exists guarantees_read on public.guarantees;
create policy guarantees_read on public.guarantees for select to authenticated
  using (tenant_id = public.my_tenant() and public.my_role() in ('owner','manager') and (public.my_role() = 'owner' or shop_id = public.my_shop()));

create or replace function public.set_guarantee(p_shop uuid, p_fy int, p_head text, p_year numeric, p_months jsonb, p_basis text)
returns public.guarantees language plpgsql security definer set search_path = public as $$
declare me public.members; r public.guarantees;
begin
  me := public._require_member();
  if me.role <> 'owner' then raise exception 'Only the owner can set guarantee targets'; end if;
  if not exists (select 1 from public.shops where id = p_shop and tenant_id = me.tenant_id) then raise exception 'Shop not found'; end if;
  if jsonb_typeof(coalesce(p_months, '{}'::jsonb)) <> 'object' then raise exception 'Bad monthly targets'; end if;
  insert into public.guarantees (tenant_id, shop_id, fy, head, year_target, month_targets, basis)
  values (me.tenant_id, p_shop, p_fy, p_head, coalesce(p_year, 0), coalesce(p_months, '{}'::jsonb), coalesce(p_basis, 'purchase'))
  on conflict (shop_id, fy, head) do update set year_target = excluded.year_target, month_targets = excluded.month_targets, basis = excluded.basis, updated_at = now()
  returning * into r;
  perform public._audit(me.tenant_id, 'Guarantee target set', p_head || ' · FY ' || p_fy || '-' || ((p_fy + 1) % 100) || ' · ₹' || coalesce(p_year, 0));
  return r;
end $$;

-- purchase value (stock received × cost) and sale value, per shop, head and month of a financial year
create or replace function public.guarantee_progress(p_shop uuid, p_fy int)
returns table (shop_id uuid, head text, mon text, purchase numeric, sale numeric)
language plpgsql stable security definer set search_path = public as $$
declare me public.members; t0 timestamptz; t1 timestamptz;
begin
  me := public._require_member();
  if me.role not in ('owner','manager') then raise exception 'Not allowed'; end if;
  if p_shop is not null and me.role <> 'owner' and me.shop_id is distinct from p_shop then raise exception 'Not allowed'; end if;
  t0 := (make_date(p_fy, 4, 1)::timestamp) at time zone 'Asia/Kolkata';
  t1 := (make_date(p_fy + 1, 4, 1)::timestamp) at time zone 'Asia/Kolkata';
  return query
  with sc as (
    select s.id from public.shops s where s.tenant_id = me.tenant_id
      and (p_shop is null or s.id = p_shop) and (me.role = 'owner' or s.id = me.shop_id)
  ), pu as (
    select m.shop_id, public._head(p.category, p.head) as head, to_char(m.ts at time zone 'Asia/Kolkata', 'YYYY-MM') as mon,
           sum(m.qty * coalesce(o.cost, p.cost)) as v
      from public.stock_moves m join public.products p on p.id = m.product_id
      left join public.product_overrides o on o.tenant_id = me.tenant_id and o.product_id = p.id
     where m.tenant_id = me.tenant_id and m.shop_id in (select id from sc) and m.type = 'inward' and m.qty > 0 and m.ts >= t0 and m.ts < t1
     group by 1, 2, 3
  ), sa as (
    select s.shop_id, public._head(p.category, p.head) as head, to_char(s.ts at time zone 'Asia/Kolkata', 'YYYY-MM') as mon,
           sum(i.qty * i.price) as v
      from public.sales s join public.sale_items i on i.sale_id = s.id join public.products p on p.id = i.product_id
     where s.tenant_id = me.tenant_id and s.shop_id in (select id from sc) and s.status = 'locked' and s.ts >= t0 and s.ts < t1
     group by 1, 2, 3
  )
  select coalesce(pu.shop_id, sa.shop_id), coalesce(pu.head, sa.head), coalesce(pu.mon, sa.mon), coalesce(pu.v, 0)::numeric, coalesce(sa.v, 0)::numeric
    from pu full join sa on sa.shop_id = pu.shop_id and sa.head = pu.head and sa.mon = pu.mon
   where coalesce(pu.head, sa.head) is not null;
end $$;

-- ---------- daily parcha ----------
create table if not exists public.parchas (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  shop_id    uuid not null references public.shops(id) on delete cascade,
  day        date not null,
  lines      jsonb not null default '[]'::jsonb,   -- [{product_id, opening, received, billed, sold, closing, mrp, amount}]
  billed     numeric(14,2) not null default 0,     -- counter bills of the day
  parcha     numeric(14,2) not null default 0,     -- sold as per closing count, no bill
  total      numeric(14,2) not null default 0,
  bottles    int not null default 0,
  expenses   numeric(14,2) not null default 0,
  sale_id    uuid references public.sales(id) on delete set null,
  note       text not null default '',
  member_id  uuid references public.members(id) on delete set null,
  ts         timestamptz not null default now(),
  unique (shop_id, day)
);
alter table public.parchas enable row level security;
drop policy if exists parchas_read on public.parchas;
create policy parchas_read on public.parchas for select to authenticated
  using (tenant_id = public.my_tenant() and public.my_role() in ('owner','manager') and (public.my_role() = 'owner' or shop_id = public.my_shop()));

-- closing count for today: whatever is short of the system stock (after today's counter bills) is today's parcha sale
create or replace function public.submit_parcha(p_shop uuid, p_lines jsonb, p_note text default '')
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  me public.members; sh public.shops; v_day date := ((now() at time zone 'Asia/Kolkata') - interval '5 hours')::date;   -- business day runs 05:00 → 05:00
  t0 timestamptz; ln jsonb; p public.products; om numeric; oc numeric;
  sys int; cl int; diff int; mv int; rcv int; bil int; v_lines jsonb := '[]'::jsonb; items jsonb := '[]'::jsonb;
  billed numeric := 0; par numeric := 0; cst numeric := 0; bott int := 0; exps numeric := 0;
  v_no text; v_ts timestamptz := now(); v_hash text; v_id uuid; itx text := ''; r public.parchas;
begin
  me := public._require_member();
  if me.role not in ('owner','manager') then raise exception 'Only the owner or a manager can submit the parcha'; end if;
  select * into sh from public.shops where id = p_shop and tenant_id = me.tenant_id for update;
  if sh.id is null then raise exception 'Shop not found'; end if;
  if me.role <> 'owner' and me.shop_id is distinct from p_shop then raise exception 'You can only submit the parcha of your own shop'; end if;
  if exists (select 1 from public.parchas where shop_id = p_shop and day = v_day) then raise exception 'Today''s parcha is already submitted for this shop'; end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then raise exception 'Parcha is empty'; end if;
  t0 := (v_day::timestamp + interval '5 hours') at time zone 'Asia/Kolkata';

  for ln in select * from jsonb_array_elements(p_lines) loop
    cl := (ln->>'closing')::int;
    if cl is null or cl < 0 then raise exception 'Closing stock cannot be negative'; end if;
    select * into p from public.products where id = (ln->>'product_id')::uuid and (tenant_id is null or tenant_id = me.tenant_id);
    if p.id is null then raise exception 'Product not found'; end if;
    select o.mrp, o.cost into om, oc from public.product_overrides o where o.tenant_id = me.tenant_id and o.product_id = p.id;
    if om is not null then p.mrp := om; end if; if oc is not null then p.cost := oc; end if;
    select coalesce(qty, 0) into sys from public.stock where shop_id = p_shop and product_id = p.id for update;
    sys := coalesce(sys, 0);
    select coalesce(sum(qty), 0), coalesce(sum(qty) filter (where qty > 0 and type in ('inward','transfer')), 0) into mv, rcv
      from public.stock_moves where shop_id = p_shop and product_id = p.id and ts >= t0;
    select coalesce(sum(i.qty), 0) into bil from public.sale_items i join public.sales s on s.id = i.sale_id
      where s.shop_id = p_shop and s.status = 'locked' and s.ts >= t0 and i.product_id = p.id;
    diff := sys - cl;
    if diff > 0 then
      items := items || jsonb_build_object('product_id', p.id, 'qty', diff, 'price', p.mrp, 'cost', p.cost);
      par := par + diff * p.mrp; cst := cst + diff * p.cost; itx := itx || p.id::text || 'x' || diff || '@' || p.mrp || ',';
    elsif diff < 0 then   -- more bottles than the system shows: post the difference as a correction
      insert into public.stock (shop_id, product_id, tenant_id, qty) values (p_shop, p.id, me.tenant_id, -diff)
        on conflict (shop_id, product_id) do update set qty = public.stock.qty - diff;
      insert into public.stock_moves (tenant_id, shop_id, product_id, qty, type, ref, member_id)
        values (me.tenant_id, p_shop, p.id, -diff, 'adjust', 'Parcha ' || v_day || ': extra found', me.id);
    end if;
    billed := billed + bil * p.mrp; bott := bott + bil + greatest(diff, 0);
    if bil > 0 or diff <> 0 or sys > 0 or cl > 0 or rcv > 0 then
      v_lines := v_lines || jsonb_build_object('product_id', p.id, 'opening', sys - mv + bil, 'received', rcv, 'billed', bil,
        'sold', greatest(diff, 0), 'closing', cl, 'mrp', p.mrp, 'amount', (bil + greatest(diff, 0)) * p.mrp);
    end if;
  end loop;

  if jsonb_array_length(items) > 0 then
    v_no := sh.code || '-' || lpad((sh.seq + 1)::text, 5, '0');
    v_hash := left(encode(extensions.digest(sh.last_hash || '|' || v_no || '|' || (extract(epoch from v_ts)*1000)::bigint
              || '|' || par || '|Cash|' || itx, 'sha256'), 'hex'), 16);
    insert into public.sales (bill_no, tenant_id, shop_id, member_id, ts, gross, discount, total, cost, mode, cash, upi, card, credit, source, prev_hash, hash)
    values (v_no, me.tenant_id, p_shop, me.id, v_ts, par, 0, par, cst, 'Cash', par, 0, 0, 0, 'parcha', sh.last_hash, v_hash) returning id into v_id;
    insert into public.sale_items (sale_id, product_id, qty, price, cost, method)
      select v_id, (x->>'product_id')::uuid, (x->>'qty')::int, (x->>'price')::numeric, (x->>'cost')::numeric, 'parcha' from jsonb_array_elements(items) x;
    update public.stock s set qty = s.qty - (x->>'qty')::int from jsonb_array_elements(items) x
      where s.shop_id = p_shop and s.product_id = (x->>'product_id')::uuid;
    update public.shops set seq = seq + 1, last_hash = v_hash where id = p_shop;
  end if;
  select coalesce(sum(amount), 0) into exps from public.expenses where shop_id = p_shop and ts >= t0;

  insert into public.parchas (tenant_id, shop_id, day, lines, billed, parcha, total, bottles, expenses, sale_id, note, member_id)
  values (me.tenant_id, p_shop, v_day, v_lines, billed, par, billed + par, bott, exps, v_id, coalesce(p_note, ''), me.id) returning * into r;
  perform public._audit(me.tenant_id, 'Parcha submitted', sh.name || ' · ' || v_day || ' · ₹' || (billed + par) || coalesce(' · parcha bill ' || v_no, ''));
  return to_jsonb(r) || jsonb_build_object('bill_no', v_no);
end $$;

-- ---------- stock udhaar: bottles borrowed from / lent to other shops or parties ----------
create table if not exists public.stock_parties (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  name       text not null check (length(btrim(name)) > 0),
  phone      text not null default '',
  note       text not null default '',
  created_at timestamptz not null default now(),
  unique (tenant_id, name)
);
create table if not exists public.stock_loans (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  shop_id    uuid not null references public.shops(id) on delete cascade,
  party_id   uuid not null references public.stock_parties(id) on delete cascade,
  product_id uuid not null references public.products(id),
  qty        int not null check (qty <> 0),          -- + bottles came in to us, − bottles went out
  kind       text not null check (kind in ('borrow','lend','return_in','return_out')),
  note       text not null default '',
  member_id  uuid references public.members(id) on delete set null,
  ts         timestamptz not null default now()
);
create index if not exists stock_loans_party on public.stock_loans (party_id);
alter table public.stock_parties enable row level security;
alter table public.stock_loans enable row level security;
drop policy if exists stock_parties_read on public.stock_parties;
create policy stock_parties_read on public.stock_parties for select to authenticated
  using (tenant_id = public.my_tenant() and public.my_role() in ('owner','manager'));
drop policy if exists stock_loans_read on public.stock_loans;
create policy stock_loans_read on public.stock_loans for select to authenticated
  using (tenant_id = public.my_tenant() and public.my_role() in ('owner','manager') and (public.my_role() = 'owner' or shop_id = public.my_shop()));

create or replace function public.stock_party_save(p_id uuid, p_name text, p_phone text, p_note text default '')
returns public.stock_parties language plpgsql security definer set search_path = public as $$
declare me public.members; r public.stock_parties;
begin
  me := public._require_member();
  if me.role not in ('owner','manager') then raise exception 'Not allowed'; end if;
  if btrim(coalesce(p_name, '')) = '' then raise exception 'Enter the party name'; end if;
  if p_id is null then
    insert into public.stock_parties (tenant_id, name, phone, note) values (me.tenant_id, btrim(p_name), coalesce(p_phone, ''), coalesce(p_note, '')) returning * into r;
  else
    update public.stock_parties set name = btrim(p_name), phone = coalesce(p_phone, ''), note = coalesce(p_note, '') where id = p_id and tenant_id = me.tenant_id returning * into r;
  end if;
  return r;
exception when unique_violation then raise exception 'A party with this name already exists';
end $$;

create or replace function public.stock_loan_add(p_shop uuid, p_party uuid, p_kind text, p_lines jsonb, p_note text default '')
returns int language plpgsql security definer set search_path = public as $$
declare me public.members; pt public.stock_parties; ln jsonb; p public.products; q int; sgn int; have int; n int := 0;
begin
  me := public._require_member();
  if me.role not in ('owner','manager') then raise exception 'Not allowed'; end if;
  if me.role <> 'owner' and me.shop_id is distinct from p_shop then raise exception 'You can only do this for your own shop'; end if;
  if not exists (select 1 from public.shops where id = p_shop and tenant_id = me.tenant_id) then raise exception 'Shop not found'; end if;
  select * into pt from public.stock_parties where id = p_party and tenant_id = me.tenant_id;
  if pt.id is null then raise exception 'Party not found'; end if;
  if p_kind not in ('borrow','lend','return_in','return_out') then raise exception 'Unknown entry type'; end if;
  sgn := case when p_kind in ('borrow','return_in') then 1 else -1 end;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then raise exception 'Add at least one product'; end if;
  for ln in select * from jsonb_array_elements(p_lines) loop
    q := (ln->>'qty')::int;
    if q is null or q <= 0 then raise exception 'Bad quantity'; end if;
    select * into p from public.products where id = (ln->>'product_id')::uuid and (tenant_id is null or tenant_id = me.tenant_id);
    if p.id is null then raise exception 'Product not found'; end if;
    if sgn < 0 then
      select coalesce(qty, 0) into have from public.stock where shop_id = p_shop and product_id = p.id for update;
      if coalesce(have, 0) < q then raise exception 'Only % of % % in stock', coalesce(have, 0), p.brand, p.pack; end if;
    end if;
    insert into public.stock (shop_id, product_id, tenant_id, qty) values (p_shop, p.id, me.tenant_id, sgn * q)
      on conflict (shop_id, product_id) do update set qty = public.stock.qty + sgn * q;
    insert into public.stock_moves (tenant_id, shop_id, product_id, qty, type, ref, party, member_id)
      values (me.tenant_id, p_shop, p.id, sgn * q, 'adjust', 'Stock udhaar · ' || p_kind, pt.name, me.id);
    insert into public.stock_loans (tenant_id, shop_id, party_id, product_id, qty, kind, note, member_id)
      values (me.tenant_id, p_shop, pt.id, p.id, sgn * q, p_kind, coalesce(p_note, ''), me.id);
    n := n + 1;
  end loop;
  perform public._audit(me.tenant_id, 'Stock udhaar', pt.name || ' · ' || p_kind || ' · ' || n || ' items');
  return n;
end $$;

revoke execute on function public.set_guarantee(uuid, int, text, numeric, jsonb, text) from public, anon;
revoke execute on function public.guarantee_progress(uuid, int) from public, anon;
revoke execute on function public.submit_parcha(uuid, jsonb, text) from public, anon;
revoke execute on function public.stock_party_save(uuid, text, text, text) from public, anon;
revoke execute on function public.stock_loan_add(uuid, uuid, text, jsonb, text) from public, anon;
grant execute on function public.set_guarantee(uuid, int, text, numeric, jsonb, text) to authenticated;
grant execute on function public.guarantee_progress(uuid, int) to authenticated;
grant execute on function public.submit_parcha(uuid, jsonb, text) to authenticated;
grant execute on function public.stock_party_save(uuid, text, text, text) to authenticated;
grant execute on function public.stock_loan_add(uuid, uuid, text, jsonb, text) to authenticated;

-- >>> 20261208000020_books.sql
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

-- >>> 20261208000021_offline_bills.sql
-- =========================================================
-- MuneemX — offline billing
--   Every bill now carries a client reference made on the device. Bills made without internet
--   wait on the device and are sent when it is back; the reference makes sending twice harmless
--   (the second call returns the bill that was already locked).
-- =========================================================
alter table public.sales add column if not exists client_ref text;
alter table public.sales add column if not exists offline_at timestamptz;   -- when the bill was really made, if it was made offline
create unique index if not exists sales_client_ref on public.sales (tenant_id, client_ref) where client_ref is not null;

create or replace function public.lock_sale_ref(
  p_ref text, p_offline_at timestamptz,
  p_shop uuid, p_lines jsonb, p_mode text, p_cash numeric default 0,
  p_upi_ref text default '', p_approver uuid default null, p_pin text default null,
  p_discount numeric default 0, p_cust_name text default '', p_cust_phone text default '',
  p_salesperson uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me public.members; s public.sales; r jsonb;
begin
  me := public._require_member();
  if p_ref is null or length(p_ref) < 8 or length(p_ref) > 64 then raise exception 'Bad bill reference'; end if;
  perform pg_advisory_xact_lock(hashtext(me.tenant_id::text || '|' || p_ref));
  select * into s from public.sales where tenant_id = me.tenant_id and client_ref = p_ref;
  if s.id is not null then
    return jsonb_build_object('id', s.id, 'bill_no', s.bill_no, 'ts', s.ts, 'gross', s.gross, 'discount', s.discount, 'total', s.total, 'cost', s.cost,
      'mode', s.mode, 'cash', s.cash, 'upi', s.upi, 'card', s.card, 'credit', s.credit, 'salesperson_id', s.salesperson_id, 'customer_id', s.customer_id,
      'prev_hash', s.prev_hash, 'hash', s.hash, 'offline_at', s.offline_at, 'duplicate', true);
  end if;
  r := public.lock_sale(p_shop, p_lines, p_mode, p_cash, p_upi_ref, p_approver, p_pin, p_discount, p_cust_name, p_cust_phone, p_salesperson);
  update public.sales set client_ref = p_ref,
    offline_at = case when p_offline_at is not null and p_offline_at < now() - interval '30 seconds' and p_offline_at > now() - interval '30 days' then p_offline_at end
   where id = (r->>'id')::uuid;
  if p_offline_at is not null and p_offline_at < now() - interval '30 seconds' then
    perform public._audit(me.tenant_id, 'Offline bill synced', (r->>'bill_no') || ' · made ' || to_char(p_offline_at at time zone 'Asia/Kolkata', 'DD Mon HH24:MI'));
  end if;
  return r || jsonb_build_object('offline_at', case when p_offline_at < now() - interval '30 seconds' then p_offline_at end);
end $$;
revoke execute on function public.lock_sale_ref(text, timestamptz, uuid, jsonb, text, numeric, text, uuid, text, numeric, text, text, uuid) from public, anon;
grant execute on function public.lock_sale_ref(text, timestamptz, uuid, jsonb, text, numeric, text, uuid, text, numeric, text, text, uuid) to authenticated;

-- >>> 20261212000022_bar.sql
-- =========================================================
-- MuneemX — Bar Management (a separate module, switched on per client by the platform admin)
--   modules      : tenants.modules = {shop} | {bar} | {shop,bar}
--   tables + QR  : each table has a secret token printed as a QR; guests open the menu with it
--   menu         : pegs (30/60/90 ml) and bottles from liquor stock, food, snacks, soft drinks
--   offers       : happy hours / event offers (% off by kind, days and time window)
--   sessions     : one open bill per occupied table; orders flow new → accepted → ready → served
--   payments     : pooled — each guest pays a share (UPI claimed by guest, confirmed by staff)
--   reviews, waiter calls, housekeeping tasks
--   stock        : pegs come out of an open bottle (ml); a new bottle is opened from stock when needed
-- =========================================================

-- ---------- modules & roles ----------
alter table public.tenants add column if not exists modules text[] not null default '{shop}';
alter table public.members drop constraint if exists members_role_check;
alter table public.members add constraint members_role_check check (role in ('owner','manager','salesman','waiter','housekeeping'));
alter table public.shops add column if not exists bar jsonb not null default '{}'::jsonb;   -- {service_pct, liquor_tax_pct, food_tax_pct, review_url, welcome}

create or replace function public.admin_set_modules(p_tenant uuid, p_modules text[]) returns text[]
language plpgsql security definer set search_path = public as $$
declare v text[];
begin
  if not public.is_platform_admin() then raise exception 'Platform admin only'; end if;
  select array(select distinct m from unnest(p_modules) m where m in ('shop','bar') order by 1) into v;
  if coalesce(array_length(v, 1), 0) = 0 then raise exception 'Choose at least one: Liquor shop or Bar'; end if;
  update public.tenants set modules = v where id = p_tenant;
  return v;
end $$;

create or replace function public.add_staff(
  p_user uuid, p_name text, p_username text, p_role text, p_shop uuid,
  p_phone text, p_salary numeric, p_commission numeric, p_pin text)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare me public.members; m uuid;
begin
  me := public._require_member();
  if me.role <> 'owner' then raise exception 'Only the owner can add staff'; end if;
  if p_role not in ('manager','salesman','waiter','housekeeping') then raise exception 'Role must be manager, salesman, waiter or housekeeping'; end if;
  if not exists (select 1 from public.shops where id = p_shop and tenant_id = me.tenant_id) then
    raise exception 'Shop not found in your workspace';
  end if;
  if exists (select 1 from public.members where user_id = p_user) then raise exception 'Login already used'; end if;
  insert into public.members (tenant_id, user_id, name, username, role, shop_id, phone, salary, commission)
  values (me.tenant_id, p_user, p_name, lower(p_username), p_role, p_shop, coalesce(p_phone,''),
          coalesce(p_salary,0), coalesce(p_commission,0)) returning id into m;
  insert into public.member_secrets values (m, extensions.crypt(p_pin, extensions.gen_salt('bf')));
  perform public._audit(me.tenant_id, 'Staff added', p_name || ' (' || p_role || ')');
  return m;
end $$;

-- ---------- tables ----------
create table if not exists public.bar_tables (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  shop_id    uuid not null references public.shops(id) on delete cascade,
  name       text not null,
  seats      int not null default 4 check (seats between 1 and 50),
  area       text not null default '',
  token      text not null unique default encode(extensions.gen_random_bytes(12), 'hex'),
  status     text not null default 'free' check (status in ('free','occupied','bill','cleaning')),
  waiter_id  uuid references public.members(id) on delete set null,
  sort       int not null default 0,
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  unique (shop_id, name)
);
-- ---------- menu ----------
create table if not exists public.bar_items (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  shop_id    uuid references public.shops(id) on delete cascade,      -- null = every bar of the client
  kind       text not null check (kind in ('peg','bottle','food','snack','drink')),
  name       text not null,
  category   text not null default '',
  product_id uuid references public.products(id),                     -- pegs and bottles: which liquor
  ml         int check (ml is null or ml between 5 and 5000),          -- peg size
  price      numeric(10,2) not null check (price >= 0),
  veg        boolean not null default true,
  available  boolean not null default true,
  stock      int,                                                      -- food / snacks: portions left (null = not counted)
  note       text not null default '',
  sort       int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists bar_items_tenant on public.bar_items (tenant_id);
create table if not exists public.bar_offers (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  shop_id    uuid references public.shops(id) on delete cascade,
  name       text not null,
  kind       text not null default 'happy_hour' check (kind in ('happy_hour','event')),
  applies    text not null default 'liquor' check (applies in ('all','liquor','peg','bottle','food','snack','drink')),
  pct        numeric(5,2) not null check (pct > 0 and pct <= 90),
  days       int[] not null default '{0,1,2,3,4,5,6}',                -- 0 = Sunday
  start_time time not null default '17:00',
  end_time   time not null default '20:00',
  date_from  date,
  date_to    date,
  banner     text not null default '',
  active     boolean not null default true,
  created_at timestamptz not null default now()
);
-- ---------- sessions, orders ----------
create table if not exists public.bar_sessions (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  shop_id    uuid not null references public.shops(id) on delete cascade,
  table_id   uuid not null references public.bar_tables(id) on delete cascade,
  status     text not null default 'open' check (status in ('open','bill','paid','void')),
  guests     int not null default 0,
  waiter_id  uuid references public.members(id) on delete set null,
  liquor     numeric(12,2) not null default 0,
  food       numeric(12,2) not null default 0,
  discount   numeric(12,2) not null default 0,
  service    numeric(12,2) not null default 0,
  tax        numeric(12,2) not null default 0,
  total      numeric(12,2) not null default 0,
  paid       numeric(12,2) not null default 0,
  split_n    int not null default 1 check (split_n between 1 and 30),
  opened_at  timestamptz not null default now(),
  closed_at  timestamptz,
  closed_by  uuid references public.members(id) on delete set null
);
create index if not exists bar_sessions_shop on public.bar_sessions (shop_id, opened_at desc);
create unique index if not exists bar_sessions_one_open on public.bar_sessions (table_id) where status in ('open','bill');
create table if not exists public.bar_orders (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  shop_id    uuid not null references public.shops(id) on delete cascade,
  session_id uuid not null references public.bar_sessions(id) on delete cascade,
  table_id   uuid not null references public.bar_tables(id) on delete cascade,
  no         int not null,
  status     text not null default 'new' check (status in ('new','accepted','ready','served','cancelled')),
  source     text not null default 'guest' check (source in ('guest','staff')),
  guest_name text not null default '',
  note       text not null default '',
  member_id  uuid references public.members(id) on delete set null,   -- staff who took / last moved it
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists bar_orders_session on public.bar_orders (session_id);
create table if not exists public.bar_order_items (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null references public.bar_orders(id) on delete cascade,
  item_id    uuid references public.bar_items(id) on delete set null,
  kind       text not null,
  name       text not null,
  product_id uuid references public.products(id),
  ml         int,
  qty        int not null check (qty between 1 and 99),
  base_price numeric(10,2) not null,
  price      numeric(10,2) not null,               -- after offer
  offer      text not null default ''
);
create table if not exists public.bar_payments (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  shop_id    uuid not null references public.shops(id) on delete cascade,
  session_id uuid not null references public.bar_sessions(id) on delete cascade,
  amount     numeric(12,2) not null check (amount > 0),
  mode       text not null check (mode in ('Cash','UPI','Card')),
  payer      text not null default '',
  ref        text not null default '',
  status     text not null default 'confirmed' check (status in ('claimed','confirmed','rejected')),
  member_id  uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.bar_reviews (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  shop_id    uuid not null references public.shops(id) on delete cascade,
  session_id uuid references public.bar_sessions(id) on delete set null,
  table_name text not null default '',
  rating     int not null check (rating between 1 and 5),
  food       int check (food between 1 and 5),
  service    int check (service between 1 and 5),
  ambience   int check (ambience between 1 and 5),
  comment    text not null default '',
  name       text not null default '',
  created_at timestamptz not null default now()
);
create table if not exists public.bar_calls (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  shop_id    uuid not null references public.shops(id) on delete cascade,
  table_id   uuid not null references public.bar_tables(id) on delete cascade,
  kind       text not null check (kind in ('waiter','water','bill','clean')),
  done       boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.bar_open_ml (
  shop_id    uuid not null references public.shops(id) on delete cascade,
  product_id uuid not null references public.products(id),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  ml         int not null default 0,
  primary key (shop_id, product_id)
);
create table if not exists public.hk_tasks (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  shop_id    uuid not null references public.shops(id) on delete cascade,
  title      text not null,
  area       text not null default '',
  table_id   uuid references public.bar_tables(id) on delete set null,
  repeat     text not null default 'once' check (repeat in ('once','opening','closing')),
  status     text not null default 'pending' check (status in ('pending','done')),
  assigned_to uuid references public.members(id) on delete set null,
  day        date not null default ((now() at time zone 'Asia/Kolkata') - interval '5 hours')::date,
  done_at    timestamptz,
  done_by    uuid references public.members(id) on delete set null,
  note       text not null default '',
  created_at timestamptz not null default now()
);

-- read access for staff of the client (writes go through the functions below)
do $$ declare t text; begin
  foreach t in array array['bar_tables','bar_items','bar_offers','bar_sessions','bar_orders','bar_payments','bar_reviews','bar_calls','bar_open_ml','hk_tasks'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (tenant_id = public.my_tenant())', t || '_read', t);
  end loop;
end $$;
alter table public.bar_order_items enable row level security;
drop policy if exists bar_order_items_read on public.bar_order_items;
create policy bar_order_items_read on public.bar_order_items for select to authenticated
  using (exists (select 1 from public.bar_orders o where o.id = order_id and o.tenant_id = public.my_tenant()));
alter table public.bar_orders replica identity full;
alter table public.bar_tables replica identity full;
do $$ declare t text; begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['bar_orders','bar_tables','bar_sessions','bar_calls','bar_payments'] loop
      begin execute format('alter publication supabase_realtime add table public.%I', t); exception when duplicate_object then null; end;
    end loop;
  end if;
end $$;

-- ---------- helpers ----------
create or replace function public._bar_staff(p_shop uuid, p_roles text[] default '{owner,manager,waiter}') returns public.members
language plpgsql security definer set search_path = public as $$
declare me public.members;
begin
  me := public._require_member();
  if not ('bar' = any(coalesce((select modules from public.tenants where id = me.tenant_id), '{}'::text[]))) then raise exception 'Bar module is not active for this workspace'; end if;
  if not (me.role = any(p_roles)) then raise exception 'Not allowed for your role'; end if;
  if p_shop is not null then
    if not exists (select 1 from public.shops where id = p_shop and tenant_id = me.tenant_id) then raise exception 'Bar not found'; end if;
    if me.role <> 'owner' and me.shop_id is distinct from p_shop then raise exception 'You can only work in your own bar'; end if;
  end if;
  return me;
end $$;

-- the offer (if any) running now for an item kind at a bar
create or replace function public._bar_offer(p_tenant uuid, p_shop uuid, p_kind text) returns public.bar_offers
language sql stable security definer set search_path = public as $$
  select o.* from public.bar_offers o, lateral (select (now() at time zone 'Asia/Kolkata') as l) n
   where o.tenant_id = p_tenant and o.active and (o.shop_id is null or o.shop_id = p_shop)
     and (o.applies = 'all' or o.applies = p_kind or (o.applies = 'liquor' and p_kind in ('peg','bottle')))
     and extract(dow from n.l)::int = any(o.days)
     and (o.date_from is null or n.l::date >= o.date_from) and (o.date_to is null or n.l::date <= o.date_to)
     and (case when o.start_time <= o.end_time then n.l::time >= o.start_time and n.l::time < o.end_time
               else n.l::time >= o.start_time or n.l::time < o.end_time end)
   order by o.pct desc limit 1
$$;

-- recompute a session's totals
create or replace function public._bar_totals(p_session uuid) returns public.bar_sessions
language plpgsql security definer set search_path = public as $$
declare s public.bar_sessions; cfg jsonb; liq numeric; fd numeric; sub numeric; tx numeric; sv numeric;
begin
  select * into s from public.bar_sessions where id = p_session for update;
  select bar into cfg from public.shops where id = s.shop_id;
  select coalesce(sum(i.qty * i.price) filter (where i.kind in ('peg','bottle')), 0), coalesce(sum(i.qty * i.price) filter (where i.kind not in ('peg','bottle')), 0)
    into liq, fd from public.bar_order_items i join public.bar_orders o on o.id = i.order_id where o.session_id = p_session and o.status <> 'cancelled';
  sub := liq + fd - least(s.discount, liq + fd);
  sv := round(sub * coalesce((cfg->>'service_pct')::numeric, 0) / 100, 2);
  tx := round(greatest(liq - least(s.discount, liq), 0) * coalesce((cfg->>'liquor_tax_pct')::numeric, 0) / 100
            + greatest(fd - greatest(s.discount - liq, 0), 0) * coalesce((cfg->>'food_tax_pct')::numeric, 0) / 100, 2);
  update public.bar_sessions set liquor = liq, food = fd, service = sv, tax = tx, total = round(sub + sv + tx),
    paid = (select coalesce(sum(amount), 0) from public.bar_payments where session_id = p_session and status = 'confirmed')
   where id = p_session returning * into s;
  return s;
end $$;

-- take liquor / portions out of stock when an order is accepted (sgn = 1), or put them back (sgn = -1)
create or replace function public._bar_stock(p_order uuid, p_sgn int) returns void
language plpgsql security definer set search_path = public as $$
declare o public.bar_orders; i record; need int; open int; sz int; have int; bottles int;
begin
  select * into o from public.bar_orders where id = p_order;
  for i in select * from public.bar_order_items where order_id = p_order loop
    if i.kind = 'bottle' and i.product_id is not null then
      if p_sgn > 0 then
        select coalesce(qty, 0) into have from public.stock where shop_id = o.shop_id and product_id = i.product_id for update;
        if coalesce(have, 0) < i.qty then raise exception 'Not enough stock of % (% left)', i.name, coalesce(have, 0); end if;
      end if;
      insert into public.stock (shop_id, product_id, tenant_id, qty) values (o.shop_id, i.product_id, o.tenant_id, -p_sgn * i.qty)
        on conflict (shop_id, product_id) do update set qty = public.stock.qty - p_sgn * i.qty;
    elsif i.kind = 'peg' and i.product_id is not null then
      need := i.qty * coalesce(i.ml, 30);
      select coalesce(nullif(p.size_ml, 0), 750) into sz from public.products p where p.id = i.product_id;
      insert into public.bar_open_ml (shop_id, product_id, tenant_id, ml) values (o.shop_id, i.product_id, o.tenant_id, 0) on conflict do nothing;
      select ml into open from public.bar_open_ml where shop_id = o.shop_id and product_id = i.product_id for update;
      if p_sgn > 0 then
        if open < need then
          bottles := ceil((need - open)::numeric / greatest(sz, 1));
          select coalesce(qty, 0) into have from public.stock where shop_id = o.shop_id and product_id = i.product_id for update;
          if coalesce(have, 0) < bottles then raise exception 'Not enough stock of % for % ml (open bottle % ml, % bottles left)', i.name, need, open, coalesce(have, 0); end if;
          update public.stock set qty = qty - bottles where shop_id = o.shop_id and product_id = i.product_id;
          open := open + bottles * sz;
        end if;
        update public.bar_open_ml set ml = open - need where shop_id = o.shop_id and product_id = i.product_id;
      else
        update public.bar_open_ml set ml = open + need where shop_id = o.shop_id and product_id = i.product_id;
      end if;
    elsif i.item_id is not null then
      update public.bar_items set stock = greatest(stock - p_sgn * i.qty, 0) where id = i.item_id and stock is not null;
      if p_sgn > 0 then update public.bar_items set available = false where id = i.item_id and stock = 0; end if;
    end if;
  end loop;
end $$;

-- create an order for a table (opens the table's session if needed); items priced with the running offer
create or replace function public._bar_new_order(p_table public.bar_tables, p_items jsonb, p_source text, p_name text, p_note text, p_member uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare s public.bar_sessions; oid uuid; ln jsonb; it public.bar_items; off public.bar_offers; q int; n int := 0; v_no int; pr numeric;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Add something to the order'; end if;
  if jsonb_array_length(p_items) > 40 then raise exception 'Too many items in one order'; end if;
  select * into s from public.bar_sessions where table_id = p_table.id and status in ('open','bill') for update;
  if s.id is null then
    insert into public.bar_sessions (tenant_id, shop_id, table_id, waiter_id) values (p_table.tenant_id, p_table.shop_id, p_table.id, p_table.waiter_id) returning * into s;
    update public.bar_tables set status = 'occupied' where id = p_table.id;
  elsif s.status = 'bill' then
    update public.bar_sessions set status = 'open' where id = s.id;
    update public.bar_tables set status = 'occupied' where id = p_table.id;
  end if;
  select coalesce(max(no), 0) + 1 into v_no from public.bar_orders where shop_id = p_table.shop_id and created_at > now() - interval '20 hours';
  insert into public.bar_orders (tenant_id, shop_id, session_id, table_id, no, status, source, guest_name, note, member_id)
  values (p_table.tenant_id, p_table.shop_id, s.id, p_table.id, v_no, 'new', p_source, left(coalesce(p_name, ''), 40), left(coalesce(p_note, ''), 200), p_member) returning id into oid;
  for ln in select * from jsonb_array_elements(p_items) loop
    q := (ln->>'qty')::int;
    if q is null or q < 1 or q > 30 then raise exception 'Bad quantity'; end if;
    select * into it from public.bar_items where id = (ln->>'item_id')::uuid and tenant_id = p_table.tenant_id and (shop_id is null or shop_id = p_table.shop_id);
    if it.id is null then raise exception 'Menu item not found'; end if;
    if not it.available then raise exception '% is not available right now', it.name; end if;
    if it.stock is not null and it.stock < q then raise exception 'Only % of % left', it.stock, it.name; end if;
    off := public._bar_offer(p_table.tenant_id, p_table.shop_id, it.kind);
    pr := case when off.id is null then it.price else round(it.price * (100 - off.pct) / 100, 2) end;
    insert into public.bar_order_items (order_id, item_id, kind, name, product_id, ml, qty, base_price, price, offer)
    values (oid, it.id, it.kind, it.name, it.product_id, it.ml, q, it.price, pr, coalesce(off.name, ''));
    n := n + q;
  end loop;
  perform public._bar_totals(s.id);
  return oid;
end $$;

-- ---------- guests (no login: the table's QR token is the key) ----------
create or replace function public.bar_guest_view(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare tb public.bar_tables; sh public.shops; tn public.tenants; s public.bar_sessions; res jsonb;
begin
  select * into tb from public.bar_tables where token = p_token and active;
  if tb.id is null then raise exception 'This QR code is not valid any more — please ask the staff'; end if;
  select * into sh from public.shops where id = tb.shop_id; select * into tn from public.tenants where id = tb.tenant_id;
  if not ('bar' = any(tn.modules)) or tn.status <> 'active' then raise exception 'Ordering is not available right now'; end if;
  select * into s from public.bar_sessions where table_id = tb.id and status in ('open','bill');
  if s.id is null then select * into s from public.bar_sessions where table_id = tb.id and status = 'paid' and closed_at > now() - interval '3 hours' order by closed_at desc limit 1; end if;
  res := jsonb_build_object(
    'bar', jsonb_build_object('name', tn.name, 'shop', sh.name, 'color', tn.color, 'logo', tn.logo, 'upi', sh.upi, 'cfg', sh.bar),
    'table', jsonb_build_object('name', tb.name, 'status', tb.status),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'kind', i.kind, 'name', i.name, 'category', i.category, 'ml', i.ml, 'price', i.price, 'veg', i.veg, 'note', i.note,
               'offer_pct', (public._bar_offer(tb.tenant_id, tb.shop_id, i.kind)).pct, 'offer', (public._bar_offer(tb.tenant_id, tb.shop_id, i.kind)).name) order by i.kind, i.sort, i.category, i.name)
             from public.bar_items i where i.tenant_id = tb.tenant_id and (i.shop_id is null or i.shop_id = tb.shop_id) and i.available), '[]'::jsonb),
    'offers', coalesce((select jsonb_agg(jsonb_build_object('name', o.name, 'pct', o.pct, 'applies', o.applies, 'from', o.start_time, 'to', o.end_time, 'banner', o.banner, 'days', o.days, 'kind', o.kind))
             from public.bar_offers o where o.tenant_id = tb.tenant_id and o.active and (o.shop_id is null or o.shop_id = tb.shop_id) and (o.date_to is null or o.date_to >= (now() at time zone 'Asia/Kolkata')::date)), '[]'::jsonb));
  if s.id is not null then
    res := res || jsonb_build_object('session', to_jsonb(s) - 'tenant_id' - 'closed_by' - 'waiter_id',
      'orders', coalesce((select jsonb_agg(jsonb_build_object('no', o.no, 'status', o.status, 'name', o.guest_name, 'at', o.created_at, 'source', o.source,
                   'items', (select jsonb_agg(jsonb_build_object('name', i.name, 'qty', i.qty, 'price', i.price, 'base', i.base_price, 'kind', i.kind, 'offer', i.offer)) from public.bar_order_items i where i.order_id = o.id)) order by o.created_at)
                 from public.bar_orders o where o.session_id = s.id), '[]'::jsonb),
      'payments', coalesce((select jsonb_agg(jsonb_build_object('amount', p.amount, 'mode', p.mode, 'payer', p.payer, 'status', p.status, 'at', p.created_at) order by p.created_at) from public.bar_payments p where p.session_id = s.id and p.status <> 'rejected'), '[]'::jsonb),
      'waiter', (select name from public.members where id = coalesce(s.waiter_id, tb.waiter_id)),
      'reviewed', exists (select 1 from public.bar_reviews r where r.session_id = s.id));
  end if;
  return res;
end $$;

create or replace function public.bar_guest_order(p_token text, p_items jsonb, p_name text default '', p_note text default '') returns int
language plpgsql security definer set search_path = public as $$
declare tb public.bar_tables; oid uuid;
begin
  select * into tb from public.bar_tables where token = p_token and active for update;
  if tb.id is null then raise exception 'This QR code is not valid any more — please ask the staff'; end if;
  if not ('bar' = any(coalesce((select modules from public.tenants where id = tb.tenant_id), '{}'::text[]))) then raise exception 'Ordering is not available right now'; end if;
  if tb.status = 'cleaning' then raise exception 'This table is being cleaned — please wait a moment or call the staff'; end if;
  if (select count(*) from public.bar_orders where table_id = tb.id and source = 'guest' and created_at > now() - interval '5 minutes') >= 6 then
    raise exception 'Too many orders in a few minutes — please wait or call the waiter'; end if;
  oid := public._bar_new_order(tb, p_items, 'guest', p_name, p_note, null);
  return (select no from public.bar_orders where id = oid);
end $$;

create or replace function public.bar_guest_call(p_token text, p_kind text) returns void
language plpgsql security definer set search_path = public as $$
declare tb public.bar_tables; s public.bar_sessions;
begin
  select * into tb from public.bar_tables where token = p_token and active;
  if tb.id is null then raise exception 'This QR code is not valid any more'; end if;
  if p_kind not in ('waiter','water','bill') then raise exception 'Unknown request'; end if;
  if exists (select 1 from public.bar_calls where table_id = tb.id and kind = p_kind and not done and created_at > now() - interval '3 minutes') then return; end if;
  insert into public.bar_calls (tenant_id, shop_id, table_id, kind) values (tb.tenant_id, tb.shop_id, tb.id, p_kind);
  if p_kind = 'bill' then
    select * into s from public.bar_sessions where table_id = tb.id and status = 'open';
    if s.id is not null then perform public._bar_totals(s.id); update public.bar_sessions set status = 'bill' where id = s.id; update public.bar_tables set status = 'bill' where id = tb.id; end if;
  end if;
end $$;

-- payment pool: split the bill between n friends (each opens the same QR)
create or replace function public.bar_guest_split(p_token text, p_n int) returns void
language plpgsql security definer set search_path = public as $$
declare tb public.bar_tables;
begin
  select * into tb from public.bar_tables where token = p_token and active;
  if tb.id is null then raise exception 'This QR code is not valid any more'; end if;
  update public.bar_sessions set split_n = greatest(1, least(coalesce(p_n, 1), 30)) where table_id = tb.id and status in ('open','bill');
end $$;

create or replace function public.bar_guest_pay(p_token text, p_amount numeric, p_payer text, p_ref text default '') returns void
language plpgsql security definer set search_path = public as $$
declare tb public.bar_tables; s public.bar_sessions;
begin
  select * into tb from public.bar_tables where token = p_token and active;
  if tb.id is null then raise exception 'This QR code is not valid any more'; end if;
  select * into s from public.bar_sessions where table_id = tb.id and status in ('open','bill');
  if s.id is null then raise exception 'There is no open bill on this table'; end if;
  if coalesce(p_amount, 0) <= 0 or p_amount > s.total * 1.2 + 100 then raise exception 'Check the amount'; end if;
  if (select count(*) from public.bar_payments where session_id = s.id and status = 'claimed') >= 30 then raise exception 'Too many pending payments — ask the staff'; end if;
  insert into public.bar_payments (tenant_id, shop_id, session_id, amount, mode, payer, ref, status)
  values (tb.tenant_id, tb.shop_id, s.id, round(p_amount, 2), 'UPI', left(coalesce(p_payer, ''), 40), left(coalesce(p_ref, ''), 40), 'claimed');
end $$;

create or replace function public.bar_guest_review(p_token text, p_rating int, p_food int, p_service int, p_ambience int, p_comment text, p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare tb public.bar_tables; s public.bar_sessions;
begin
  select * into tb from public.bar_tables where token = p_token;
  if tb.id is null then raise exception 'This QR code is not valid any more'; end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then raise exception 'Choose 1 to 5 stars'; end if;
  select * into s from public.bar_sessions where table_id = tb.id and (status in ('open','bill') or closed_at > now() - interval '6 hours') order by opened_at desc limit 1;
  if s.id is null then raise exception 'Reviews open after your visit'; end if;
  if (select count(*) from public.bar_reviews where session_id = s.id) >= 12 then raise exception 'Thank you — reviews for this table are already in'; end if;
  insert into public.bar_reviews (tenant_id, shop_id, session_id, table_name, rating, food, service, ambience, comment, name)
  values (tb.tenant_id, tb.shop_id, s.id, tb.name, p_rating, nullif(p_food, 0), nullif(p_service, 0), nullif(p_ambience, 0), left(coalesce(p_comment, ''), 600), left(coalesce(p_name, ''), 40));
end $$;

-- ---------- staff ----------
create or replace function public.bar_save_settings(p_shop uuid, p_cfg jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare me public.members;
begin
  me := public._bar_staff(p_shop, '{owner,manager}');
  update public.shops set bar = coalesce(p_cfg, '{}'::jsonb) where id = p_shop;
end $$;

create or replace function public.bar_table_save(p_id uuid, p_shop uuid, p_name text, p_seats int, p_area text, p_sort int default 0) returns uuid
language plpgsql security definer set search_path = public as $$
declare me public.members; v uuid;
begin
  me := public._bar_staff(p_shop, '{owner,manager}');
  if btrim(coalesce(p_name, '')) = '' then raise exception 'Enter the table name'; end if;
  if p_id is null then
    insert into public.bar_tables (tenant_id, shop_id, name, seats, area, sort) values (me.tenant_id, p_shop, btrim(p_name), coalesce(p_seats, 4), coalesce(p_area, ''), coalesce(p_sort, 0)) returning id into v;
  else
    update public.bar_tables set name = btrim(p_name), seats = coalesce(p_seats, 4), area = coalesce(p_area, ''), sort = coalesce(p_sort, 0) where id = p_id and tenant_id = me.tenant_id returning id into v;
  end if;
  return v;
exception when unique_violation then raise exception 'A table with this name already exists';
end $$;

create or replace function public.bar_table_admin(p_id uuid, p_action text) returns void
language plpgsql security definer set search_path = public as $$
declare me public.members; tb public.bar_tables;
begin
  select * into tb from public.bar_tables where id = p_id;
  me := public._bar_staff(tb.shop_id, '{owner,manager}');
  if tb.tenant_id <> me.tenant_id then raise exception 'Table not found'; end if;
  if p_action = 'new_qr' then update public.bar_tables set token = encode(extensions.gen_random_bytes(12), 'hex') where id = p_id;
  elsif p_action = 'remove' then
    if exists (select 1 from public.bar_sessions where table_id = p_id and status in ('open','bill')) then raise exception 'Close the open bill on this table first'; end if;
    update public.bar_tables set active = false, name = name || ' (removed ' || to_char(now(), 'DDMonHH24MI') || ')' where id = p_id;
  else raise exception 'Unknown action'; end if;
end $$;

create or replace function public.bar_item_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare me public.members; v uuid; sh uuid := nullif(p->>'shop_id', '')::uuid;
begin
  me := public._bar_staff(sh, '{owner,manager}');
  if btrim(coalesce(p->>'name', '')) = '' then raise exception 'Enter the item name'; end if;
  if (p->>'kind') in ('peg','bottle') and nullif(p->>'product_id', '') is null then raise exception 'Choose the liquor brand'; end if;
  if nullif(p->>'id', '') is null then
    insert into public.bar_items (tenant_id, shop_id, kind, name, category, product_id, ml, price, veg, available, stock, note, sort)
    values (me.tenant_id, sh, p->>'kind', btrim(p->>'name'), coalesce(p->>'category', ''), nullif(p->>'product_id', '')::uuid, nullif(p->>'ml', '')::int, (p->>'price')::numeric,
            coalesce((p->>'veg')::boolean, true), coalesce((p->>'available')::boolean, true), nullif(p->>'stock', '')::int, coalesce(p->>'note', ''), coalesce(nullif(p->>'sort', '')::int, 0)) returning id into v;
  else
    update public.bar_items set shop_id = sh, kind = p->>'kind', name = btrim(p->>'name'), category = coalesce(p->>'category', ''), product_id = nullif(p->>'product_id', '')::uuid,
      ml = nullif(p->>'ml', '')::int, price = (p->>'price')::numeric, veg = coalesce((p->>'veg')::boolean, true), available = coalesce((p->>'available')::boolean, true),
      stock = nullif(p->>'stock', '')::int, note = coalesce(p->>'note', ''), sort = coalesce(nullif(p->>'sort', '')::int, 0)
     where id = (p->>'id')::uuid and tenant_id = me.tenant_id returning id into v;
  end if;
  return v;
end $$;

create or replace function public.bar_item_delete(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me public.members;
begin
  me := public._bar_staff(null, '{owner,manager}');
  delete from public.bar_items where id = p_id and tenant_id = me.tenant_id;
end $$;

create or replace function public.bar_offer_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare me public.members; v uuid; sh uuid := nullif(p->>'shop_id', '')::uuid;
begin
  me := public._bar_staff(sh, '{owner,manager}');
  if btrim(coalesce(p->>'name', '')) = '' then raise exception 'Enter the offer name'; end if;
  if nullif(p->>'id', '') is null then
    insert into public.bar_offers (tenant_id, shop_id, name, kind, applies, pct, days, start_time, end_time, date_from, date_to, banner, active)
    values (me.tenant_id, sh, btrim(p->>'name'), coalesce(p->>'kind', 'happy_hour'), coalesce(p->>'applies', 'liquor'), (p->>'pct')::numeric,
            (case when jsonb_typeof(p->'days') = 'array' and jsonb_array_length(p->'days') > 0 then array(select jsonb_array_elements_text(p->'days')::int) else '{0,1,2,3,4,5,6}'::int[] end), (p->>'start_time')::time, (p->>'end_time')::time,
            nullif(p->>'date_from', '')::date, nullif(p->>'date_to', '')::date, coalesce(p->>'banner', ''), coalesce((p->>'active')::boolean, true)) returning id into v;
  else
    update public.bar_offers set shop_id = sh, name = btrim(p->>'name'), kind = coalesce(p->>'kind', 'happy_hour'), applies = coalesce(p->>'applies', 'liquor'), pct = (p->>'pct')::numeric,
      days = (case when jsonb_typeof(p->'days') = 'array' and jsonb_array_length(p->'days') > 0 then array(select jsonb_array_elements_text(p->'days')::int) else '{0,1,2,3,4,5,6}'::int[] end), start_time = (p->>'start_time')::time, end_time = (p->>'end_time')::time,
      date_from = nullif(p->>'date_from', '')::date, date_to = nullif(p->>'date_to', '')::date, banner = coalesce(p->>'banner', ''), active = coalesce((p->>'active')::boolean, true)
     where id = (p->>'id')::uuid and tenant_id = me.tenant_id returning id into v;
  end if;
  return v;
end $$;

create or replace function public.bar_offer_delete(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me public.members;
begin
  me := public._bar_staff(null, '{owner,manager}');
  delete from public.bar_offers where id = p_id and tenant_id = me.tenant_id;
end $$;

-- staff take an order at the table (goes straight to the bar / kitchen)
create or replace function public.bar_staff_order(p_table uuid, p_items jsonb, p_note text default '') returns int
language plpgsql security definer set search_path = public as $$
declare me public.members; tb public.bar_tables; oid uuid;
begin
  select * into tb from public.bar_tables where id = p_table and active for update;
  if tb.id is null then raise exception 'Table not found'; end if;
  me := public._bar_staff(tb.shop_id);
  if tb.tenant_id <> me.tenant_id then raise exception 'Table not found'; end if;
  oid := public._bar_new_order(tb, p_items, 'staff', me.name, p_note, me.id);
  perform public._bar_stock(oid, 1);
  update public.bar_orders set status = 'accepted' where id = oid;
  if tb.waiter_id is null and me.role = 'waiter' then update public.bar_tables set waiter_id = me.id where id = tb.id; end if;
  return (select no from public.bar_orders where id = oid);
end $$;

create or replace function public.bar_order_move(p_order uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare me public.members; o public.bar_orders;
begin
  select * into o from public.bar_orders where id = p_order for update;
  if o.id is null then raise exception 'Order not found'; end if;
  me := public._bar_staff(o.shop_id);
  if o.tenant_id <> me.tenant_id then raise exception 'Order not found'; end if;
  if p_status not in ('accepted','ready','served','cancelled') then raise exception 'Unknown status'; end if;
  if o.status in ('served','cancelled') and p_status <> 'cancelled' then raise exception 'This order is already %', o.status; end if;
  if p_status = 'cancelled' then
    if o.status = 'cancelled' then return; end if;
    if o.status <> 'new' and me.role = 'waiter' then raise exception 'Only the manager can cancel an order the bar has started'; end if;
    if o.status <> 'new' then perform public._bar_stock(p_order, -1); end if;
  elsif o.status = 'new' then
    perform public._bar_stock(p_order, 1);
  end if;
  update public.bar_orders set status = p_status, member_id = me.id, updated_at = now() where id = p_order;
  perform public._bar_totals(o.session_id);
  if p_status = 'cancelled' then perform public._audit(me.tenant_id, 'Bar order cancelled', 'Order #' || o.no); end if;
end $$;

create or replace function public.bar_assign_waiter(p_table uuid, p_member uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me public.members; tb public.bar_tables;
begin
  select * into tb from public.bar_tables where id = p_table;
  me := public._bar_staff(tb.shop_id, '{owner,manager}');
  if tb.tenant_id <> me.tenant_id then raise exception 'Table not found'; end if;
  if p_member is not null and not exists (select 1 from public.members where id = p_member and tenant_id = me.tenant_id and active) then raise exception 'Staff not found'; end if;
  update public.bar_tables set waiter_id = p_member where id = p_table;
  update public.bar_sessions set waiter_id = p_member where table_id = p_table and status in ('open','bill');
end $$;

create or replace function public.bar_session_action(p_session uuid, p_action text, p_value numeric default null) returns public.bar_sessions
language plpgsql security definer set search_path = public as $$
declare me public.members; s public.bar_sessions;
begin
  select * into s from public.bar_sessions where id = p_session for update;
  if s.id is null then raise exception 'Bill not found'; end if;
  me := public._bar_staff(s.shop_id);
  if s.tenant_id <> me.tenant_id then raise exception 'Bill not found'; end if;
  if p_action = 'bill' then
    if s.status = 'open' then update public.bar_sessions set status = 'bill' where id = s.id; update public.bar_tables set status = 'bill' where id = s.table_id; end if;
  elsif p_action = 'reopen' then
    if s.status = 'bill' then update public.bar_sessions set status = 'open' where id = s.id; update public.bar_tables set status = 'occupied' where id = s.table_id; end if;
  elsif p_action = 'discount' then
    if me.role not in ('owner','manager') then raise exception 'Only the manager can give a discount'; end if;
    if s.status not in ('open','bill') then raise exception 'This bill is closed'; end if;
    update public.bar_sessions set discount = greatest(coalesce(p_value, 0), 0) where id = s.id;
    perform public._audit(me.tenant_id, 'Bar discount', '₹' || coalesce(p_value, 0));
  elsif p_action = 'split' then
    update public.bar_sessions set split_n = greatest(1, least(coalesce(p_value, 1)::int, 30)) where id = s.id;
  elsif p_action = 'guests' then
    update public.bar_sessions set guests = greatest(0, least(coalesce(p_value, 0)::int, 99)) where id = s.id;
  elsif p_action = 'close' then
    if s.status not in ('open','bill') then raise exception 'This bill is already closed'; end if;
    s := public._bar_totals(s.id);
    if exists (select 1 from public.bar_orders where session_id = s.id and status in ('new','accepted','ready')) then raise exception 'Some orders are not served yet — serve or cancel them first'; end if;
    if s.paid + 0.5 < s.total and me.role not in ('owner','manager') then raise exception 'Only ₹% of ₹% is paid', s.paid, s.total; end if;
    update public.bar_sessions set status = case when s.total = 0 and s.paid = 0 then 'void' else 'paid' end, closed_at = now(), closed_by = me.id where id = s.id;
    update public.bar_tables set status = 'cleaning' where id = s.table_id;
    insert into public.hk_tasks (tenant_id, shop_id, title, table_id, area) select s.tenant_id, s.shop_id, 'Clean ' || t.name, t.id, t.area from public.bar_tables t where t.id = s.table_id;
    update public.bar_calls set done = true where table_id = s.table_id and not done;
    if s.paid + 0.5 < s.total then perform public._audit(me.tenant_id, 'Bar bill closed short', '₹' || s.paid || ' of ₹' || s.total); end if;
  else raise exception 'Unknown action'; end if;
  return public._bar_totals(s.id);
end $$;

create or replace function public.bar_payment(p_session uuid, p_payment uuid, p_action text, p_amount numeric default null, p_mode text default 'Cash', p_payer text default '', p_ref text default '') returns void
language plpgsql security definer set search_path = public as $$
declare me public.members; s public.bar_sessions;
begin
  if p_payment is not null then select * into s from public.bar_sessions where id = (select session_id from public.bar_payments where id = p_payment);
  else select * into s from public.bar_sessions where id = p_session; end if;
  if s.id is null then raise exception 'Bill not found'; end if;
  me := public._bar_staff(s.shop_id);
  if s.tenant_id <> me.tenant_id then raise exception 'Bill not found'; end if;
  if p_action = 'add' then
    if s.status not in ('open','bill') then raise exception 'This bill is closed'; end if;
    if coalesce(p_amount, 0) <= 0 then raise exception 'Enter the amount'; end if;
    if p_mode not in ('Cash','UPI','Card') then raise exception 'Bad payment mode'; end if;
    insert into public.bar_payments (tenant_id, shop_id, session_id, amount, mode, payer, ref, status, member_id) values (s.tenant_id, s.shop_id, s.id, round(p_amount, 2), p_mode, left(coalesce(p_payer, ''), 40), left(coalesce(p_ref, ''), 40), 'confirmed', me.id);
  elsif p_action in ('confirm','reject') then
    update public.bar_payments set status = case p_action when 'confirm' then 'confirmed' else 'rejected' end, member_id = me.id where id = p_payment and status = 'claimed';
  elsif p_action = 'delete' then
    if me.role not in ('owner','manager') then raise exception 'Only the manager can remove a payment'; end if;
    if s.status not in ('open','bill') then raise exception 'This bill is closed'; end if;
    delete from public.bar_payments where id = p_payment;
  else raise exception 'Unknown action'; end if;
  perform public._bar_totals(s.id);
end $$;

create or replace function public.bar_call_done(p_call uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me public.members; c public.bar_calls;
begin
  select * into c from public.bar_calls where id = p_call;
  me := public._bar_staff(c.shop_id);
  update public.bar_calls set done = true where id = p_call and tenant_id = me.tenant_id;
end $$;

-- ---------- housekeeping ----------
create or replace function public.hk_task_save(p_id uuid, p_shop uuid, p_title text, p_area text, p_table uuid, p_repeat text, p_assigned uuid, p_note text default '') returns uuid
language plpgsql security definer set search_path = public as $$
declare me public.members; v uuid;
begin
  me := public._bar_staff(p_shop, '{owner,manager}');
  if btrim(coalesce(p_title, '')) = '' then raise exception 'Enter the task'; end if;
  if p_id is null then
    insert into public.hk_tasks (tenant_id, shop_id, title, area, table_id, repeat, assigned_to, note) values (me.tenant_id, p_shop, btrim(p_title), coalesce(p_area, ''), p_table, coalesce(p_repeat, 'once'), p_assigned, coalesce(p_note, '')) returning id into v;
  else
    update public.hk_tasks set title = btrim(p_title), area = coalesce(p_area, ''), table_id = p_table, repeat = coalesce(p_repeat, 'once'), assigned_to = p_assigned, note = coalesce(p_note, '')
     where id = p_id and tenant_id = me.tenant_id returning id into v;
  end if;
  return v;
end $$;

create or replace function public.hk_task_action(p_id uuid, p_action text) returns void
language plpgsql security definer set search_path = public as $$
declare me public.members; k public.hk_tasks; today date := ((now() at time zone 'Asia/Kolkata') - interval '5 hours')::date;
begin
  select * into k from public.hk_tasks where id = p_id;
  if k.id is null then raise exception 'Task not found'; end if;
  me := public._bar_staff(k.shop_id, '{owner,manager,waiter,housekeeping}');
  if k.tenant_id <> me.tenant_id then raise exception 'Task not found'; end if;
  if p_action = 'done' then
    update public.hk_tasks set status = 'done', done_at = now(), done_by = me.id where id = p_id;
    if k.table_id is not null and k.repeat = 'once' then
      update public.bar_tables t set status = 'free' where t.id = k.table_id and t.status = 'cleaning'
        and not exists (select 1 from public.bar_sessions s where s.table_id = t.id and s.status in ('open','bill'));
    end if;
    -- repeating checklists come back the next business day
    if k.repeat <> 'once' then
      insert into public.hk_tasks (tenant_id, shop_id, title, area, table_id, repeat, assigned_to, note, day)
      select k.tenant_id, k.shop_id, k.title, k.area, k.table_id, k.repeat, k.assigned_to, k.note, greatest(k.day, today) + 1
       where not exists (select 1 from public.hk_tasks x where x.shop_id = k.shop_id and x.title = k.title and x.repeat = k.repeat and x.day = greatest(k.day, today) + 1);
    end if;
  elsif p_action = 'undo' then update public.hk_tasks set status = 'pending', done_at = null, done_by = null where id = p_id;
  elsif p_action = 'delete' then
    if me.role not in ('owner','manager') then raise exception 'Not allowed'; end if;
    delete from public.hk_tasks where id = p_id;
  else raise exception 'Unknown action'; end if;
end $$;

-- grants: guests (anon) only get the guest functions
do $$ declare f text; begin
  foreach f in array array['admin_set_modules(uuid, text[])','bar_save_settings(uuid, jsonb)','bar_table_save(uuid, uuid, text, int, text, int)','bar_table_admin(uuid, text)',
    'bar_item_save(jsonb)','bar_item_delete(uuid)','bar_offer_save(jsonb)','bar_offer_delete(uuid)','bar_staff_order(uuid, jsonb, text)','bar_order_move(uuid, text)',
    'bar_assign_waiter(uuid, uuid)','bar_session_action(uuid, text, numeric)','bar_payment(uuid, uuid, text, numeric, text, text, text)','bar_call_done(uuid)',
    'hk_task_save(uuid, uuid, text, text, uuid, text, uuid, text)','hk_task_action(uuid, text)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['bar_guest_view(text)','bar_guest_order(text, jsonb, text, text)','bar_guest_call(text, text)','bar_guest_split(text, int)','bar_guest_pay(text, numeric, text, text)',
    'bar_guest_review(text, int, int, int, int, text, text)'] loop
    execute format('revoke execute on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
  foreach f in array array['_bar_staff(uuid, text[])','_bar_offer(uuid, uuid, text)','_bar_totals(uuid)','_bar_stock(uuid, int)','_bar_new_order(public.bar_tables, jsonb, text, text, text, uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;

-- >>> 20261212000023_bar_control.sql
-- =========================================================
-- MuneemX Bar — batch 1: stop leakage
--   counters + main store + issue / return slips (pegs and bottles come out of the counter)
--   night count per counter with spillage allowance and closing accuracy (open bottles by ml or weight)
--   owner code (6 digits, changes every minute) for cancels, discounts, short closes, count shortfalls
--   leakage log + approvals register, shift hand-over cash count, tips, fuller tax on bills
-- =========================================================
create table if not exists public.bar_counters (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null, active boolean not null default true, created_at timestamptz not null default now(),
  unique (shop_id, name));
alter table public.bar_tables add column if not exists counter_id uuid references public.bar_counters(id) on delete set null;
create table if not exists public.bar_counter_stock (
  counter_id uuid not null references public.bar_counters(id) on delete cascade,
  product_id uuid not null references public.products(id),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  sealed int not null default 0, open_ml int not null default 0,
  primary key (counter_id, product_id));
create table if not exists public.bar_slips (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  counter_id uuid not null references public.bar_counters(id) on delete cascade,
  kind text not null check (kind in ('issue','return','auto')),
  lines jsonb not null default '[]'::jsonb, note text not null default '',
  member_id uuid references public.members(id) on delete set null, ts timestamptz not null default now());
create table if not exists public.bar_counts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  counter_id uuid not null references public.bar_counters(id) on delete cascade,
  lines jsonb not null default '[]'::jsonb,
  poured_ml int not null default 0, short_ml int not null default 0, allow_ml int not null default 0, accuracy numeric(6,2) not null default 100,
  member_id uuid references public.members(id) on delete set null, ts timestamptz not null default now());
create table if not exists public.bar_weights (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  product_id uuid not null references public.products(id),
  empty_g int not null check (empty_g > 0), full_g int not null,
  primary key (tenant_id, product_id), check (full_g > empty_g));
create table if not exists public.bar_shifts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  from_member uuid references public.members(id) on delete set null, to_member uuid references public.members(id) on delete set null,
  since timestamptz not null, expected numeric(12,2) not null, counted numeric(12,2) not null, diff numeric(12,2) not null,
  note text not null default '', ts timestamptz not null default now());
create table if not exists public.bar_log (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  shop_id uuid references public.shops(id) on delete cascade,
  kind text not null, amount numeric(12,2) not null default 0, detail text not null default '',
  member_id uuid references public.members(id) on delete set null, by_code boolean not null default false, ts timestamptz not null default now());
create index if not exists bar_log_shop_ts on public.bar_log (shop_id, ts desc);
create table if not exists public.owner_codes (tenant_id uuid primary key references public.tenants(id) on delete cascade, secret text not null default encode(extensions.gen_random_bytes(20), 'hex'));
alter table public.bar_payments add column if not exists tip numeric(10,2) not null default 0;
alter table public.bar_sessions add column if not exists tip numeric(12,2) not null default 0;
alter table public.bar_sessions add column if not exists svc_tax numeric(12,2) not null default 0;

do $$ declare t text; begin
  foreach t in array array['bar_counters','bar_counter_stock','bar_slips','bar_counts','bar_weights','bar_shifts','bar_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (tenant_id = public.my_tenant())', t || '_read', t);
  end loop;
end $$;
alter table public.owner_codes enable row level security;   -- no read policy: only through owner_code_secret()

-- ---------- owner code ----------
create or replace function public._owner_code(p_secret text, p_step bigint) returns text
language sql immutable set search_path = public, extensions as $$
  select lpad(((('x' || lpad(substr(encode(extensions.hmac(p_step::text, p_secret, 'sha256'), 'hex'), 1, 8), 16, '0'))::bit(64)::bigint) % 1000000)::text, 6, '0')
$$;
create or replace function public.owner_code_secret() returns text
language plpgsql security definer set search_path = public, extensions as $$
declare me public.members; v text;
begin
  me := public._require_member();
  if me.role <> 'owner' then raise exception 'Only the owner sees the owner code'; end if;
  insert into public.owner_codes (tenant_id) values (me.tenant_id) on conflict do nothing;
  select secret into v from public.owner_codes where tenant_id = me.tenant_id;
  return v;
end $$;
-- the owner does it himself, or anyone with the current owner code; every use is written in the approvals register
create or replace function public._need_owner(me public.members, p_code text, p_action text, p_detail text, p_shop uuid, p_amount numeric default 0) returns void
language plpgsql security definer set search_path = public as $$
declare sec text; st bigint := floor(extract(epoch from now()) / 60);
begin
  if me.role = 'owner' then
    insert into public.bar_log (tenant_id, shop_id, kind, amount, detail, member_id, by_code) values (me.tenant_id, p_shop, p_action, coalesce(p_amount, 0), coalesce(p_detail, ''), me.id, false);
    return;
  end if;
  if coalesce(p_code, '') = '' then raise exception 'Owner code needed for this'; end if;
  select secret into sec from public.owner_codes where tenant_id = me.tenant_id;
  if sec is null or p_code not in (public._owner_code(sec, st), public._owner_code(sec, st - 1), public._owner_code(sec, st + 1)) then raise exception 'Wrong or old owner code — ask the owner for the code on his phone'; end if;
  insert into public.bar_log (tenant_id, shop_id, kind, amount, detail, member_id, by_code) values (me.tenant_id, p_shop, p_action, coalesce(p_amount, 0), coalesce(p_detail, ''), me.id, true);
end $$;

-- ---------- counters & slips ----------
create or replace function public._bar_counter(p_shop uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; t uuid;
begin
  select id into v from public.bar_counters where shop_id = p_shop and active order by created_at limit 1;
  if v is null then
    select tenant_id into t from public.shops where id = p_shop;
    insert into public.bar_counters (tenant_id, shop_id, name) values (t, p_shop, 'Main bar') on conflict (shop_id, name) do update set active = true returning id into v;
  end if;
  return v;
end $$;

create or replace function public.bar_counter_save(p_id uuid, p_shop uuid, p_name text, p_active boolean default true) returns uuid
language plpgsql security definer set search_path = public as $$
declare me public.members; v uuid;
begin
  me := public._bar_staff(p_shop, '{owner,manager}');
  if btrim(coalesce(p_name, '')) = '' then raise exception 'Enter the counter name'; end if;
  if p_id is null then insert into public.bar_counters (tenant_id, shop_id, name) values (me.tenant_id, p_shop, btrim(p_name)) returning id into v;
  else update public.bar_counters set name = btrim(p_name), active = coalesce(p_active, true) where id = p_id and tenant_id = me.tenant_id returning id into v; end if;
  return v;
exception when unique_violation then raise exception 'A counter with this name already exists';
end $$;

create or replace function public.bar_table_counter(p_table uuid, p_counter uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me public.members; tb public.bar_tables;
begin
  select * into tb from public.bar_tables where id = p_table;
  me := public._bar_staff(tb.shop_id, '{owner,manager}');
  if p_counter is not null and not exists (select 1 from public.bar_counters where id = p_counter and shop_id = tb.shop_id) then raise exception 'Counter not found'; end if;
  update public.bar_tables set counter_id = p_counter where id = p_table and tenant_id = me.tenant_id;
end $$;

-- move sealed bottles: main store (shop stock) → counter (issue), or back (return); 'auto' = done by the system when the bar keeps no main store
create or replace function public._bar_slip(p_tenant uuid, p_shop uuid, p_counter uuid, p_kind text, p_lines jsonb, p_note text, p_member uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare ln jsonb; q int; p public.products; have int; cn text; v uuid; sg int := case when p_kind = 'return' then -1 else 1 end;
begin
  select name into cn from public.bar_counters where id = p_counter and shop_id = p_shop;
  if cn is null then raise exception 'Counter not found'; end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then raise exception 'Add at least one bottle'; end if;
  for ln in select * from jsonb_array_elements(p_lines) loop
    q := (ln->>'qty')::int; if q is null or q <= 0 then raise exception 'Bad quantity'; end if;
    select * into p from public.products where id = (ln->>'product_id')::uuid and (tenant_id is null or tenant_id = p_tenant);
    if p.id is null then raise exception 'Product not found'; end if;
    insert into public.bar_counter_stock (counter_id, product_id, tenant_id) values (p_counter, p.id, p_tenant) on conflict do nothing;
    if sg > 0 then
      select coalesce(qty, 0) into have from public.stock where shop_id = p_shop and product_id = p.id for update;
      if coalesce(have, 0) < q then raise exception 'Main store has only % of % %', coalesce(have, 0), p.brand, p.pack; end if;
    else
      select sealed into have from public.bar_counter_stock where counter_id = p_counter and product_id = p.id for update;
      if coalesce(have, 0) < q then raise exception '% has only % sealed % %', cn, coalesce(have, 0), p.brand, p.pack; end if;
    end if;
    insert into public.stock (shop_id, product_id, tenant_id, qty) values (p_shop, p.id, p_tenant, -sg * q) on conflict (shop_id, product_id) do update set qty = public.stock.qty - sg * q;
    update public.bar_counter_stock set sealed = sealed + sg * q where counter_id = p_counter and product_id = p.id;
    insert into public.stock_moves (tenant_id, shop_id, product_id, qty, type, ref, party, member_id)
      values (p_tenant, p_shop, p.id, -sg * q, 'adjust', case p_kind when 'return' then 'Bar return slip' when 'auto' then 'Bar issue (auto)' else 'Bar issue slip' end, cn, p_member);
  end loop;
  insert into public.bar_slips (tenant_id, shop_id, counter_id, kind, lines, note, member_id) values (p_tenant, p_shop, p_counter, p_kind, p_lines, coalesce(p_note, ''), p_member) returning id into v;
  return v;
end $$;

create or replace function public.bar_slip(p_shop uuid, p_counter uuid, p_kind text, p_lines jsonb, p_note text default '') returns uuid
language plpgsql security definer set search_path = public as $$
declare me public.members;
begin
  me := public._bar_staff(p_shop, '{owner,manager}');
  if p_kind not in ('issue','return') then raise exception 'Unknown slip'; end if;
  return public._bar_slip(me.tenant_id, p_shop, p_counter, p_kind, p_lines, p_note, me.id);
end $$;

-- ---------- stock out of the counter (replaces the batch-0 version) ----------
create or replace function public._bar_stock(p_order uuid, p_sgn int) returns void
language plpgsql security definer set search_path = public as $$
declare o public.bar_orders; i record; need int; sz int; cs public.bar_counter_stock; bottles int; cnt uuid; cfg jsonb; nostore boolean; short int;
begin
  select * into o from public.bar_orders where id = p_order;
  select coalesce(t.counter_id, public._bar_counter(o.shop_id)) into cnt from public.bar_tables t where t.id = o.table_id;
  select bar into cfg from public.shops where id = o.shop_id;
  nostore := coalesce((cfg->>'no_store')::boolean, true);
  for i in select * from public.bar_order_items where order_id = p_order loop
    if i.kind in ('peg','bottle') and i.product_id is not null then
      insert into public.bar_counter_stock (counter_id, product_id, tenant_id) values (cnt, i.product_id, o.tenant_id) on conflict do nothing;
      select * into cs from public.bar_counter_stock where counter_id = cnt and product_id = i.product_id for update;
      select coalesce(nullif(p.size_ml, 0), 750) into sz from public.products p where p.id = i.product_id;
      if i.kind = 'bottle' then bottles := i.qty; need := 0;
      else need := i.qty * coalesce(i.ml, 30); bottles := case when p_sgn > 0 and cs.open_ml < need then ceil((need - cs.open_ml)::numeric / greatest(sz, 1))::int else 0 end; end if;
      if p_sgn > 0 then
        if cs.sealed < bottles then
          short := bottles - cs.sealed;
          if not nostore then raise exception 'Counter has no sealed % left — issue bottles from the main store first', i.name; end if;
          perform public._bar_slip(o.tenant_id, o.shop_id, cnt, 'auto', jsonb_build_array(jsonb_build_object('product_id', i.product_id, 'qty', short)), 'For order #' || o.no, null);
          select * into cs from public.bar_counter_stock where counter_id = cnt and product_id = i.product_id for update;
        end if;
        if i.kind = 'bottle' then update public.bar_counter_stock set sealed = sealed - bottles where counter_id = cnt and product_id = i.product_id;
        else update public.bar_counter_stock set sealed = sealed - bottles, open_ml = open_ml + bottles * sz - need where counter_id = cnt and product_id = i.product_id; end if;
      else
        if i.kind = 'bottle' then update public.bar_counter_stock set sealed = sealed + i.qty where counter_id = cnt and product_id = i.product_id;
        else update public.bar_counter_stock set open_ml = open_ml + need where counter_id = cnt and product_id = i.product_id; end if;
      end if;
    elsif i.item_id is not null then
      update public.bar_items set stock = greatest(stock - p_sgn * i.qty, 0) where id = i.item_id and stock is not null;
      if p_sgn > 0 then update public.bar_items set available = false where id = i.item_id and stock = 0; end if;
    end if;
  end loop;
end $$;

-- ---------- bill totals (VAT on liquor, GST on food, GST on service charge, prices with tax inside, tips) ----------
create or replace function public._bar_totals(p_session uuid) returns public.bar_sessions
language plpgsql security definer set search_path = public as $$
declare s public.bar_sessions; cfg jsonb; liq numeric; fd numeric; ln numeric; fn numeric; tx numeric; sv numeric; svt numeric; incl boolean; vat numeric; gst numeric; base numeric;
begin
  select * into s from public.bar_sessions where id = p_session for update;
  select bar into cfg from public.shops where id = s.shop_id;
  select coalesce(sum(i.qty * i.price) filter (where i.kind in ('peg','bottle')), 0), coalesce(sum(i.qty * i.price) filter (where i.kind not in ('peg','bottle')), 0)
    into liq, fd from public.bar_order_items i join public.bar_orders o on o.id = i.order_id where o.session_id = p_session and o.status <> 'cancelled';
  ln := greatest(liq - least(s.discount, liq), 0); fn := greatest(fd - greatest(s.discount - liq, 0), 0);
  incl := coalesce((cfg->>'prices_incl_tax')::boolean, false); vat := coalesce((cfg->>'liquor_tax_pct')::numeric, 0); gst := coalesce((cfg->>'food_tax_pct')::numeric, 0);
  if incl then tx := round(ln - ln / (1 + vat / 100) + fn - fn / (1 + gst / 100), 2); base := ln + fn;
  else tx := round(ln * vat / 100 + fn * gst / 100, 2); base := ln + fn + tx; end if;
  sv := round((ln + fn) * coalesce((cfg->>'service_pct')::numeric, 0) / 100, 2);
  svt := round(sv * coalesce((cfg->>'service_gst_pct')::numeric, 0) / 100, 2);
  update public.bar_sessions set liquor = liq, food = fd, service = sv, svc_tax = svt, tax = tx, total = round(base + sv + svt),
    paid = (select coalesce(sum(amount), 0) from public.bar_payments where session_id = p_session and status = 'confirmed'),
    tip = (select coalesce(sum(tip), 0) from public.bar_payments where session_id = p_session and status = 'confirmed')
   where id = p_session returning * into s;
  return s;
end $$;

-- ---------- owner-code versions of the sensitive actions ----------
drop function if exists public.bar_order_move(uuid, text);
create or replace function public.bar_order_move(p_order uuid, p_status text, p_code text default null) returns void
language plpgsql security definer set search_path = public as $$
declare me public.members; o public.bar_orders; amt numeric;
begin
  select * into o from public.bar_orders where id = p_order for update;
  if o.id is null then raise exception 'Order not found'; end if;
  me := public._bar_staff(o.shop_id);
  if o.tenant_id <> me.tenant_id then raise exception 'Order not found'; end if;
  if p_status not in ('accepted','ready','served','cancelled') then raise exception 'Unknown status'; end if;
  if o.status in ('served','cancelled') and p_status <> 'cancelled' then raise exception 'This order is already %', o.status; end if;
  if p_status = 'cancelled' then
    if o.status = 'cancelled' then return; end if;
    if o.status <> 'new' then
      select coalesce(sum(qty * price), 0) into amt from public.bar_order_items where order_id = p_order;
      perform public._need_owner(me, p_code, 'cancel', 'Order #' || o.no || ' (' || o.status || ') · ' || (select name from public.bar_tables where id = o.table_id), o.shop_id, amt);
      perform public._bar_stock(p_order, -1);
    end if;
  elsif o.status = 'new' then
    perform public._bar_stock(p_order, 1);
  end if;
  update public.bar_orders set status = p_status, member_id = me.id, updated_at = now() where id = p_order;
  perform public._bar_totals(o.session_id);
end $$;

drop function if exists public.bar_session_action(uuid, text, numeric);
create or replace function public.bar_session_action(p_session uuid, p_action text, p_value numeric default null, p_code text default null) returns public.bar_sessions
language plpgsql security definer set search_path = public as $$
declare me public.members; s public.bar_sessions; tn text;
begin
  select * into s from public.bar_sessions where id = p_session for update;
  if s.id is null then raise exception 'Bill not found'; end if;
  me := public._bar_staff(s.shop_id);
  if s.tenant_id <> me.tenant_id then raise exception 'Bill not found'; end if;
  select name into tn from public.bar_tables where id = s.table_id;
  if p_action = 'bill' then
    if s.status = 'open' then update public.bar_sessions set status = 'bill' where id = s.id; update public.bar_tables set status = 'bill' where id = s.table_id; end if;
  elsif p_action = 'reopen' then
    if s.status = 'bill' then update public.bar_sessions set status = 'open' where id = s.id; update public.bar_tables set status = 'occupied' where id = s.table_id; end if;
  elsif p_action = 'discount' then
    if s.status not in ('open','bill') then raise exception 'This bill is closed'; end if;
    if coalesce(p_value, 0) > 0 then perform public._need_owner(me, p_code, 'discount', 'Table ' || tn, s.shop_id, p_value); end if;
    update public.bar_sessions set discount = greatest(coalesce(p_value, 0), 0) where id = s.id;
  elsif p_action = 'split' then
    update public.bar_sessions set split_n = greatest(1, least(coalesce(p_value, 1)::int, 30)) where id = s.id;
  elsif p_action = 'guests' then
    update public.bar_sessions set guests = greatest(0, least(coalesce(p_value, 0)::int, 99)) where id = s.id;
  elsif p_action = 'close' then
    if s.status not in ('open','bill') then raise exception 'This bill is already closed'; end if;
    s := public._bar_totals(s.id);
    if exists (select 1 from public.bar_orders where session_id = s.id and status in ('new','accepted','ready')) then raise exception 'Some orders are not served yet — serve or cancel them first'; end if;
    if s.paid + 0.5 < s.total then perform public._need_owner(me, p_code, 'short_close', 'Table ' || tn || ' · paid ₹' || s.paid || ' of ₹' || s.total, s.shop_id, s.total - s.paid); end if;
    update public.bar_sessions set status = case when s.total = 0 and s.paid = 0 then 'void' else 'paid' end, closed_at = now(), closed_by = me.id where id = s.id;
    update public.bar_tables set status = 'cleaning' where id = s.table_id;
    insert into public.hk_tasks (tenant_id, shop_id, title, table_id, area) select s.tenant_id, s.shop_id, 'Clean ' || t.name, t.id, t.area from public.bar_tables t where t.id = s.table_id;
    update public.bar_calls set done = true where table_id = s.table_id and not done;
  else raise exception 'Unknown action'; end if;
  return public._bar_totals(s.id);
end $$;

drop function if exists public.bar_payment(uuid, uuid, text, numeric, text, text, text);
create or replace function public.bar_payment(p_session uuid, p_payment uuid, p_action text, p_amount numeric default null, p_mode text default 'Cash', p_payer text default '', p_ref text default '', p_tip numeric default 0, p_code text default null) returns void
language plpgsql security definer set search_path = public as $$
declare me public.members; s public.bar_sessions; pm public.bar_payments;
begin
  if p_payment is not null then select * into pm from public.bar_payments where id = p_payment; select * into s from public.bar_sessions where id = pm.session_id;
  else select * into s from public.bar_sessions where id = p_session; end if;
  if s.id is null then raise exception 'Bill not found'; end if;
  me := public._bar_staff(s.shop_id);
  if s.tenant_id <> me.tenant_id then raise exception 'Bill not found'; end if;
  if p_action = 'add' then
    if s.status not in ('open','bill') then raise exception 'This bill is closed'; end if;
    if coalesce(p_amount, 0) <= 0 then raise exception 'Enter the amount'; end if;
    if p_mode not in ('Cash','UPI','Card') then raise exception 'Bad payment mode'; end if;
    insert into public.bar_payments (tenant_id, shop_id, session_id, amount, mode, payer, ref, status, member_id, tip)
    values (s.tenant_id, s.shop_id, s.id, round(p_amount, 2), p_mode, left(coalesce(p_payer, ''), 40), left(coalesce(p_ref, ''), 40), 'confirmed', me.id, greatest(round(coalesce(p_tip, 0), 2), 0));
  elsif p_action in ('confirm','reject') then
    update public.bar_payments set status = case p_action when 'confirm' then 'confirmed' else 'rejected' end, member_id = me.id where id = p_payment and status = 'claimed';
  elsif p_action = 'delete' then
    if s.status not in ('open','bill') then raise exception 'This bill is closed'; end if;
    perform public._need_owner(me, p_code, 'payment_removed', pm.mode || ' ₹' || pm.amount || ' · ' || coalesce(pm.payer, ''), s.shop_id, pm.amount);
    delete from public.bar_payments where id = p_payment;
  else raise exception 'Unknown action'; end if;
  perform public._bar_totals(s.id);
end $$;

-- ---------- night count ----------
create or replace function public.bar_night_count(p_counter uuid, p_lines jsonb, p_code text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me public.members; c public.bar_counters; cfg jsonb; ln jsonb; cs public.bar_counter_stock; sz int; sysml int; cntml int; out jsonb := '[]'::jsonb;
  since timestamptz; poured int; short int := 0; allow int; excess int; acc numeric; v uuid;
begin
  select * into c from public.bar_counters where id = p_counter;
  if c.id is null then raise exception 'Counter not found'; end if;
  me := public._bar_staff(c.shop_id, '{owner,manager}');
  select bar into cfg from public.shops where id = c.shop_id;
  select max(ts) into since from public.bar_counts where counter_id = p_counter;
  since := coalesce(since, now() - interval '1 day');
  select coalesce(sum(i.qty * coalesce(i.ml, 30)), 0) into poured from public.bar_order_items i join public.bar_orders o on o.id = i.order_id join public.bar_tables t on t.id = o.table_id
    where i.kind = 'peg' and o.status in ('accepted','ready','served') and o.updated_at >= since and coalesce(t.counter_id, public._bar_counter(c.shop_id)) = p_counter;
  for ln in select * from jsonb_array_elements(p_lines) loop
    insert into public.bar_counter_stock (counter_id, product_id, tenant_id) values (p_counter, (ln->>'product_id')::uuid, c.tenant_id) on conflict do nothing;
    select * into cs from public.bar_counter_stock where counter_id = p_counter and product_id = (ln->>'product_id')::uuid for update;
    select coalesce(nullif(size_ml, 0), 750) into sz from public.products where id = cs.product_id;
    sysml := cs.sealed * sz + cs.open_ml; cntml := coalesce((ln->>'sealed')::int, 0) * sz + coalesce((ln->>'open_ml')::int, 0);
    if cntml < sysml then short := short + (sysml - cntml); end if;
    out := out || jsonb_build_object('product_id', cs.product_id, 'sys_sealed', cs.sealed, 'sys_ml', cs.open_ml, 'sealed', coalesce((ln->>'sealed')::int, 0), 'open_ml', coalesce((ln->>'open_ml')::int, 0), 'diff_ml', cntml - sysml);
  end loop;
  allow := round(poured * coalesce((cfg->>'spill_pct')::numeric, 2) / 100);
  excess := greatest(short - allow, 0);
  acc := case when poured > 0 then greatest(0, round(100 - excess * 100.0 / poured, 2)) else case when excess > 0 then 0 else 100 end end;
  if excess > 0 then perform public._need_owner(me, p_code, 'count_short', c.name || ' · ' || excess || ' ml short beyond spillage', c.shop_id, excess); end if;
  for ln in select * from jsonb_array_elements(p_lines) loop
    update public.bar_counter_stock set sealed = greatest(coalesce((ln->>'sealed')::int, 0), 0), open_ml = greatest(coalesce((ln->>'open_ml')::int, 0), 0) where counter_id = p_counter and product_id = (ln->>'product_id')::uuid;
  end loop;
  insert into public.bar_counts (tenant_id, shop_id, counter_id, lines, poured_ml, short_ml, allow_ml, accuracy, member_id)
  values (c.tenant_id, c.shop_id, p_counter, out, poured, short, allow, acc, me.id) returning id into v;
  return jsonb_build_object('id', v, 'poured', poured, 'short', short, 'allow', allow, 'accuracy', acc);
end $$;

create or replace function public.bar_weight_save(p_product uuid, p_empty int, p_full int) returns void
language plpgsql security definer set search_path = public as $$
declare me public.members;
begin
  me := public._bar_staff(null, '{owner,manager}');
  insert into public.bar_weights (tenant_id, product_id, empty_g, full_g) values (me.tenant_id, p_product, p_empty, p_full)
  on conflict (tenant_id, product_id) do update set empty_g = excluded.empty_g, full_g = excluded.full_g;
end $$;

-- ---------- shift hand-over ----------
create or replace function public.bar_shift_expected(p_shop uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me public.members; since timestamptz; cash numeric; tips numeric; flt numeric;
begin
  me := public._bar_staff(p_shop);
  select max(ts) into since from public.bar_shifts where shop_id = p_shop;
  since := coalesce(since, ((((now() at time zone 'Asia/Kolkata') - interval '5 hours')::date)::timestamp + interval '5 hours') at time zone 'Asia/Kolkata');
  select coalesce(sum(amount), 0), coalesce(sum(tip), 0) into cash, tips from public.bar_payments where shop_id = p_shop and mode = 'Cash' and status = 'confirmed' and created_at >= since;
  select coalesce((bar->>'cash_float')::numeric, 0) into flt from public.shops where id = p_shop;
  return jsonb_build_object('since', since, 'cash', cash, 'tips', tips, 'float', flt, 'expected', cash + tips + flt);
end $$;

create or replace function public.bar_shift_handover(p_shop uuid, p_counted numeric, p_to uuid, p_note text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare me public.members; e jsonb; d numeric;
begin
  me := public._bar_staff(p_shop);
  e := public.bar_shift_expected(p_shop);
  d := round(coalesce(p_counted, 0) - (e->>'expected')::numeric, 2);
  insert into public.bar_shifts (tenant_id, shop_id, from_member, to_member, since, expected, counted, diff, note)
  values (me.tenant_id, p_shop, me.id, p_to, (e->>'since')::timestamptz, (e->>'expected')::numeric, coalesce(p_counted, 0), d, coalesce(p_note, ''));
  if d < -0.5 then insert into public.bar_log (tenant_id, shop_id, kind, amount, detail, member_id) values (me.tenant_id, p_shop, 'shift_short', -d, 'Hand-over by ' || me.name, me.id); end if;
  return e || jsonb_build_object('counted', p_counted, 'diff', d);
end $$;

-- reprints and other events for the leakage report
create or replace function public.bar_log_event(p_shop uuid, p_kind text, p_detail text, p_amount numeric default 0) returns void
language plpgsql security definer set search_path = public as $$
declare me public.members;
begin
  me := public._bar_staff(p_shop);
  if p_kind not in ('reprint','prebill') then raise exception 'Unknown event'; end if;
  insert into public.bar_log (tenant_id, shop_id, kind, amount, detail, member_id) values (me.tenant_id, p_shop, p_kind, coalesce(p_amount, 0), left(coalesce(p_detail, ''), 200), me.id);
end $$;

do $$ declare f text; begin
  foreach f in array array['owner_code_secret()','bar_counter_save(uuid, uuid, text, boolean)','bar_table_counter(uuid, uuid)','bar_slip(uuid, uuid, text, jsonb, text)',
    'bar_order_move(uuid, text, text)','bar_session_action(uuid, text, numeric, text)','bar_payment(uuid, uuid, text, numeric, text, text, text, numeric, text)',
    'bar_night_count(uuid, jsonb, text)','bar_weight_save(uuid, int, int)','bar_shift_expected(uuid)','bar_shift_handover(uuid, numeric, uuid, text)','bar_log_event(uuid, text, text, numeric)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['_owner_code(text, bigint)','_need_owner(public.members, text, text, text, uuid, numeric)','_bar_counter(uuid)','_bar_slip(uuid, uuid, uuid, text, jsonb, text, uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;

-- >>> 20261212000024_bar_service.sql
-- =========================================================
-- MuneemX Bar — batch 2: service, menu, registers, members
--   captain rejects single QR lines · move table · join tables · move lines to another table (split by line) · walk-in / takeaway
--   drain register (owner code) · beer batches with expiry, sold oldest first
--   cocktails with recipes (each spirit comes out of the counter) · photos on the menu · rates from MRP · MRP-change check
--   members: points, tiers, tabs (udhar), birthdays · bottle keep
-- =========================================================
alter table public.bar_items drop constraint if exists bar_items_kind_check;
alter table public.bar_items add constraint bar_items_kind_check check (kind in ('peg','bottle','cocktail','food','snack','drink'));
alter table public.bar_items add column if not exists recipe jsonb not null default '[]'::jsonb;
alter table public.bar_items add column if not exists photo text not null default '';
alter table public.bar_items add column if not exists mrp_ref numeric(10,2);
alter table public.bar_tables add column if not exists kind text not null default 'table';
alter table public.bar_tables drop constraint if exists bar_tables_kind_check;
alter table public.bar_tables add constraint bar_tables_kind_check check (kind in ('table','walkin','takeaway'));
alter table public.bar_payments drop constraint if exists bar_payments_mode_check;
alter table public.bar_payments add constraint bar_payments_mode_check check (mode in ('Cash','UPI','Card','Points','Tab'));

create table if not exists public.bar_guests (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null, phone text not null, dob date, anniv date,
  points int not null default 0, spent numeric(12,2) not null default 0, visits int not null default 0,
  tab_limit numeric(12,2) not null default 0, tab_due numeric(12,2) not null default 0, note text not null default '',
  created_at timestamptz not null default now(), unique (tenant_id, phone));
alter table public.bar_sessions add column if not exists guest_id uuid references public.bar_guests(id) on delete set null;
create table if not exists public.bar_tab_moves (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  guest_id uuid not null references public.bar_guests(id) on delete cascade,
  session_id uuid references public.bar_sessions(id) on delete set null,
  amount numeric(12,2) not null, mode text not null default '', member_id uuid references public.members(id) on delete set null, ts timestamptz not null default now());
create table if not exists public.bar_keeps (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  guest_id uuid not null references public.bar_guests(id) on delete cascade,
  product_id uuid not null references public.products(id),
  ml_left int not null check (ml_left >= 0), expires date not null, status text not null default 'kept' check (status in ('kept','done','expired')),
  note text not null default '', member_id uuid references public.members(id) on delete set null, ts timestamptz not null default now());
create table if not exists public.bar_drains (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  counter_id uuid references public.bar_counters(id) on delete set null,
  product_id uuid not null references public.products(id),
  ml int not null check (ml > 0), reason text not null default '',
  member_id uuid references public.members(id) on delete set null, by_code boolean not null default false, ts timestamptz not null default now());
create table if not exists public.bar_beer_batches (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  product_id uuid not null references public.products(id),
  batch text not null default '', expiry date not null, qty_in int not null check (qty_in > 0), qty_left int not null check (qty_left >= 0),
  ts timestamptz not null default now());
do $$ declare t text; begin
  foreach t in array array['bar_guests','bar_tab_moves','bar_keeps','bar_drains','bar_beer_batches'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (tenant_id = public.my_tenant())', t || '_read', t);
  end loop;
end $$;

-- offers: cocktails count as liquor
create or replace function public._bar_offer(p_tenant uuid, p_shop uuid, p_kind text) returns public.bar_offers
language sql stable security definer set search_path = public as $$
  select o.* from public.bar_offers o, lateral (select (now() at time zone 'Asia/Kolkata') as l) n
   where o.tenant_id = p_tenant and o.active and (o.shop_id is null or o.shop_id = p_shop)
     and (o.applies = 'all' or o.applies = p_kind or (o.applies = 'liquor' and p_kind in ('peg','bottle','cocktail')))
     and extract(dow from n.l)::int = any(o.days)
     and (o.date_from is null or n.l::date >= o.date_from) and (o.date_to is null or n.l::date <= o.date_to)
     and (case when o.start_time <= o.end_time then n.l::time >= o.start_time and n.l::time < o.end_time
               else n.l::time >= o.start_time or n.l::time < o.end_time end)
   order by o.pct desc limit 1
$$;

-- pour ml of a product out of a counter (opens sealed bottles, auto-issues when there is no main store)
create or replace function public._bar_pour(o public.bar_orders, p_counter uuid, p_product uuid, p_ml int, p_sgn int, p_label text) returns void
language plpgsql security definer set search_path = public as $$
declare cs public.bar_counter_stock; sz int; bt int; nostore boolean;
begin
  if p_product is null or coalesce(p_ml, 0) <= 0 then return; end if;
  select coalesce((bar->>'no_store')::boolean, true) into nostore from public.shops where id = o.shop_id;
  insert into public.bar_counter_stock (counter_id, product_id, tenant_id) values (p_counter, p_product, o.tenant_id) on conflict do nothing;
  select * into cs from public.bar_counter_stock where counter_id = p_counter and product_id = p_product for update;
  select coalesce(nullif(size_ml, 0), 750) into sz from public.products where id = p_product;
  if p_sgn < 0 then update public.bar_counter_stock set open_ml = open_ml + p_ml where counter_id = p_counter and product_id = p_product; return; end if;
  bt := case when cs.open_ml < p_ml then ceil((p_ml - cs.open_ml)::numeric / greatest(sz, 1))::int else 0 end;
  if cs.sealed < bt then
    if not nostore then raise exception 'Counter has no sealed % left — issue bottles from the main store first', p_label; end if;
    perform public._bar_slip(o.tenant_id, o.shop_id, p_counter, 'auto', jsonb_build_array(jsonb_build_object('product_id', p_product, 'qty', bt - cs.sealed)), 'For order #' || o.no, null);
  end if;
  update public.bar_counter_stock set sealed = sealed - bt, open_ml = open_ml + bt * sz - p_ml where counter_id = p_counter and product_id = p_product;
end $$;

-- beer bottles: oldest expiry first
create or replace function public._bar_beer_fifo(p_shop uuid, p_product uuid, p_qty int) returns void
language plpgsql security definer set search_path = public as $$
declare b record; left_q int := p_qty; take int;
begin
  if p_qty > 0 then
    for b in select id, qty_left from public.bar_beer_batches where shop_id = p_shop and product_id = p_product and qty_left > 0 order by expiry, ts for update loop
      exit when left_q <= 0; take := least(b.qty_left, left_q);
      update public.bar_beer_batches set qty_left = qty_left - take where id = b.id; left_q := left_q - take;
    end loop;
  elsif p_qty < 0 then
    update public.bar_beer_batches set qty_left = least(qty_in, qty_left - p_qty) where id = (select id from public.bar_beer_batches where shop_id = p_shop and product_id = p_product and qty_left < qty_in order by expiry desc, ts desc limit 1);
  end if;
end $$;

create or replace function public._bar_stock(p_order uuid, p_sgn int) returns void
language plpgsql security definer set search_path = public as $$
declare o public.bar_orders; i record; cs public.bar_counter_stock; cnt uuid; nostore boolean; r jsonb; rec jsonb;
begin
  select * into o from public.bar_orders where id = p_order;
  select coalesce(t.counter_id, public._bar_counter(o.shop_id)) into cnt from public.bar_tables t where t.id = o.table_id;
  select coalesce((bar->>'no_store')::boolean, true) into nostore from public.shops where id = o.shop_id;
  for i in select * from public.bar_order_items where order_id = p_order loop
    if i.kind = 'peg' and i.product_id is not null then
      perform public._bar_pour(o, cnt, i.product_id, i.qty * coalesce(i.ml, 30), p_sgn, i.name);
    elsif i.kind = 'cocktail' then
      select recipe into rec from public.bar_items where id = i.item_id;
      for r in select * from jsonb_array_elements(coalesce(rec, '[]'::jsonb)) loop
        perform public._bar_pour(o, cnt, (r->>'product_id')::uuid, i.qty * coalesce((r->>'ml')::int, 0), p_sgn, i.name);
      end loop;
    elsif i.kind = 'bottle' and i.product_id is not null then
      insert into public.bar_counter_stock (counter_id, product_id, tenant_id) values (cnt, i.product_id, o.tenant_id) on conflict do nothing;
      select * into cs from public.bar_counter_stock where counter_id = cnt and product_id = i.product_id for update;
      if p_sgn > 0 and cs.sealed < i.qty then
        if not nostore then raise exception 'Counter has no sealed % left — issue bottles from the main store first', i.name; end if;
        perform public._bar_slip(o.tenant_id, o.shop_id, cnt, 'auto', jsonb_build_array(jsonb_build_object('product_id', i.product_id, 'qty', i.qty - cs.sealed)), 'For order #' || o.no, null);
      end if;
      update public.bar_counter_stock set sealed = sealed - p_sgn * i.qty where counter_id = cnt and product_id = i.product_id;
      perform public._bar_beer_fifo(o.shop_id, i.product_id, p_sgn * i.qty);
    elsif i.item_id is not null and i.kind not in ('peg','bottle','cocktail') then
      update public.bar_items set stock = greatest(stock - p_sgn * i.qty, 0) where id = i.item_id and stock is not null;
      if p_sgn > 0 then update public.bar_items set available = false where id = i.item_id and stock = 0; end if;
    end if;
  end loop;
end $$;

-- liquor tax now includes cocktails
create or replace function public._bar_totals(p_session uuid) returns public.bar_sessions
language plpgsql security definer set search_path = public as $$
declare s public.bar_sessions; cfg jsonb; liq numeric; fd numeric; ln numeric; fn numeric; tx numeric; sv numeric; svt numeric; incl boolean; vat numeric; gst numeric; base numeric;
begin
  select * into s from public.bar_sessions where id = p_session for update;
  select bar into cfg from public.shops where id = s.shop_id;
  select coalesce(sum(i.qty * i.price) filter (where i.kind in ('peg','bottle','cocktail')), 0), coalesce(sum(i.qty * i.price) filter (where i.kind not in ('peg','bottle','cocktail')), 0)
    into liq, fd from public.bar_order_items i join public.bar_orders o on o.id = i.order_id where o.session_id = p_session and o.status <> 'cancelled';
  ln := greatest(liq - least(s.discount, liq), 0); fn := greatest(fd - greatest(s.discount - liq, 0), 0);
  incl := coalesce((cfg->>'prices_incl_tax')::boolean, false); vat := coalesce((cfg->>'liquor_tax_pct')::numeric, 0); gst := coalesce((cfg->>'food_tax_pct')::numeric, 0);
  if incl then tx := round(ln - ln / (1 + vat / 100) + fn - fn / (1 + gst / 100), 2); base := ln + fn;
  else tx := round(ln * vat / 100 + fn * gst / 100, 2); base := ln + fn + tx; end if;
  sv := round((ln + fn) * coalesce((cfg->>'service_pct')::numeric, 0) / 100, 2);
  svt := round(sv * coalesce((cfg->>'service_gst_pct')::numeric, 0) / 100, 2);
  update public.bar_sessions set liquor = liq, food = fd, service = sv, svc_tax = svt, tax = tx, total = round(base + sv + svt),
    paid = (select coalesce(sum(amount), 0) from public.bar_payments where session_id = p_session and status = 'confirmed'),
    tip = (select coalesce(sum(tip), 0) from public.bar_payments where session_id = p_session and status = 'confirmed')
   where id = p_session returning * into s;
  return s;
end $$;

-- ---------- service ----------
create or replace function public.bar_item_reject(p_line uuid, p_reason text default '') returns void
language plpgsql security definer set search_path = public as $$
declare me public.members; li public.bar_order_items; o public.bar_orders;
begin
  select * into li from public.bar_order_items where id = p_line;
  select * into o from public.bar_orders where id = li.order_id for update;
  if o.id is null then raise exception 'Line not found'; end if;
  me := public._bar_staff(o.shop_id);
  if o.status <> 'new' then raise exception 'Only lines of a new QR order can be rejected — void the order instead'; end if;
  delete from public.bar_order_items where id = p_line;
  insert into public.bar_log (tenant_id, shop_id, kind, amount, detail, member_id) values (o.tenant_id, o.shop_id, 'item_rejected', li.qty * li.price, 'Order #' || o.no || ' · ' || li.qty || '× ' || li.name || coalesce(' · ' || nullif(p_reason, ''), ''), me.id);
  if not exists (select 1 from public.bar_order_items where order_id = o.id) then update public.bar_orders set status = 'cancelled', updated_at = now() where id = o.id; end if;
  perform public._bar_totals(o.session_id);
end $$;

create or replace function public._bar_table_open(p_table uuid) returns public.bar_sessions
language plpgsql security definer set search_path = public as $$
declare tb public.bar_tables; s public.bar_sessions;
begin
  select * into tb from public.bar_tables where id = p_table and active;
  if tb.id is null then raise exception 'Table not found'; end if;
  select * into s from public.bar_sessions where table_id = tb.id and status in ('open','bill') for update;
  if s.id is null then
    insert into public.bar_sessions (tenant_id, shop_id, table_id, waiter_id) values (tb.tenant_id, tb.shop_id, tb.id, tb.waiter_id) returning * into s;
    update public.bar_tables set status = 'occupied' where id = tb.id;
  end if;
  return s;
end $$;

create or replace function public.bar_session_move(p_session uuid, p_table uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me public.members; s public.bar_sessions; tb public.bar_tables;
begin
  select * into s from public.bar_sessions where id = p_session for update;
  if s.id is null or s.status not in ('open','bill') then raise exception 'Bill not found'; end if;
  me := public._bar_staff(s.shop_id);
  select * into tb from public.bar_tables where id = p_table and shop_id = s.shop_id and active;
  if tb.id is null then raise exception 'Table not found'; end if;
  if exists (select 1 from public.bar_sessions where table_id = p_table and status in ('open','bill')) then raise exception 'Table % has guests — use Join tables', tb.name; end if;
  update public.bar_tables set status = 'free' where id = s.table_id;
  update public.bar_sessions set table_id = p_table where id = s.id;
  update public.bar_orders set table_id = p_table where session_id = s.id;
  update public.bar_tables set status = case when s.status = 'bill' then 'bill' else 'occupied' end where id = p_table;
  insert into public.bar_log (tenant_id, shop_id, kind, detail, member_id) values (s.tenant_id, s.shop_id, 'table_move', (select name from public.bar_tables where id = s.table_id) || ' → ' || tb.name, me.id);
end $$;

create or replace function public.bar_session_join(p_from uuid, p_into uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me public.members; a public.bar_sessions; b public.bar_sessions;
begin
  select * into a from public.bar_sessions where id = p_from for update;
  select * into b from public.bar_sessions where id = p_into for update;
  if a.id is null or b.id is null or a.id = b.id or a.status not in ('open','bill') or b.status not in ('open','bill') or a.shop_id <> b.shop_id then raise exception 'Choose two open tables'; end if;
  me := public._bar_staff(a.shop_id);
  update public.bar_orders set session_id = b.id, table_id = b.table_id where session_id = a.id;
  update public.bar_payments set session_id = b.id where session_id = a.id;
  update public.bar_sessions set discount = b.discount + a.discount, guests = b.guests + a.guests, guest_id = coalesce(b.guest_id, a.guest_id) where id = b.id;
  update public.bar_sessions set status = 'void', closed_at = now(), closed_by = me.id, discount = 0 where id = a.id;
  update public.bar_tables set status = 'free' where id = a.table_id;
  perform public._bar_totals(a.id); perform public._bar_totals(b.id);
  insert into public.bar_log (tenant_id, shop_id, kind, detail, member_id) values (a.tenant_id, a.shop_id, 'join', (select name from public.bar_tables where id = a.table_id) || ' + ' || (select name from public.bar_tables where id = b.table_id), me.id);
end $$;

-- split by line: move chosen lines to another table's bill
create or replace function public.bar_lines_move(p_lines uuid[], p_table uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me public.members; tgt public.bar_sessions; ro record; nid uuid; src uuid; v_no int;
begin
  if coalesce(array_length(p_lines, 1), 0) = 0 then raise exception 'Choose the lines to move'; end if;
  select bo.session_id into src from public.bar_order_items i join public.bar_orders bo on bo.id = i.order_id where i.id = p_lines[1];
  if src is null then raise exception 'Line not found'; end if;
  me := public._bar_staff((select shop_id from public.bar_sessions where id = src));
  tgt := public._bar_table_open(p_table);
  if tgt.id = src then raise exception 'Choose another table'; end if;
  if tgt.shop_id <> (select shop_id from public.bar_sessions where id = src) then raise exception 'Table not found'; end if;
  for ro in select distinct ord.* from public.bar_orders ord join public.bar_order_items i on i.order_id = ord.id where i.id = any(p_lines) and ord.session_id = src and ord.status <> 'cancelled' loop
    select coalesce(max(no), 0) + 1 into v_no from public.bar_orders where shop_id = ro.shop_id and created_at > now() - interval '20 hours';
    insert into public.bar_orders (tenant_id, shop_id, session_id, table_id, no, status, source, guest_name, note, member_id, created_at, updated_at)
    values (ro.tenant_id, ro.shop_id, tgt.id, tgt.table_id, v_no, ro.status, ro.source, ro.guest_name, 'Moved from order #' || ro.no, me.id, ro.created_at, ro.updated_at) returning id into nid;
    update public.bar_order_items set order_id = nid where order_id = ro.id and id = any(p_lines);
    if not exists (select 1 from public.bar_order_items where order_id = ro.id) then delete from public.bar_orders where id = ro.id; end if;
  end loop;
  perform public._bar_totals(src); perform public._bar_totals(tgt.id);
end $$;

create or replace function public.bar_walkin(p_shop uuid, p_kind text, p_name text default '') returns uuid
language plpgsql security definer set search_path = public as $$
declare me public.members; v uuid; n int;
begin
  me := public._bar_staff(p_shop);
  if p_kind not in ('walkin','takeaway') then raise exception 'Unknown order type'; end if;
  select count(*) + 1 into n from public.bar_tables where shop_id = p_shop and kind = p_kind;
  insert into public.bar_tables (tenant_id, shop_id, name, seats, area, kind, sort)
  values (me.tenant_id, p_shop, case p_kind when 'takeaway' then 'Takeaway ' else 'Walk-in ' end || n || coalesce(' · ' || nullif(btrim(p_name), ''), ''), 1, '', p_kind, 1000 + n) returning id into v;
  return v;
end $$;

-- ---------- registers ----------
create or replace function public.bar_drain(p_counter uuid, p_product uuid, p_ml int, p_reason text, p_code text default null) returns void
language plpgsql security definer set search_path = public as $$
declare me public.members; c public.bar_counters; cs public.bar_counter_stock; sz int; bt int; p public.products;
begin
  select * into c from public.bar_counters where id = p_counter;
  if c.id is null then raise exception 'Counter not found'; end if;
  me := public._bar_staff(c.shop_id, '{owner,manager}');
  if coalesce(p_ml, 0) <= 0 then raise exception 'Enter the ml drained'; end if;
  if btrim(coalesce(p_reason, '')) = '' then raise exception 'Write the reason'; end if;
  select * into p from public.products where id = p_product;
  select * into cs from public.bar_counter_stock where counter_id = p_counter and product_id = p_product for update;
  sz := coalesce(nullif(p.size_ml, 0), 750);
  if cs.counter_id is null or cs.sealed * sz + cs.open_ml < p_ml then raise exception 'The counter does not have % ml of %', p_ml, p.brand; end if;
  perform public._need_owner(me, p_code, 'drain', c.name || ' · ' || p_ml || ' ml ' || p.brand || ' · ' || p_reason, c.shop_id, p_ml);
  bt := case when cs.open_ml < p_ml then ceil((p_ml - cs.open_ml)::numeric / sz)::int else 0 end;
  update public.bar_counter_stock set sealed = sealed - bt, open_ml = open_ml + bt * sz - p_ml where counter_id = p_counter and product_id = p_product;
  insert into public.bar_drains (tenant_id, shop_id, counter_id, product_id, ml, reason, member_id, by_code) values (c.tenant_id, c.shop_id, p_counter, p_product, p_ml, btrim(p_reason), me.id, me.role <> 'owner');
end $$;

create or replace function public.bar_beer_batch(p_id uuid, p_shop uuid, p_product uuid, p_batch text, p_expiry date, p_qty int, p_left int default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare me public.members; v uuid;
begin
  me := public._bar_staff(p_shop, '{owner,manager}');
  if p_id is null then
    if coalesce(p_qty, 0) <= 0 or p_expiry is null then raise exception 'Enter the bottles and the expiry date'; end if;
    insert into public.bar_beer_batches (tenant_id, shop_id, product_id, batch, expiry, qty_in, qty_left) values (me.tenant_id, p_shop, p_product, coalesce(p_batch, ''), p_expiry, p_qty, p_qty) returning id into v;
  elsif p_left is not null and p_left < 0 then
    delete from public.bar_beer_batches where id = p_id and tenant_id = me.tenant_id; v := p_id;
  else
    update public.bar_beer_batches set batch = coalesce(p_batch, batch), expiry = coalesce(p_expiry, expiry), qty_left = least(coalesce(p_left, qty_left), qty_in) where id = p_id and tenant_id = me.tenant_id returning id into v;
  end if;
  return v;
end $$;

-- ---------- menu ----------
create or replace function public.bar_item_prices(p jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare me public.members; x jsonb; n int := 0;
begin
  me := public._bar_staff(null, '{owner,manager}');
  for x in select * from jsonb_array_elements(p) loop
    if (x->>'price')::numeric < 0 then raise exception 'Price cannot be below 0'; end if;
    update public.bar_items set price = round((x->>'price')::numeric, 2), mrp_ref = coalesce(nullif(x->>'mrp_ref', '')::numeric, mrp_ref) where id = (x->>'id')::uuid and tenant_id = me.tenant_id;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.bar_item_extra(p_id uuid, p_recipe jsonb, p_photo text) returns void
language plpgsql security definer set search_path = public as $$
declare me public.members;
begin
  me := public._bar_staff(null, '{owner,manager}');
  if p_photo is not null and length(p_photo) > 200000 then raise exception 'Photo is too big'; end if;
  update public.bar_items set recipe = coalesce(p_recipe, recipe), photo = coalesce(p_photo, photo) where id = p_id and tenant_id = me.tenant_id;
end $$;

create or replace function public.bar_guest_photos(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(i.id, i.photo), '{}'::jsonb) from public.bar_tables t join public.bar_items i on i.tenant_id = t.tenant_id and (i.shop_id is null or i.shop_id = t.shop_id)
   where t.token = p_token and t.active and i.available and i.photo <> ''
$$;

-- ---------- members ----------
create or replace function public.bar_member_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare me public.members; v uuid; ph text := regexp_replace(coalesce(p->>'phone', ''), '\D', '', 'g');
begin
  me := public._bar_staff(null);
  if btrim(coalesce(p->>'name', '')) = '' then raise exception 'Enter the name'; end if;
  if length(ph) < 10 then raise exception 'Enter a 10-digit phone number'; end if;
  ph := right(ph, 10);
  if nullif(p->>'id', '') is null then
    insert into public.bar_guests (tenant_id, name, phone, dob, anniv, tab_limit, note) values (me.tenant_id, btrim(p->>'name'), ph, nullif(p->>'dob', '')::date, nullif(p->>'anniv', '')::date,
      case when me.role = 'waiter' then 0 else coalesce(nullif(p->>'tab_limit', '')::numeric, 0) end, coalesce(p->>'note', '')) returning id into v;
  else
    update public.bar_guests set name = btrim(p->>'name'), phone = ph, dob = nullif(p->>'dob', '')::date, anniv = nullif(p->>'anniv', '')::date, note = coalesce(p->>'note', ''),
      tab_limit = case when me.role = 'waiter' then tab_limit else coalesce(nullif(p->>'tab_limit', '')::numeric, tab_limit) end
     where id = (p->>'id')::uuid and tenant_id = me.tenant_id returning id into v;
  end if;
  return v;
exception when unique_violation then raise exception 'A member with this phone already exists';
end $$;

create or replace function public.bar_session_member(p_session uuid, p_guest uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me public.members; s public.bar_sessions;
begin
  select * into s from public.bar_sessions where id = p_session;
  if s.id is null or s.status not in ('open','bill') then raise exception 'Bill not found'; end if;
  me := public._bar_staff(s.shop_id);
  if p_guest is not null and not exists (select 1 from public.bar_guests where id = p_guest and tenant_id = me.tenant_id) then raise exception 'Member not found'; end if;
  update public.bar_sessions set guest_id = p_guest where id = s.id;
end $$;

create or replace function public.bar_tab_settle(p_guest uuid, p_amount numeric, p_mode text) returns void
language plpgsql security definer set search_path = public as $$
declare me public.members; g public.bar_guests;
begin
  me := public._bar_staff(null, '{owner,manager}');
  select * into g from public.bar_guests where id = p_guest and tenant_id = me.tenant_id for update;
  if g.id is null then raise exception 'Member not found'; end if;
  if coalesce(p_amount, 0) <= 0 then raise exception 'Enter the amount'; end if;
  if p_mode not in ('Cash','UPI','Card') then raise exception 'Bad payment mode'; end if;
  update public.bar_guests set tab_due = greatest(tab_due - p_amount, 0) where id = g.id;
  insert into public.bar_tab_moves (tenant_id, guest_id, amount, mode, member_id) values (me.tenant_id, g.id, -p_amount, p_mode, me.id);
end $$;

create or replace function public.bar_keep(p_id uuid, p_action text, p_shop uuid default null, p_guest uuid default null, p_product uuid default null, p_ml int default null, p_days int default 30, p_note text default '') returns uuid
language plpgsql security definer set search_path = public as $$
declare me public.members; k public.bar_keeps; v uuid;
begin
  if p_action = 'new' then
    me := public._bar_staff(p_shop);
    if coalesce(p_ml, 0) <= 0 then raise exception 'Enter the ml left in the bottle'; end if;
    if not exists (select 1 from public.bar_guests where id = p_guest and tenant_id = me.tenant_id) then raise exception 'Choose the member'; end if;
    insert into public.bar_keeps (tenant_id, shop_id, guest_id, product_id, ml_left, expires, note, member_id)
    values (me.tenant_id, p_shop, p_guest, p_product, p_ml, ((now() at time zone 'Asia/Kolkata')::date + greatest(coalesce(p_days, 30), 1)), coalesce(p_note, ''), me.id) returning id into v;
    return v;
  end if;
  select * into k from public.bar_keeps where id = p_id for update;
  if k.id is null then raise exception 'Bottle not found'; end if;
  me := public._bar_staff(k.shop_id);
  if p_action = 'use' then
    if k.status <> 'kept' then raise exception 'This bottle is closed'; end if;
    if coalesce(p_ml, 0) <= 0 or p_ml > k.ml_left then raise exception 'Only % ml left', k.ml_left; end if;
    update public.bar_keeps set ml_left = ml_left - p_ml, status = case when ml_left - p_ml = 0 then 'done' else 'kept' end where id = k.id;
  elsif p_action in ('done','expired') then
    update public.bar_keeps set status = p_action where id = k.id;
  else raise exception 'Unknown action'; end if;
  return k.id;
end $$;

-- payments: + Points and Tab (member udhar)
create or replace function public.bar_payment(p_session uuid, p_payment uuid, p_action text, p_amount numeric default null, p_mode text default 'Cash', p_payer text default '', p_ref text default '', p_tip numeric default 0, p_code text default null) returns void
language plpgsql security definer set search_path = public as $$
declare me public.members; s public.bar_sessions; pm public.bar_payments; g public.bar_guests; cfg jsonb; pv numeric; pts int;
begin
  if p_payment is not null then select * into pm from public.bar_payments where id = p_payment; select * into s from public.bar_sessions where id = pm.session_id;
  else select * into s from public.bar_sessions where id = p_session; end if;
  if s.id is null then raise exception 'Bill not found'; end if;
  me := public._bar_staff(s.shop_id);
  if s.tenant_id <> me.tenant_id then raise exception 'Bill not found'; end if;
  select bar into cfg from public.shops where id = s.shop_id;
  pv := greatest(coalesce((cfg->>'point_value')::numeric, 1), 0.01);
  if p_action = 'add' then
    if s.status not in ('open','bill') then raise exception 'This bill is closed'; end if;
    if coalesce(p_amount, 0) <= 0 then raise exception 'Enter the amount'; end if;
    if p_mode not in ('Cash','UPI','Card','Points','Tab') then raise exception 'Bad payment mode'; end if;
    if p_mode in ('Points','Tab') then
      select * into g from public.bar_guests where id = s.guest_id for update;
      if g.id is null then raise exception 'Add the member to this bill first'; end if;
      if p_mode = 'Points' then
        pts := ceil(p_amount / pv)::int;
        if g.points < pts then raise exception '% has only % points (₹%)', g.name, g.points, floor(g.points * pv); end if;
        update public.bar_guests set points = points - pts where id = g.id;
      else
        if g.tab_due + p_amount > g.tab_limit then perform public._need_owner(me, p_code, 'tab_over', g.name || ' · tab ₹' || (g.tab_due + p_amount) || ' over limit ₹' || g.tab_limit, s.shop_id, g.tab_due + p_amount - g.tab_limit); end if;
        update public.bar_guests set tab_due = tab_due + p_amount where id = g.id;
        insert into public.bar_tab_moves (tenant_id, guest_id, session_id, amount, mode, member_id) values (s.tenant_id, g.id, s.id, p_amount, 'Bill', me.id);
      end if;
    end if;
    insert into public.bar_payments (tenant_id, shop_id, session_id, amount, mode, payer, ref, status, member_id, tip)
    values (s.tenant_id, s.shop_id, s.id, round(p_amount, 2), p_mode, left(coalesce(p_payer, ''), 40), left(coalesce(p_ref, ''), 40), 'confirmed', me.id, greatest(round(coalesce(p_tip, 0), 2), 0));
  elsif p_action in ('confirm','reject') then
    update public.bar_payments set status = case p_action when 'confirm' then 'confirmed' else 'rejected' end, member_id = me.id where id = p_payment and status = 'claimed';
  elsif p_action = 'delete' then
    if s.status not in ('open','bill') then raise exception 'This bill is closed'; end if;
    perform public._need_owner(me, p_code, 'payment_removed', pm.mode || ' ₹' || pm.amount || ' · ' || coalesce(pm.payer, ''), s.shop_id, pm.amount);
    if pm.mode = 'Points' then update public.bar_guests set points = points + ceil(pm.amount / pv)::int where id = s.guest_id; end if;
    if pm.mode = 'Tab' then
      update public.bar_guests set tab_due = greatest(tab_due - pm.amount, 0) where id = s.guest_id;
      insert into public.bar_tab_moves (tenant_id, guest_id, session_id, amount, mode, member_id) values (s.tenant_id, s.guest_id, s.id, -pm.amount, 'Removed', me.id);
    end if;
    delete from public.bar_payments where id = p_payment;
  else raise exception 'Unknown action'; end if;
  perform public._bar_totals(s.id);
end $$;

-- close: members earn points; walk-in / takeaway tickets go away instead of waiting for cleaning
create or replace function public.bar_session_action(p_session uuid, p_action text, p_value numeric default null, p_code text default null) returns public.bar_sessions
language plpgsql security definer set search_path = public as $$
declare me public.members; s public.bar_sessions; tn text; tk text; cfg jsonb; earn numeric;
begin
  select * into s from public.bar_sessions where id = p_session for update;
  if s.id is null then raise exception 'Bill not found'; end if;
  me := public._bar_staff(s.shop_id);
  if s.tenant_id <> me.tenant_id then raise exception 'Bill not found'; end if;
  select name, kind into tn, tk from public.bar_tables where id = s.table_id;
  if p_action = 'bill' then
    if s.status = 'open' then update public.bar_sessions set status = 'bill' where id = s.id; update public.bar_tables set status = 'bill' where id = s.table_id; end if;
  elsif p_action = 'reopen' then
    if s.status = 'bill' then update public.bar_sessions set status = 'open' where id = s.id; update public.bar_tables set status = 'occupied' where id = s.table_id; end if;
  elsif p_action = 'discount' then
    if s.status not in ('open','bill') then raise exception 'This bill is closed'; end if;
    if coalesce(p_value, 0) > 0 then perform public._need_owner(me, p_code, 'discount', 'Table ' || tn, s.shop_id, p_value); end if;
    update public.bar_sessions set discount = greatest(coalesce(p_value, 0), 0) where id = s.id;
  elsif p_action = 'split' then
    update public.bar_sessions set split_n = greatest(1, least(coalesce(p_value, 1)::int, 30)) where id = s.id;
  elsif p_action = 'guests' then
    update public.bar_sessions set guests = greatest(0, least(coalesce(p_value, 0)::int, 99)) where id = s.id;
  elsif p_action = 'close' then
    if s.status not in ('open','bill') then raise exception 'This bill is already closed'; end if;
    s := public._bar_totals(s.id);
    if exists (select 1 from public.bar_orders where session_id = s.id and status in ('new','accepted','ready')) then raise exception 'Some orders are not served yet — serve or cancel them first'; end if;
    if s.paid + 0.5 < s.total then perform public._need_owner(me, p_code, 'short_close', 'Table ' || tn || ' · paid ₹' || s.paid || ' of ₹' || s.total, s.shop_id, s.total - s.paid); end if;
    update public.bar_sessions set status = case when s.total = 0 and s.paid = 0 then 'void' else 'paid' end, closed_at = now(), closed_by = me.id where id = s.id;
    if s.guest_id is not null and s.total > 0 then
      select bar into cfg from public.shops where id = s.shop_id;
      earn := s.total - (select coalesce(sum(amount), 0) from public.bar_payments where session_id = s.id and status = 'confirmed' and mode = 'Points');
      update public.bar_guests set points = points + floor(greatest(earn, 0) * coalesce((cfg->>'points_per_100')::numeric, 1) / 100)::int, spent = spent + s.total, visits = visits + 1 where id = s.guest_id;
    end if;
    if tk in ('walkin','takeaway') then
      update public.bar_tables set status = 'free', active = false where id = s.table_id;
    else
      update public.bar_tables set status = 'cleaning' where id = s.table_id;
      insert into public.hk_tasks (tenant_id, shop_id, title, table_id, area) select s.tenant_id, s.shop_id, 'Clean ' || t.name, t.id, t.area from public.bar_tables t where t.id = s.table_id;
    end if;
    update public.bar_calls set done = true where table_id = s.table_id and not done;
  else raise exception 'Unknown action'; end if;
  return public._bar_totals(s.id);
end $$;

do $$ declare f text; begin
  foreach f in array array['bar_item_reject(uuid, text)','bar_session_move(uuid, uuid)','bar_session_join(uuid, uuid)','bar_lines_move(uuid[], uuid)','bar_walkin(uuid, text, text)',
    'bar_drain(uuid, uuid, int, text, text)','bar_beer_batch(uuid, uuid, uuid, text, date, int, int)','bar_item_prices(jsonb)','bar_item_extra(uuid, jsonb, text)',
    'bar_member_save(jsonb)','bar_session_member(uuid, uuid)','bar_tab_settle(uuid, numeric, text)','bar_keep(uuid, text, uuid, uuid, uuid, int, int, text)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['_bar_pour(public.bar_orders, uuid, uuid, int, int, text)','_bar_beer_fifo(uuid, uuid, int)','_bar_table_open(uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function public.bar_guest_photos(text) to anon, authenticated;

-- >>> 20261212000025_bar_ops.sql
-- =========================================================
-- MuneemX Bar — batch 3: kitchen, bookings, rooms & online orders, events, compliance, auditor
--   kitchen stock + food recipes (food cost %) · table bookings · room postings · Zomato / Swiggy tickets
--   events with their own counter and bills · dry days and bar hours lock · read-only auditor login
-- =========================================================
alter table public.members drop constraint if exists members_role_check;
alter table public.members add constraint members_role_check check (role in ('owner','manager','salesman','waiter','housekeeping','auditor'));
alter table public.bar_tables drop constraint if exists bar_tables_kind_check;
alter table public.bar_tables add constraint bar_tables_kind_check check (kind in ('table','walkin','takeaway','zomato','swiggy','event'));
alter table public.bar_payments drop constraint if exists bar_payments_mode_check;
alter table public.bar_payments add constraint bar_payments_mode_check check (mode in ('Cash','UPI','Card','Points','Tab','Room','Online'));

create table if not exists public.bar_kitchen (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null, unit text not null default 'kg', qty numeric(12,3) not null default 0, cost numeric(10,2) not null default 0, min_qty numeric(12,3) not null default 0,
  active boolean not null default true, created_at timestamptz not null default now(), unique (shop_id, name));
create table if not exists public.bar_kitchen_moves (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  kitchen_id uuid not null references public.bar_kitchen(id) on delete cascade,
  kind text not null check (kind in ('purchase','use','waste','count')), qty numeric(12,3) not null, cost numeric(12,2) not null default 0,
  note text not null default '', member_id uuid references public.members(id) on delete set null, ts timestamptz not null default now());
create table if not exists public.bar_bookings (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null, phone text not null default '', guests int not null default 2, at timestamptz not null,
  table_id uuid references public.bar_tables(id) on delete set null, status text not null default 'booked' check (status in ('booked','seated','cancelled','noshow')),
  note text not null default '', member_id uuid references public.members(id) on delete set null, created_at timestamptz not null default now());
create table if not exists public.bar_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null, day date not null, counter_id uuid references public.bar_counters(id) on delete set null,
  note text not null default '', active boolean not null default true, created_at timestamptz not null default now());
alter table public.bar_tables add column if not exists event_id uuid references public.bar_events(id) on delete set null;
do $$ declare t text; begin
  foreach t in array array['bar_kitchen','bar_kitchen_moves','bar_bookings','bar_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (tenant_id = public.my_tenant())', t || '_read', t);
  end loop;
end $$;

create or replace function public.add_staff(
  p_user uuid, p_name text, p_username text, p_role text, p_shop uuid,
  p_phone text, p_salary numeric, p_commission numeric, p_pin text)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare me public.members; m uuid;
begin
  me := public._require_member();
  if me.role <> 'owner' then raise exception 'Only the owner can add staff'; end if;
  if p_role not in ('manager','salesman','waiter','housekeeping','auditor') then raise exception 'Role must be manager, salesman, waiter, housekeeping or auditor'; end if;
  if not exists (select 1 from public.shops where id = p_shop and tenant_id = me.tenant_id) then
    raise exception 'Shop not found in your workspace';
  end if;
  if exists (select 1 from public.members where user_id = p_user) then raise exception 'Login already used'; end if;
  insert into public.members (tenant_id, user_id, name, username, role, shop_id, phone, salary, commission)
  values (me.tenant_id, p_user, p_name, lower(p_username), p_role, p_shop, coalesce(p_phone,''),
          coalesce(p_salary,0), coalesce(p_commission,0)) returning id into m;
  insert into public.member_secrets values (m, extensions.crypt(p_pin, extensions.gen_salt('bf')));
  perform public._audit(me.tenant_id, 'Staff added', p_name || ' (' || p_role || ')');
  return m;
end $$;

-- dry day and bar hours: no liquor
create or replace function public._bar_liquor_ok(p_shop uuid) returns void
language plpgsql stable security definer set search_path = public as $$
declare cfg jsonb; l time := (now() at time zone 'Asia/Kolkata')::time; o time; c time;
begin
  select bar into cfg from public.shops where id = p_shop;
  if coalesce(cfg->'dry_days', '[]'::jsonb) ? public._bizday(now())::text then raise exception 'Today is a dry day — liquor cannot be sold'; end if;
  if coalesce((cfg->>'hours_lock')::boolean, false) and nullif(cfg->>'open_time', '') is not null and nullif(cfg->>'close_time', '') is not null then
    o := (cfg->>'open_time')::time; c := (cfg->>'close_time')::time;
    if not (case when o <= c then l >= o and l < c else l >= o or l < c end) then raise exception 'The bar is closed now (open % to %) — liquor cannot be sold', to_char(o, 'HH24:MI'), to_char(c, 'HH24:MI'); end if;
  end if;
end $$;

create or replace function public._bar_stock(p_order uuid, p_sgn int) returns void
language plpgsql security definer set search_path = public as $$
declare o public.bar_orders; i record; cs public.bar_counter_stock; cnt uuid; nostore boolean; r jsonb; rec jsonb;
begin
  select * into o from public.bar_orders where id = p_order;
  select coalesce(t.counter_id, public._bar_counter(o.shop_id)) into cnt from public.bar_tables t where t.id = o.table_id;
  select coalesce((bar->>'no_store')::boolean, true) into nostore from public.shops where id = o.shop_id;
  if p_sgn > 0 and exists (select 1 from public.bar_order_items where order_id = p_order and kind in ('peg','bottle','cocktail')) then perform public._bar_liquor_ok(o.shop_id); end if;
  for i in select * from public.bar_order_items where order_id = p_order loop
    if i.kind = 'peg' and i.product_id is not null then
      perform public._bar_pour(o, cnt, i.product_id, i.qty * coalesce(i.ml, 30), p_sgn, i.name);
    elsif i.kind = 'cocktail' then
      select recipe into rec from public.bar_items where id = i.item_id;
      for r in select * from jsonb_array_elements(coalesce(rec, '[]'::jsonb)) loop
        if r ? 'product_id' then perform public._bar_pour(o, cnt, (r->>'product_id')::uuid, i.qty * coalesce((r->>'ml')::int, 0), p_sgn, i.name);
        elsif r ? 'kitchen_id' then update public.bar_kitchen set qty = qty - p_sgn * i.qty * coalesce((r->>'qty')::numeric, 0) where id = (r->>'kitchen_id')::uuid and shop_id = o.shop_id; end if;
      end loop;
    elsif i.kind = 'bottle' and i.product_id is not null then
      insert into public.bar_counter_stock (counter_id, product_id, tenant_id) values (cnt, i.product_id, o.tenant_id) on conflict do nothing;
      select * into cs from public.bar_counter_stock where counter_id = cnt and product_id = i.product_id for update;
      if p_sgn > 0 and cs.sealed < i.qty then
        if not nostore then raise exception 'Counter has no sealed % left — issue bottles from the main store first', i.name; end if;
        perform public._bar_slip(o.tenant_id, o.shop_id, cnt, 'auto', jsonb_build_array(jsonb_build_object('product_id', i.product_id, 'qty', i.qty - cs.sealed)), 'For order #' || o.no, null);
      end if;
      update public.bar_counter_stock set sealed = sealed - p_sgn * i.qty where counter_id = cnt and product_id = i.product_id;
      perform public._bar_beer_fifo(o.shop_id, i.product_id, p_sgn * i.qty);
    elsif i.item_id is not null then
      update public.bar_items set stock = greatest(stock - p_sgn * i.qty, 0) where id = i.item_id and stock is not null;
      if p_sgn > 0 then update public.bar_items set available = false where id = i.item_id and stock = 0; end if;
      select recipe into rec from public.bar_items where id = i.item_id;
      for r in select * from jsonb_array_elements(coalesce(rec, '[]'::jsonb)) loop
        if r ? 'kitchen_id' then update public.bar_kitchen set qty = qty - p_sgn * i.qty * coalesce((r->>'qty')::numeric, 0) where id = (r->>'kitchen_id')::uuid and shop_id = o.shop_id; end if;
      end loop;
    end if;
  end loop;
end $$;

-- ---------- kitchen ----------
create or replace function public.bar_kitchen_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare me public.members; v uuid; sh uuid := (p->>'shop_id')::uuid;
begin
  me := public._bar_staff(sh, '{owner,manager}');
  if btrim(coalesce(p->>'name', '')) = '' then raise exception 'Enter the item name'; end if;
  if nullif(p->>'id', '') is null then
    insert into public.bar_kitchen (tenant_id, shop_id, name, unit, cost, min_qty) values (me.tenant_id, sh, btrim(p->>'name'), coalesce(nullif(p->>'unit', ''), 'kg'), coalesce(nullif(p->>'cost', '')::numeric, 0), coalesce(nullif(p->>'min_qty', '')::numeric, 0)) returning id into v;
  else
    update public.bar_kitchen set name = btrim(p->>'name'), unit = coalesce(nullif(p->>'unit', ''), unit), cost = coalesce(nullif(p->>'cost', '')::numeric, cost), min_qty = coalesce(nullif(p->>'min_qty', '')::numeric, min_qty), active = coalesce((p->>'active')::boolean, true)
     where id = (p->>'id')::uuid and tenant_id = me.tenant_id returning id into v;
  end if;
  return v;
exception when unique_violation then raise exception 'This kitchen item already exists';
end $$;

create or replace function public.bar_kitchen_move(p_item uuid, p_kind text, p_qty numeric, p_cost numeric default 0, p_note text default '') returns void
language plpgsql security definer set search_path = public as $$
declare me public.members; k public.bar_kitchen; d numeric;
begin
  select * into k from public.bar_kitchen where id = p_item for update;
  if k.id is null then raise exception 'Kitchen item not found'; end if;
  me := public._bar_staff(k.shop_id, '{owner,manager}');
  if p_kind not in ('purchase','waste','count') then raise exception 'Unknown entry'; end if;
  if coalesce(p_qty, -1) < 0 or (p_kind <> 'count' and p_qty = 0) then raise exception 'Enter the quantity'; end if;
  d := case p_kind when 'purchase' then p_qty when 'waste' then -p_qty else p_qty - k.qty end;
  update public.bar_kitchen set qty = qty + d, cost = case when p_kind = 'purchase' and coalesce(p_cost, 0) > 0 then round(p_cost / p_qty, 2) else cost end where id = k.id;
  insert into public.bar_kitchen_moves (tenant_id, shop_id, kitchen_id, kind, qty, cost, note, member_id) values (k.tenant_id, k.shop_id, k.id, p_kind, d, coalesce(p_cost, 0), coalesce(p_note, ''), me.id);
end $$;

-- ---------- bookings ----------
create or replace function public.bar_booking_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare me public.members; v uuid; sh uuid := (p->>'shop_id')::uuid;
begin
  me := public._bar_staff(sh);
  if btrim(coalesce(p->>'name', '')) = '' then raise exception 'Enter the guest name'; end if;
  if nullif(p->>'at', '') is null then raise exception 'Choose the date and time'; end if;
  if nullif(p->>'id', '') is null then
    insert into public.bar_bookings (tenant_id, shop_id, name, phone, guests, at, table_id, note, member_id)
    values (me.tenant_id, sh, btrim(p->>'name'), regexp_replace(coalesce(p->>'phone', ''), '\D', '', 'g'), greatest(coalesce(nullif(p->>'guests', '')::int, 2), 1), (p->>'at')::timestamptz, nullif(p->>'table_id', '')::uuid, coalesce(p->>'note', ''), me.id) returning id into v;
  else
    update public.bar_bookings set name = btrim(p->>'name'), phone = regexp_replace(coalesce(p->>'phone', ''), '\D', '', 'g'), guests = greatest(coalesce(nullif(p->>'guests', '')::int, 2), 1), at = (p->>'at')::timestamptz,
      table_id = nullif(p->>'table_id', '')::uuid, note = coalesce(p->>'note', '') where id = (p->>'id')::uuid and tenant_id = me.tenant_id returning id into v;
  end if;
  return v;
end $$;

create or replace function public.bar_booking_status(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare me public.members; b public.bar_bookings;
begin
  select * into b from public.bar_bookings where id = p_id;
  if b.id is null then raise exception 'Booking not found'; end if;
  me := public._bar_staff(b.shop_id);
  if p_status not in ('booked','seated','cancelled','noshow') then raise exception 'Unknown status'; end if;
  update public.bar_bookings set status = p_status where id = p_id;
end $$;

-- ---------- events ----------
create or replace function public.bar_event_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare me public.members; v uuid; sh uuid := (p->>'shop_id')::uuid; c uuid;
begin
  me := public._bar_staff(sh, '{owner,manager}');
  if btrim(coalesce(p->>'name', '')) = '' or nullif(p->>'day', '') is null then raise exception 'Enter the event name and date'; end if;
  if nullif(p->>'id', '') is null then
    insert into public.bar_counters (tenant_id, shop_id, name) values (me.tenant_id, sh, 'Event · ' || btrim(p->>'name') || ' · ' || (p->>'day')) returning id into c;
    insert into public.bar_events (tenant_id, shop_id, name, day, counter_id, note) values (me.tenant_id, sh, btrim(p->>'name'), (p->>'day')::date, c, coalesce(p->>'note', '')) returning id into v;
  else
    update public.bar_events set name = btrim(p->>'name'), day = (p->>'day')::date, note = coalesce(p->>'note', ''), active = coalesce((p->>'active')::boolean, true) where id = (p->>'id')::uuid and tenant_id = me.tenant_id returning id, counter_id into v, c;
    update public.bar_counters set active = coalesce((p->>'active')::boolean, true) where id = c;
  end if;
  return v;
exception when unique_violation then raise exception 'An event with this name and date already exists';
end $$;

-- walk-in, takeaway, Zomato, Swiggy and event tickets
drop function if exists public.bar_walkin(uuid, text, text);
create or replace function public.bar_walkin(p_shop uuid, p_kind text, p_name text default '', p_event uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare me public.members; v uuid; n int; ev public.bar_events;
begin
  me := public._bar_staff(p_shop);
  if p_kind not in ('walkin','takeaway','zomato','swiggy','event') then raise exception 'Unknown order type'; end if;
  if p_kind = 'event' then
    select * into ev from public.bar_events where id = p_event and shop_id = p_shop and active;
    if ev.id is null then raise exception 'Event not found'; end if;
  end if;
  select count(*) + 1 into n from public.bar_tables where shop_id = p_shop and kind = p_kind;
  insert into public.bar_tables (tenant_id, shop_id, name, seats, area, kind, sort, counter_id, event_id)
  values (me.tenant_id, p_shop, case p_kind when 'takeaway' then 'Takeaway ' when 'zomato' then 'Zomato ' when 'swiggy' then 'Swiggy ' when 'event' then left(ev.name, 20) || ' #' else 'Walk-in ' end || n || coalesce(' · ' || nullif(btrim(p_name), ''), ''),
          1, '', p_kind, 1000 + n, ev.counter_id, ev.id) returning id into v;
  return v;
end $$;

create or replace function public.bar_payment(p_session uuid, p_payment uuid, p_action text, p_amount numeric default null, p_mode text default 'Cash', p_payer text default '', p_ref text default '', p_tip numeric default 0, p_code text default null) returns void
language plpgsql security definer set search_path = public as $$
declare me public.members; s public.bar_sessions; pm public.bar_payments; g public.bar_guests; cfg jsonb; pv numeric; pts int;
begin
  if p_payment is not null then select * into pm from public.bar_payments where id = p_payment; select * into s from public.bar_sessions where id = pm.session_id;
  else select * into s from public.bar_sessions where id = p_session; end if;
  if s.id is null then raise exception 'Bill not found'; end if;
  me := public._bar_staff(s.shop_id);
  if s.tenant_id <> me.tenant_id then raise exception 'Bill not found'; end if;
  select bar into cfg from public.shops where id = s.shop_id;
  pv := greatest(coalesce((cfg->>'point_value')::numeric, 1), 0.01);
  if p_action = 'add' then
    if s.status not in ('open','bill') then raise exception 'This bill is closed'; end if;
    if coalesce(p_amount, 0) <= 0 then raise exception 'Enter the amount'; end if;
    if p_mode not in ('Cash','UPI','Card','Points','Tab','Room','Online') then raise exception 'Bad payment mode'; end if;
    if p_mode = 'Room' and btrim(coalesce(p_ref, '')) = '' then raise exception 'Enter the room number'; end if;
    if p_mode in ('Points','Tab') then
      select * into g from public.bar_guests where id = s.guest_id for update;
      if g.id is null then raise exception 'Add the member to this bill first'; end if;
      if p_mode = 'Points' then
        pts := ceil(p_amount / pv)::int;
        if g.points < pts then raise exception '% has only % points (₹%)', g.name, g.points, floor(g.points * pv); end if;
        update public.bar_guests set points = points - pts where id = g.id;
      else
        if g.tab_due + p_amount > g.tab_limit then perform public._need_owner(me, p_code, 'tab_over', g.name || ' · tab ₹' || (g.tab_due + p_amount) || ' over limit ₹' || g.tab_limit, s.shop_id, g.tab_due + p_amount - g.tab_limit); end if;
        update public.bar_guests set tab_due = tab_due + p_amount where id = g.id;
        insert into public.bar_tab_moves (tenant_id, guest_id, session_id, amount, mode, member_id) values (s.tenant_id, g.id, s.id, p_amount, 'Bill', me.id);
      end if;
    end if;
    insert into public.bar_payments (tenant_id, shop_id, session_id, amount, mode, payer, ref, status, member_id, tip)
    values (s.tenant_id, s.shop_id, s.id, round(p_amount, 2), p_mode, left(coalesce(p_payer, ''), 40), left(coalesce(p_ref, ''), 40), 'confirmed', me.id, greatest(round(coalesce(p_tip, 0), 2), 0));
  elsif p_action in ('confirm','reject') then
    update public.bar_payments set status = case p_action when 'confirm' then 'confirmed' else 'rejected' end, member_id = me.id where id = p_payment and status = 'claimed';
  elsif p_action = 'delete' then
    if s.status not in ('open','bill') then raise exception 'This bill is closed'; end if;
    perform public._need_owner(me, p_code, 'payment_removed', pm.mode || ' ₹' || pm.amount || ' · ' || coalesce(pm.payer, ''), s.shop_id, pm.amount);
    if pm.mode = 'Points' then update public.bar_guests set points = points + ceil(pm.amount / pv)::int where id = s.guest_id; end if;
    if pm.mode = 'Tab' then
      update public.bar_guests set tab_due = greatest(tab_due - pm.amount, 0) where id = s.guest_id;
      insert into public.bar_tab_moves (tenant_id, guest_id, session_id, amount, mode, member_id) values (s.tenant_id, s.guest_id, s.id, -pm.amount, 'Removed', me.id);
    end if;
    delete from public.bar_payments where id = p_payment;
  else raise exception 'Unknown action'; end if;
  perform public._bar_totals(s.id);
end $$;

create or replace function public.bar_session_action(p_session uuid, p_action text, p_value numeric default null, p_code text default null) returns public.bar_sessions
language plpgsql security definer set search_path = public as $$
declare me public.members; s public.bar_sessions; tn text; tk text; cfg jsonb; earn numeric;
begin
  select * into s from public.bar_sessions where id = p_session for update;
  if s.id is null then raise exception 'Bill not found'; end if;
  me := public._bar_staff(s.shop_id);
  if s.tenant_id <> me.tenant_id then raise exception 'Bill not found'; end if;
  select name, kind into tn, tk from public.bar_tables where id = s.table_id;
  if p_action = 'bill' then
    if s.status = 'open' then update public.bar_sessions set status = 'bill' where id = s.id; update public.bar_tables set status = 'bill' where id = s.table_id; end if;
  elsif p_action = 'reopen' then
    if s.status = 'bill' then update public.bar_sessions set status = 'open' where id = s.id; update public.bar_tables set status = 'occupied' where id = s.table_id; end if;
  elsif p_action = 'discount' then
    if s.status not in ('open','bill') then raise exception 'This bill is closed'; end if;
    if coalesce(p_value, 0) > 0 then perform public._need_owner(me, p_code, 'discount', 'Table ' || tn, s.shop_id, p_value); end if;
    update public.bar_sessions set discount = greatest(coalesce(p_value, 0), 0) where id = s.id;
  elsif p_action = 'split' then
    update public.bar_sessions set split_n = greatest(1, least(coalesce(p_value, 1)::int, 30)) where id = s.id;
  elsif p_action = 'guests' then
    update public.bar_sessions set guests = greatest(0, least(coalesce(p_value, 0)::int, 99)) where id = s.id;
  elsif p_action = 'close' then
    if s.status not in ('open','bill') then raise exception 'This bill is already closed'; end if;
    s := public._bar_totals(s.id);
    if exists (select 1 from public.bar_orders where session_id = s.id and status in ('new','accepted','ready')) then raise exception 'Some orders are not served yet — serve or cancel them first'; end if;
    if s.paid + 0.5 < s.total then perform public._need_owner(me, p_code, 'short_close', 'Table ' || tn || ' · paid ₹' || s.paid || ' of ₹' || s.total, s.shop_id, s.total - s.paid); end if;
    update public.bar_sessions set status = case when s.total = 0 and s.paid = 0 then 'void' else 'paid' end, closed_at = now(), closed_by = me.id where id = s.id;
    if s.guest_id is not null and s.total > 0 then
      select bar into cfg from public.shops where id = s.shop_id;
      earn := s.total - (select coalesce(sum(amount), 0) from public.bar_payments where session_id = s.id and status = 'confirmed' and mode = 'Points');
      update public.bar_guests set points = points + floor(greatest(earn, 0) * coalesce((cfg->>'points_per_100')::numeric, 1) / 100)::int, spent = spent + s.total, visits = visits + 1 where id = s.guest_id;
    end if;
    if coalesce(tk, 'table') <> 'table' then
      update public.bar_tables set status = 'free', active = false where id = s.table_id;
    else
      update public.bar_tables set status = 'cleaning' where id = s.table_id;
      insert into public.hk_tasks (tenant_id, shop_id, title, table_id, area) select s.tenant_id, s.shop_id, 'Clean ' || t.name, t.id, t.area from public.bar_tables t where t.id = s.table_id;
    end if;
    update public.bar_calls set done = true where table_id = s.table_id and not done;
  else raise exception 'Unknown action'; end if;
  return public._bar_totals(s.id);
end $$;

do $$ declare f text; begin
  foreach f in array array['bar_kitchen_save(jsonb)','bar_kitchen_move(uuid, text, numeric, numeric, text)','bar_booking_save(jsonb)','bar_booking_status(uuid, text)','bar_event_save(jsonb)','bar_walkin(uuid, text, text, uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
revoke execute on function public._bar_liquor_ok(uuid) from public, anon, authenticated;

-- >>> 20261223000026_notices.sql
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
