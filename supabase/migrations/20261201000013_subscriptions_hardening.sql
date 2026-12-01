-- Trigger and helper functions for plans are internal: nobody calls them over the API.
alter function public._cycle_months(text) set search_path = public;
alter function public._feature_name(text) set search_path = public;
revoke execute on function public._sub_write_guard() from public, anon, authenticated;
revoke execute on function public._sub_limit_guard() from public, anon, authenticated;
revoke execute on function public._sub_on_new_tenant() from public, anon, authenticated;
revoke execute on function public.sub_state(uuid) from public, anon, authenticated;
revoke execute on function public.sub_has(uuid, text) from public, anon, authenticated;
