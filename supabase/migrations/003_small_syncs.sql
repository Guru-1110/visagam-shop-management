-- Lets a phone ask only for the rows that changed since it last asked.
-- Safe to run again. It changes no shop record.
-- Run it before the new "shop" server function is put online.

-- Every change gets the next number of one counter.
create sequence if not exists visagam.record_rev;
revoke all on sequence visagam.record_rev from public, anon, authenticated;
alter table visagam.records add column if not exists rev bigint not null default 0;
create or replace function visagam.number_change()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  new.rev := nextval('visagam.record_rev');
  return new;
end;
$$;
revoke execute on function visagam.number_change() from public, anon, authenticated;
drop trigger if exists number_change on visagam.records;
create trigger number_change before insert or update on visagam.records
  for each row execute function visagam.number_change();
create index if not exists records_changes on visagam.records (shop, rev);
-- The rules look up rows by customer, by bill and by driver.
create index if not exists records_customer on visagam.records (shop, category, (body->>'customer'));
create index if not exists records_bill on visagam.records (shop, category, (body->>'bill'));

-- One random name for this database. A restored database gets a new one, so every phone
-- then asks for everything again.
create table if not exists visagam.epoch (
  id uuid not null default gen_random_uuid(),
  only_one boolean primary key default true check (only_one)
);
alter table visagam.epoch enable row level security;
revoke all on visagam.epoch from public, anon, authenticated;
insert into visagam.epoch default values on conflict do nothing;

-- The daily copy, as in 002. It now waits for its turn like every other change, so a phone
-- cannot miss it, and it leaves out the change numbers.
create or replace function visagam.snapshot_ledger()
returns void language plpgsql security invoker set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(s.shop, 0))
  from (select distinct shop from visagam.records order by shop) s;

  insert into visagam.daily_snapshots (shop, business_day, taken_at, records)
  select shop, today, now(), jsonb_agg(to_jsonb(r) - 'rev' order by category, id)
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
