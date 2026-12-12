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
