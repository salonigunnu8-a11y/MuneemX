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
