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
