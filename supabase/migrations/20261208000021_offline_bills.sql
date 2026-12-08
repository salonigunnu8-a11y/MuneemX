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
