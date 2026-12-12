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
