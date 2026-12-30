# Visagam Building Materials

Visagam is a Tamil and English progressive web app built for a building-materials shop in Tamil Nadu. It connects the sale at the counter with the delivery, the payment and any balance the customer still owes. It works on phones and computers, including when the connection drops.

**[Open the demo](https://visagam-demo.visagambuildingmaterial.workers.dev)** · [Run locally](#run-locally) · [Run the tests](#run-the-tests)

The demo uses fictional records in your browser. No sign-in or database is required. Switch between **Owner**, **Cashier** and **Driver** in the yellow bar. **Reset** restores the sample records, and the demo starts fresh each day. Use sample information only.

![Owner’s daily overview with sales, collections, customer dues, loads and a UPI payment awaiting verification](docs/screenshots/overview.png)

## From sale to settlement

- **Make a bill.** Add materials, quantities, rates and delivery charges. Record cash, a partial payment or credit. Print a bill or receipt on 58 mm, 80 mm, A5 or A4 paper, or save a PDF.
- **Check payments.** UPI and bank transfers stay pending until the owner or deputy verifies them. The bill shows the delivery hold while payment is unverified.
- **Track deliveries.** Dispatch loads, record deliveries and follow cash collected by drivers through handover at the counter. The app also records stock, vehicle hire, JCB work and wages.
- **Follow up on credit.** View a running customer statement and group dues by age. A promised payment date pauses reminders while the balance stays visible. Preview a reminder in Tamil or English. The demo never opens WhatsApp.
- **Close the day.** Count the cash before seeing the expected amount. Export lists as CSV and save an encrypted ledger backup.

### A part-paid bill

In **Sales & bills**, open the sample bill for cement, red bricks and M-Sand. The print preview shows the delivery charge, payment and balance together.

![Demo bill in the 80 mm print preview showing three materials, a partial payment and the due date](docs/screenshots/bill.png)

### Customer dues in Tamil

Open **Dues** as the owner and select **தமிழ்**. The reminder list separates overdue accounts from payments due today and tomorrow.

![Tamil demo showing customer reminders grouped by when payment is due](docs/screenshots/dues-tamil.png)

## How it works

1. The React interface in [src/](src/) runs in the browser. A service worker caches the app, and IndexedDB keeps entries made offline. An offline sale can produce a provisional slip while it waits for a final bill number.
2. When the connection returns, [the browser store](src/store.js) retries queued entries using their original IDs. This prevents a retry from posting the same entry twice.
3. In a connected shop, the [Supabase Edge Function](supabase/functions/shop/index.ts) checks the account, device and role. It applies the [shared ledger rules](functions/ledger.js) and saves the result in [PostgreSQL](supabase/migrations/). The demo runs the rules locally on [sample data](src/practice.js).
4. The ledger stores money in paise and quantities in thousandths. Cancelling a bill or reversing a receipt adds a correction with a reason, preserving the original entry.

## Run locally

Use Node.js 24.16 or newer in the 24.x series and npm. From the repository root, run

```sh
npm ci
npm run build:demo
npm run preview:demo
```

Open [http://127.0.0.1:4180](http://127.0.0.1:4180). The demo build ignores local `.env` files and shell variables beginning with `VITE_`. Stop the preview with Ctrl+C.

For development in a fresh checkout without shop settings, run `npm run dev` and open the local URL printed by Vite.

## Run the tests

After `npm ci`, run the unit and integration tests for the ledger, permissions, sync, demo isolation and backups.

```sh
npm test
```

### Browser checks

Use Chrome or Chromium with a Tamil font installed. Set `CHROMIUM_PATH` to the browser executable if Playwright's matching Chromium is unavailable. For example, in PowerShell, run `$env:CHROMIUM_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'`.

Each command builds and serves its own local app. Run them separately from the preview.

```sh
npm run check:practice
npm run check:offline
npm run check:entries
npm run check:print
npm run check:bills
npm run check:dues
npm run check:owner
npm run check:demo
```

### PostgreSQL checks

Install PostgreSQL 17 and set `PG_BIN` to its `bin` directory. Leave `VISAGAM_TEST_DB` unset so the suite starts and removes a temporary local server. The suite tests migrations, concurrent entries, permissions and backup recovery.

```sh
npm install --no-save postgres@3.4.7
npm run check:postgres
```

### Release check

Use a fresh checkout with dummy settings. The browser check intercepts requests and uses a local stand-in. For example, create `.env.production.local` in that checkout with these test values from the fields in [.env.example](.env.example).

```dotenv
VITE_SUPABASE_URL=https://localtestonly.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_local_test_only
VITE_SHOP_ID=visagam
```

Build the release files and test them locally.

```sh
npm run build:free
npm run check:release
```

See [the CI workflow](.github/workflows/ci.yml) for the automated checks and [DEPLOY.md](DEPLOY.md) for shop setup and recovery. Keep account details, exports, recovery keys and backups out of Git.

## What still needs a shop trial

The browser tests cover print layouts. Physical receipt printing, simultaneous use on two phones with a weak signal, and the stock, wages and vehicle workflows still need field checks. The database suite runs the snapshot job directly with a stand-in for the scheduler. Confirm GST and transport document requirements with an accountant before using the printed forms.
