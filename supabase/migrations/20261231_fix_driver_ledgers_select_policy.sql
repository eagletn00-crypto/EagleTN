begin;

create index if not exists idx_drivers_user_id
  on public.drivers (user_id);

drop policy if exists driver_ledgers_select_driver_or_admin on public.driver_ledgers;

create policy driver_ledgers_select_driver_or_admin
  on public.driver_ledgers
  for select
  to authenticated
  using (
    public.is_admin_user()
    or exists (
      select 1
      from public.drivers d
      where d.id = driver_ledgers.driver_id
        and d.user_id = auth.uid()
    )
  );

do $$
declare
  v_def text;
begin
  select pg_get_expr(polqual, polrelid)
    into v_def
  from pg_policy
  where polrelid = 'public.driver_ledgers'::regclass
    and polname = 'driver_ledgers_select_driver_or_admin';

  if v_def is null
     or position('drivers' in v_def) = 0
     or position('auth.uid()' in v_def) = 0 then
    raise exception 'DRIVER_LEDGERS_SELECT_POLICY_INVALID: %', v_def;
  end if;
end
$$;

commit;
