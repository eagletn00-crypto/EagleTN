begin;

revoke all on function public.is_admin_user() from public, anon;
grant execute on function public.is_admin_user() to authenticated;

alter function public.is_admin_user()
  set search_path = pg_temp, public;

do $$
declare
  v_anon_exec boolean;
  v_config text[];
begin
  select
    has_function_privilege('anon', p.oid, 'EXECUTE'),
    p.proconfig
  into v_anon_exec, v_config
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'is_admin_user';

  if v_anon_exec then
    raise exception 'IS_ADMIN_USER_ANON_EXEC_STILL_GRANTED';
  end if;

  if coalesce(array_to_string(v_config, ','), '') not like '%search_path=pg_temp, public%' then
    raise exception 'IS_ADMIN_USER_SEARCH_PATH_MISMATCH: %', v_config;
  end if;
end
$$;

commit;
