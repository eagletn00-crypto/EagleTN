begin;

-- 1. سحب EXECUTE عن دوال المحفّزات وتوحيد search_path
revoke all on function public.post_cod_ledger_on_delivery() from public, anon, authenticated;
alter function public.post_cod_ledger_on_delivery()
  set search_path = pg_temp, public;

revoke all on function public.prevent_ledger_mutation() from public, anon, authenticated;
alter function public.prevent_ledger_mutation()
  set search_path = pg_temp, public;

revoke all on function public.prevent_ledger_tampering() from public, anon, authenticated;
alter function public.prevent_ledger_tampering()
  set search_path = pg_temp, public;

-- 2. الإبقاء على search_path المتوافق مع الإنتاج للدوال القابلة للتنفيذ
alter function public.admin_settle_driver_cash(uuid, numeric, text)
  set search_path = pg_temp, public, extensions;

alter function public.rpc_confirm_cod_delivery(uuid, text, text)
  set search_path = pg_temp, public, extensions;

alter function public.update_order_status_safe(uuid, text, uuid, text)
  set search_path = pg_temp, public, extensions;

-- 3. توحيد search_path لمحفّزات جدول profiles
alter function public.guard_profiles_role_column()
  set search_path = pg_temp, public, extensions;

alter function public.auto_provision_driver_wallet()
  set search_path = pg_temp, public, extensions;

-- 4. تحقق فوري بعد التطبيق (يتحمل اختلاف المسافات في proconfig)
do $$
declare
  v_bad_count int := 0;
  v_norm_path text;
  r record;
begin
  for r in
    select p.oid, p.proname, p.proconfig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'post_cod_ledger_on_delivery',
        'prevent_ledger_mutation',
        'prevent_ledger_tampering',
        'admin_settle_driver_cash',
        'rpc_confirm_cod_delivery',
        'update_order_status_safe',
        'guard_profiles_role_column',
        'auto_provision_driver_wallet'
      )
  loop
    select replace(cfg, ' ', '')
      into v_norm_path
    from unnest(coalesce(r.proconfig, '{}'::text[])) as cfg
    where cfg like 'search_path=%'
    limit 1;

    if has_function_privilege('anon', r.oid, 'EXECUTE') then
      v_bad_count := v_bad_count + 1;
      raise notice 'ANON_EXEC_ALLOWED: %', r.proname;
    end if;

    if r.proname in ('post_cod_ledger_on_delivery', 'prevent_ledger_mutation', 'prevent_ledger_tampering')
       and has_function_privilege('authenticated', r.oid, 'EXECUTE') then
      v_bad_count := v_bad_count + 1;
      raise notice 'AUTH_EXEC_ALLOWED_ON_TRIGGER: %', r.proname;
    end if;

    if r.proname in ('post_cod_ledger_on_delivery', 'prevent_ledger_mutation', 'prevent_ledger_tampering') then
      if coalesce(v_norm_path, '') <> 'search_path=pg_temp,public' then
        v_bad_count := v_bad_count + 1;
        raise notice 'BAD_SEARCH_PATH_TRIGGER: % -> %', r.proname, v_norm_path;
      end if;
    else
      if coalesce(v_norm_path, '') not in (
        'search_path=pg_temp,public,extensions',
        'search_path=pg_temp,public'
      ) then
        v_bad_count := v_bad_count + 1;
        raise notice 'BAD_SEARCH_PATH_RPC: % -> %', r.proname, v_norm_path;
      end if;
    end if;
  end loop;

  if v_bad_count > 0 then
    raise exception 'FUNCTION_HARDENING_CHECK_FAILED: % violations', v_bad_count;
  end if;
end
$$;

commit;
