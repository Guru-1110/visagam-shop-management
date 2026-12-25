-- OPTIONAL. Removes all test bills, payments, customers, stock and dues before the first real day.
-- It keeps the staff, their phones and the shop settings. Bill numbers start again at VB-000001.
-- It cannot be undone here, so download an encrypted backup in the app first.
-- NEVER run this after the first real bill.
do $$
begin
  if not exists (
    select 1 from visagam.records
    where category = 'settings' and id = 'backupDownload'
      and to_timestamp((body->>'at')::bigint / 1000.0) > now() - interval '1 hour'
  ) then
    raise exception 'Stopped, nothing was removed. First download an encrypted backup in the app. Then run this within one hour.';
  end if;
  delete from visagam.records
  where category not in ('members', 'devices', 'accessHistory')
    and not (category = 'settings' and id = 'shop');
  -- Every phone then asks for everything again.
  update visagam.epoch set id = gen_random_uuid();
end;
$$;
select category, count(*) from visagam.records group by category order by category;
