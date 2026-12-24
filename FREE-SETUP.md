# Visagam family deployment

Use a Supabase **Free** organization and Cloudflare **Pages Free** for a shared HTTPS address. Confirm both plans on their dashboards. The practice workspace works locally without either account. The free deployment uses Supabase Auth, PostgreSQL and one Edge Function. Cash receipts use the existing numbered books and downloadable PDFs. There is no SMS provider in this deployment.

1. Create a dedicated free Supabase project. In Authentication, disable public signups and create email/password logins for the family and staff. Confirm the owner's email in the dashboard.
2. From the project folder run `npm ci`, `npm run prepare:edge`, `supabase login`, `supabase link --project-ref YOUR_REF`, `supabase db push`, and `supabase functions deploy shop` with the Supabase CLI. The function verifies each bearer token with Supabase Auth. Private ledger tables have no browser access. Only the function accesses the database using its built-in server connection.
3. Put the project URL and **publishable** key in `.env.production.local` using `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Run `npm run build:free` and upload the contents of `dist-free` using Cloudflare Pages Direct Upload. Use the free pages.dev address. The local practice build uses `npm run build` without those environment values.
4. Sign in on the counter computer at the hosted address. Copy the user ID and device ID from the device approval screen. In the Supabase SQL editor, run the following once, replacing both placeholders. Existing rows cause the entire statement to roll back. Choose the shop's owner deliberately.

```sql
insert into visagam.records (shop,category,id,body) values
('visagam','members','OWNER_UID',jsonb_build_object('id','OWNER_UID','role','owner','active',true)),
('visagam','devices','COUNTER_DEVICE',jsonb_build_object('id','COUNTER_DEVICE','uid','OWNER_UID','active',true,'expected',true)),
('visagam','settings','shop','{"id":"shop","scope":"Pilot","stage":"1a"}');
```

5. Select Check access. Register each staff member and their phone in Shop settings. Verify a sale, an offline receipt, a reconnect, and a driver-to-counter handover on two real devices. Reconcile with the numbered books during the pilot.
6. Keep database backups outside the shop computer. With the linked CLI, use `supabase db dump --linked --data-only --schema visagam -f visagam-backup.sql`. Protect that file as financial data and test a restore into an empty test database with the migration applied. Auth accounts are separate from the ledger dump. The browser export is a report. Free-plan limits and inactivity pauses can interrupt sync; outstanding entries stay in the device queue until it can reconnect. Monitor the project's usage before expanding.

## Receipt printer

Bills and receipts print from Chrome through the printer's Windows driver. The sizes are 80 mm, 58 mm, A4 and A5. The owner chooses the default in Shop settings, and any single print can use another size.

1. Install the printer's Windows driver and print the driver's test page.
2. In Windows, open the printer's **Printing preferences**. Choose the 80 mm roll paper. If the driver offers it, choose the size whose length follows the content, and cut the paper at the end of the document.
3. Print one bill from the app. In Chrome's print window choose the receipt printer, **Scale: Default** and **Headers and footers: off**. Chrome remembers these.
4. If a long blank strip comes out after a bill, the driver is using a fixed page length. Change the paper in step 2.
5. Optional: to print without Chrome's window, make the receipt printer the Windows default printer, close every Chrome window, and start Chrome from a shortcut that ends with `--kiosk-printing`.

The app cannot see whether paper came out. After a paper jam the next print says DUPLICATE.

`npm run check:print` prints made-up bills and receipts at every size and saves the PDFs in `artifacts/print`.

## Public demo

The demo is a separate site with sample data only. `npm run build:demo` ignores every `.env` file and every `VITE_` setting on the computer, so the demo holds no Supabase settings, address or phone, and it cannot connect to the shop.

1. In Cloudflare, create a **second** Pages project from this repository. Do not use the shop's project.
2. Set the build command to `npm run build:demo` and the output directory to `dist-demo`. Add no environment variables.
3. Open the new pages.dev address on a phone. Check that the yellow Demo bar shows, make a bill, switch to Driver, then select Reset.

To try it on this computer first, run `npm run build:demo`, then `npm run preview:demo`, and open http://127.0.0.1:4180. `npm run check:demo` tests it in Chrome.
