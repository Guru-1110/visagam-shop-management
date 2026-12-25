-- Gives the first owner and the counter computer their access. Run it once:
--   for a new, empty shop, or
--   after a backup was restored into a NEW Supabase project, where the old sign-ins do not exist.
-- First replace every OWNER_USER_ID (3 times) and COUNTER_DEVICE_ID (2 times). The sign-in page of the app
-- shows both IDs. If this person or this computer already has access, nothing is saved.
insert into visagam.records (shop, category, id, body) values
  ('visagam', 'members', 'OWNER_USER_ID', '{"id": "OWNER_USER_ID", "role": "owner", "active": true, "name": "Owner"}'),
  ('visagam', 'devices', 'COUNTER_DEVICE_ID', '{"id": "COUNTER_DEVICE_ID", "uid": "OWNER_USER_ID", "active": true, "expected": true, "name": "Counter"}');
insert into visagam.records (shop, category, id, body)
values ('visagam', 'settings', 'shop', '{"id": "shop", "scope": "Pilot", "stage": "1a"}')
on conflict do nothing;
