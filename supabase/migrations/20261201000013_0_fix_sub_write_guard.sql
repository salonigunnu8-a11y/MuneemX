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

