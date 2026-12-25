# Visagam Building Materials

A shop app in Tamil and English, built for a building-materials shop in Tamil Nadu. It runs in the browser on a counter computer and on phones, and it keeps working when the signal is lost.

It replaces loose notes for daily work: bills, customer dues, cash and UPI payments, deliveries, and closing the day.

## What it does

- **Bills.** Several items on one bill, for materials and JCB work. Every bill gets its number from the server, with no gap and no repeat. Bills and receipts print at 80 mm, 58 mm, A4 and A5.
- **Credit.** A cashier can bill on credit at once. The app warns about overdue dues and the credit limit, and the owner sees a list of the credit given today. The owner can choose to be asked first.
- **UPI and Bank payments.** These start as "Not verified". Only the owner or deputy can verify them. Until then the money does not count as paid, and the bill says not to deliver.
- **Dues.** Dues by age, a statement with a running balance, promises to pay, and WhatsApp reminders in Tamil or English. The app writes the message and opens WhatsApp. A person sends it.
- **Cash.** Numbered receipt books, cash held by drivers, handovers, and a daily close where the cash is counted before the app shows what it should be.
- **Lists.** Customers and old dues come in from a CSV file. If one row is wrong, nothing is saved. Customers, bills, payments and dues go out as CSV files.
- **Backup.** The owner downloads an encrypted file. A tested command restores it into an empty database and compares every record and total.
- **More modules.** Stock, trips, workers' wages, vehicles and hire are built and have tests, but they need a trial in the shop first.

## Try it

You need Node 22.15 or newer. On Windows, use Node 24.16 or newer: version 24.15 has a fault that can stop a program without a message, which makes a test fail by chance.

```sh
npm ci
npm run build:demo
npm run preview:demo
```

Open http://127.0.0.1:4180. The demo has made-up customers and no server. Switch between owner, cashier and driver in the yellow bar.

## How it is built

| Part | Where |
| --- | --- |
| Screens (React, Vite) | `src/` |
| Shop rules, one copy for the app and the server | `functions/ledger.js` |
| Server (one Supabase Edge Function) | `supabase/functions/shop/` |
| Database (PostgreSQL) | `supabase/migrations/` |
| Tests | `tests/`, `scripts/*-check.mjs` |

- **Entries are never changed or deleted.** A correction is a new entry with a reason.
- **Money is in whole paise and quantities in thousandths,** so nothing is lost by rounding.
- **The server decides.** It checks the person, the phone and the role for every entry, and saves it in one database transaction. Browsers cannot read the tables.
- **An entry has its own ID,** so sending it again after a lost signal saves it only once.
- **Offline entries wait on the phone** (IndexedDB) and are sent when the signal is back. One that the server cannot accept goes to the owner for review.
- **Phones get only what changed.** On a made-up ledger of 90 days, a sync after one new bill uses about 4 KB.

It fits in the free plans of Supabase and Cloudflare Pages.

## Tests

```sh
npm test                 # rules, roles, server function, messages, backup
npm run check:practice   # and offline, entries, print, bills, dues, owner, demo
npm run check:postgres   # the server and SQL files on a real PostgreSQL
npm run check:release    # the production files, before they are uploaded
```

The `check:` commands open the app in Chrome. Set `CHROMIUM_PATH` to Chrome if Playwright's own browser is not installed. They use made-up data and never contact a live shop.

`check:postgres` needs `npm install --no-save postgres@3.4.7` and one of these: `PG_BIN`, the `bin` folder of PostgreSQL 17, or `VISAGAM_TEST_DB`, a test server on the same computer. It sends one entry 50 times at once, lets two phones save together, tries every action as every role, and restores a backup.

GitHub runs all of these for every push, except `check:release`, which needs the shop's settings.

## Not tested yet

- A real printer, and two real phones on a weak signal in the shop.
- The nightly copy inside Supabase is tested without its timer (`pg_cron`).
- GST invoices and transport documents need an accountant's advice.

## Put it online

[DEPLOY.md](DEPLOY.md) has every step: backup, database, server, app, first setup, and how to go back.

Settings, keys, backups and shop records are never in this repository.
