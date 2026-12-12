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
