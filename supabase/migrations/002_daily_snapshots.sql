create extension if not exists pg_cron;

create table if not exists visagam.daily_snapshots (
  shop text not null,
  business_day date not null,
  taken_at timestamptz not null,
  records jsonb not null,
  primary key (shop, business_day)
);
alter table visagam.daily_snapshots enable row level security;
revoke all on visagam.daily_snapshots from public, anon, authenticated;

create or replace function visagam.snapshot_ledger()
returns void language plpgsql security invoker set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  insert into visagam.daily_snapshots (shop, business_day, taken_at, records)
  select shop, today, now(), jsonb_agg(to_jsonb(r) order by category, id)
  from visagam.records r
  where category <> 'settings' or id <> 'backup'
  group by shop
  on conflict (shop, business_day) do update
    set taken_at = excluded.taken_at, records = excluded.records;

  insert into visagam.records (shop, category, id, body)
  select shop, 'settings', 'backup', jsonb_build_object(
    'id', 'backup', 'at', floor(extract(epoch from taken_at) * 1000),
    'count', jsonb_array_length(records))
  from visagam.daily_snapshots where business_day = today
  on conflict (shop, category, id) do update set body = excluded.body;

  delete from visagam.daily_snapshots older
  where (select count(*) from visagam.daily_snapshots newer
         where newer.shop = older.shop and newer.business_day > older.business_day) >= 7;
end;
$$;
revoke execute on function visagam.snapshot_ledger() from public, anon, authenticated;
-- 17:55 UTC is 23:25 India time.
select cron.schedule('visagam-daily-snapshot', '55 17 * * *', 'select visagam.snapshot_ledger()');
select visagam.snapshot_ledger();
