# Visagam Building Materials

A Tamil and English shop management PWA built for a family building-materials business. It supports counter computers and field phones, with customer dues, collections, driver cash handovers and daily reconciliation.

The current family deployment uses **React, Vite, Supabase Auth, PostgreSQL, Supabase Edge Functions and Cloudflare Pages**. A separate Firebase adapter is also included. The default local build opens a **practice ledger with generated records**, stored in the browser, so reviewers can explore without access to the family account.

## Project overview

- Create bills with multiple load references and either type a new customer name or select an existing customer.
- Track part-payments, customer credit, driver-held cash, confirmed handovers and bank verification.
- Reconcile numbered receipts and daily cash, with roles, device approval, audit entries and locked daily closes.
- Queue device events in IndexedDB during outages and submit them to the server after reconnecting. The server checks permissions and posts ledger changes transactionally.
- Include staged workflows for material trips, godown stock, JCB work, wages and vehicle costs.
- Switch between Tamil and English, use mobile navigation, and print bills, receipts and statements through the browser.

The shared deployment is available at [Visagam Building Materials](https://visagam-building-materials.pages.dev). It requires an approved family or staff account. Reviewers should use the local practice workspace below.

## Architecture and validation

`src/` contains the React interface, IndexedDB queue and cloud adapters. `functions/ledger.js` contains the shared business rules. `supabase/functions/shop/` authenticates requests and applies those rules inside PostgreSQL transactions, with a shop-level transaction lock. `supabase/migrations/` defines the private ledger storage. `tests/` exercises ledger rules, and `scripts/browser-check.mjs` checks the practice UI.

This is an actively developed pilot. Automated tests provide evidence for the scenarios they cover. Real-device offline reconciliation, access controls, opening balances and a backup restore must also pass before operational rollout. The Supabase deployment does not provide SMS receipts. Statutory invoice and transport-document applicability requires accountant review.

Credentials, local environment values, generated deployment archives, logs and financial exports are excluded from this repository. Configure your own backend for a shared deployment.

## Try it locally

For your family's free shared deployment, use [the Supabase Free setup](FREE-SETUP.md).

Use Node 22.12+ and npm. From this folder run:

```sh
npm ci
npm run build
npm run preview
```

Open the printed localhost address. Load it once while online to cache the app. Use the browser's install option if available. Production builds support offline reopening. `npm run dev` starts the development server. A phone needs the HTTPS hosted address for installation and offline caching. Each browser's practice workspace is separate.

Try **New bill**, **Record payment**, **Confirm handover** and **Daily close**. Bills support several load references under one bill-book number. Open a bill, receipt or customer statement to print or save a PDF using the browser. Uploaded supporting documents are available in the audit entry. Amounts in the UI are rupees. Stock quantities use the material's registered unit. Set up separate catalogue units with agreed quantities before posting conversions.

## Configure a Firebase pilot (alternative backend)

1. Use a dedicated Firebase project with Firestore, email/password authentication, Hosting and the Blaze plan for Functions. Configure billing notifications in Cloud Billing. Preview with test data before connecting production. No GitHub repository is required.
2. Copy `.env.example` to `.env.local`, enter the Firebase web configuration and shop ID, then rebuild. Store server secrets separately. Install server dependencies with `npm ci --prefix functions`. Deploy Hosting, Firestore rules and Functions to the explicitly selected Firebase project.
3. Create staff sign-ins in Firebase Authentication. The first sign-in screen shows the Firebase UID and installation ID awaiting approval. With authorised Application Default Credentials and an explicit `GCLOUD_PROJECT`, initialise the first owner once with `node functions/admin.mjs bootstrap SHOP OWNER_UID DEVICE_ID`. The owner can then register members and devices in **Shop settings → Manage access**. Use individual accounts and a screen lock on each shop device. Revocation takes effect on the server. A disconnected device can retain previously downloaded records.
4. For digital receipts, configure MSG91 with a registered business sender and an approved receipt template using variables `receipt` and `amount`. Set the Functions secret `MSG91_AUTH_KEY` and parameter `MSG91_RECEIPT_TEMPLATE`. Confirm the recipient has opted in and test delivery to a shop-controlled phone. Delivery polling distinguishes provider submission from delivery. Check provider history before retrying an ambiguous failure.
5. Set `LEDGER_BACKUP_BUCKET` to a separately controlled Cloud Storage bucket. Grant the Functions service account permission to create backup objects and the recovery operator permission to read them. Set retention on the bucket. Check the last successful backup in Shop settings. The daily backup runs at 23:25 India time. Exporting a workspace from the browser is a convenience report.
6. Set up materials and approved rates, customers and limits, workers, collector assignments and numbered slip books. Import signed opening rows in **Shop settings**. The downloadable JSON example uses rupees and physical units. Record a unique source reference per row, both sign-offs, and original due dates. After interruption, importing the same rows preserves balances.
7. New live shops start at **1a / Pilot**. Run seven trading days with one counter, the owner and one driver. Compare bills, receipts, driver-held cash, payouts and bank references with the books. Check Tamil text and PDFs on the shop's devices, manually confirm applicable invoice and transport documents with the accountant, and run an isolated backup restore. The owner can enable later stages in Shop settings as each is accepted. Keep the paper slip series during the pilot.

## Daily operation

- Post sales and receipts separately, or enter cash and a numbered receipt on the bill. Digital payments await bank verification. Customer advances remain visible. Cash received by a driver stays in that driver's custody until another authorised person confirms it.
- Reserve customer credit and godown stock for a named device before an outage. Each local entry retains its user, shop, device and event ID. Reconnect and keep the app open until the pending queue drains. Rejected entries stay available for review. A device without an allowance can take payment or wait for approval before completing a credit sale.
- Enter the last used physical slip for each book, submit each device's day and count the drawer. The owner or deputy signs the final close online. The owner can explain a missing device or slip. A closed day has a permanent snapshot. Late cash receipts can be resolved in the next open day, including the case where cash was already counted.
- In 1b, enter quarry purchases, loads, freight and returns, and confirm receipts and deliveries. Filter the trip register by vehicle. In 1c, post JCB time and workers' earned wages. A payout reduces the worker's balance once. In release 2, track bookings, non-overlapping vehicle dates and vehicle costs. The fleet margin reports recorded hire and JCB earnings less recorded costs.
- Maintain numbered paper bills and dispatch slips during outages. Record observed stock discrepancies even when the remaining stock cannot cover a dispatch. Resolve differences with the owner.

## Checks

```sh
npm test
npm run build
node scripts/browser-check.mjs
```

For the browser check, install a Playwright Chromium browser or set `CHROMIUM_PATH` to a compatible Chromium executable. The check uses local practice data. It verifies desktop billing, the print view, Tamil display, offline reload, a payment, and phone-size navigation.

To exercise the backend, install the Firebase CLI and a supported Java runtime, set `GCLOUD_PROJECT=demo-visagam` and run:

```sh
firebase emulators:exec --only firestore --project demo-visagam "node functions/emulator-check.mjs"
```

This checks concurrent postings, replay handling, roles, denied direct database writes, revoked devices and restoration. To rehearse recovery from an actual backup, start a separate demo Firestore emulator, set `FIRESTORE_EMULATOR_HOST` and `GCLOUD_PROJECT` there and run `node functions/admin.mjs restore-test EMPTY_SHOP BACKUP_FILE`. It compares every restored record, including balances and signed closes, against the backup. Keep credentials, customer records and exports out of version control.

Firebase Hosting builds the shared app into dist-live via its predeploy hook. Set the web configuration in .env.production.local. The hook checks the selected Firebase project and rejects emulator or missing configuration. The local practice preview still uses dist.
