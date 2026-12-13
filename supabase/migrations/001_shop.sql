create schema if not exists visagam;
revoke all on schema visagam from public, anon, authenticated;
create table if not exists visagam.records (
  shop text not null, category text not null, id text not null, body jsonb not null,
  primary key(shop, category, id)
);
alter table visagam.records enable row level security;
revoke all on visagam.records from public, anon, authenticated;
