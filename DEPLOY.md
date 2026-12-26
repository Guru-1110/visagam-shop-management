# Put the shop app online

Do the steps in this order. Do them in the evening, after the day is closed. You need about one hour.
Every step says what you must see. If you do not see it, stop and go to **step 9**.

Never run `supabase db push`. The database is changed only by pasting the SQL files, as in step 2.

Words used below:

- **YOUR_REF** is the short code of your Supabase project. It is in the address of the dashboard: `supabase.com/dashboard/project/YOUR_REF`.
- **PowerShell** is the Windows window for commands. Open it and go to the project first:

```powershell
cd "D:\Visagam Building Materials"
```

## 0. Get ready

1. In PowerShell, `node -v` must show **v24.16.0 or newer**. If it is older, install the newest version 24 from https://nodejs.org. Version 24.15.0 has a fault on Windows that can stop a command without a message.
2. On **every** phone and computer, open the app with internet and wait until the line "device entries awaiting sync or review" is gone.
3. In PowerShell:

```powershell
npm ci
npm test
```

You must see `fail 0`.

## 1. Take a backup

1. Open the live app as the owner → **Shop settings** → **Encrypted backup**. Type a password of 14 letters or more. The file goes to Downloads.
2. Write the password on paper. Without it, nobody can open the file.
3. Save the same password in a text file, for example `D:\visagam-backup\password.txt`, and move the backup file next to it.
4. Check that the file opens. This only shows totals. It changes nothing:

```powershell
node scripts/restore-backup.mjs "D:\visagam-backup\BACKUP-FILE.json" "D:\visagam-backup\password.txt"
```

You must see **The backup opens. Its totals:** and numbers that fit your shop.

5. Copy the backup file to a USB drive. Keep the password in another place.
6. Delete `password.txt` when the whole update is finished.

## 2. Change the database

1. Open the Supabase dashboard → your project → **SQL Editor** → **New query**. Paste this and select **Run**. It only looks:

```sql
select to_regclass('visagam.records') is not null as file_001,
       to_regclass('visagam.daily_snapshots') is not null as file_002,
       to_regclass('visagam.epoch') is not null as file_003;
```

2. For each file that says **false**, in the order 001, 002, 003: copy the file, paste it in a **New query**, select **Run**.

```powershell
Get-Content -Raw -Encoding UTF8 supabase\migrations\001_shop.sql | Set-Clipboard
Get-Content -Raw -Encoding UTF8 supabase\migrations\002_daily_snapshots.sql | Set-Clipboard
Get-Content -Raw -Encoding UTF8 supabase\migrations\003_small_syncs.sql | Set-Clipboard
```

For this update you probably need only **003**. Supabase may warn that the query is "destructive", because the file contains the word `drop trigger`. It removes only its own trigger and makes it again. No shop record is changed. If you ever run 002 again, run 003 again after it.

3. Run the query from point 1 again. All three must say **true**.
4. Open the live app. It must still work as before. The old app and the old server both work with the changed database.

## 3. Put the new server online

1. Sign in to Supabase. A browser window opens:

```powershell
npx supabase@3.8.0 login
```

2. Save the server that is online now, so you can go back:

```powershell
New-Item -ItemType Directory -Force "..\visagam-old-server\supabase"
Copy-Item supabase\config.toml "..\visagam-old-server\supabase\"
npx supabase@3.8.0 functions download shop --remote=YOUR_REF --use-api --workdir "..\visagam-old-server"
Get-ChildItem -Recurse "..\visagam-old-server\supabase\functions" -Name
```

The list must have `shop\index.ts` and a `ledger.js`. If it does not, open the dashboard → **Edge Functions** → **shop** → **Code** and save the files from there. Do not go on without this copy.

3. Put the new server online:

```powershell
npm run prepare:edge
npx supabase@3.8.0 functions deploy shop --remote=YOUR_REF --use-api
```

It shows the target project and asks you to confirm. Check that the code is **your** project's code, then say yes.

4. Open the live app (still the old app). Wait one minute. It must sync without a message. The new server works with the old app too.

## 4. Put the new app online

1. Check that `.env.production.local` in the project folder has the project address, the key that starts with `sb_publishable_`, and the shop's address and phone. `.env.example` shows the names. Never put a secret key there.
2. Make the app and check it on this computer. The check does not contact the shop:

```powershell
npm run build:free
$env:CHROMIUM_PATH = "C:\Program Files\Google\Chrome\Application\chrome.exe"
npm run check:release
```

You must see two lines that start with `PASS`.

3. Open the Cloudflare dashboard → **Workers & Pages** → the shop's project → **Create a new deployment** → **Production**. Drag the folder `D:\Visagam Building Materials\dist-free` into the box. Select **Save and deploy**.
4. On each phone, stay online. Open the app, close it fully, then **open it a second time**. The first visit may show the old app or an error while the phone downloads the update. The new app shows **Try with sample data** under the page title. If needed, wait a few seconds online and reopen it. **Do not clear site data.** The phone may have entries waiting to sync.
5. **Reload** the page. Check that the shop opens and an old bill shows the same amounts as before.
6. Close the app fully, switch on **airplane mode** with Wi-Fi off, then open the app again. The shop and the same bill must open without a connection. Turn airplane mode off and check that sync resumes.

## 5. First setup

**Sign-ins**

1. Supabase dashboard → **Authentication** → **Sign In / Providers**: new users must **not** be able to sign up by themselves.
2. **Authentication** → **Users** → **Add user**: one email and password for each person. Never share one sign-in.

**The first owner.** Skip this if the owner can already open the app.

1. The owner signs in on the counter computer. The page shows a **User ID** and a **Device ID**.
2. Open `supabase\setup\first-owner.sql` in Notepad. Replace `OWNER_USER_ID` and `COUNTER_DEVICE_ID` everywhere with these two IDs. Paste it in the SQL Editor and run it once.
3. Select **Check access** in the app.

**Staff and phones.** For each person:

1. They sign in on their own phone. The page shows their two IDs. They can send you a photo of it.
2. The owner opens **Shop settings** → **Manage access**, adds the person (User ID, name, role) and then the phone (Device ID, name).
3. They select **Check access**.

**Settings.** The owner opens **Shop settings** → **More actions** → **Shop settings**:

| Setting | Start with |
| --- | --- |
| Ask the owner before giving credit | Off |
| Hold delivery until payment is verified | On |
| Credit limit for new customers | Your choice. It only gives a warning |
| Days to pay for Pay later | Your choice |
| Print size | 80 mm for the receipt printer |
| Stage | **1a** shows bills, payments, dues and the daily close. **1b** adds deliveries and stock, **1c** adds wages, **2** adds vehicles and hire. Go one step at a time |

**For the tests in steps 6 and 7,** add one material (**Material setup**), one slip book for yourself (**Assign slip book**), and one customer called `Test` with **your own** WhatsApp number (**Customer account**).

## 6. Check both WhatsApp messages using your own number

1. On the owner's phone: **New bill** → customer `Test` → **Pay later** → due date today → **Save entry**.
2. Select **Send on WhatsApp**. Compare the **தமிழ்** and **English** tabs. The customer name, bill number, amount and due date must match.
3. Tap **Send in Tamil**. WhatsApp must open a chat with **your own number** and just the Tamil message. Check the Tamil letters before pressing **Send** in WhatsApp.
4. Return to the app. The window must still be open, with a tick and time beside Tamil. The tick means you opened WhatsApp. The app cannot confirm delivery.
5. Tap **Send in English**. Check the English message, send it to yourself and return. Both languages should now have a tick and time.
6. Repeat from **Dues** → `Test`. Both openings should appear together in one reminder for the day in **Shop settings** → **Audit log**.
7. Test one UPI payment: **Record payment** → `Test` → UPI. The message must say the money is being verified. Then select **Verified** on the home page. The next message must show it as paid.

If the wrong chat opens, check the customer's number. Ten digits are taken as an Indian number.

## 7. Test the receipt printer

1. Install the printer's Windows driver. Print the driver's own test page.
2. Windows → the printer → **Printing preferences**: choose the 80 mm roll. If there is a choice, take the size that follows the length of the content, and cut at the end of the document.
3. In the app open the bill of `Test` → **Print / Save PDF**. In Chrome's window choose the receipt printer, **Scale: Default**, and **Headers and footers: off**. Chrome remembers this.
4. Check on paper: nothing is cut off at the right side, Tamil letters are correct, the paper is cut after the last line, and the bill says **do not deliver** when a UPI payment is not verified.
5. Print the same bill again. It must say **DUPLICATE**.
6. If a long empty strip comes out, the driver uses a fixed page length. Change it in point 2.
7. Optional, to print without Chrome's window: make the receipt printer the Windows default, close all Chrome windows, and start Chrome from a shortcut that ends with `--kiosk-printing`.

## 8. Start with real records

Do this once, just before the first real day.

1. If the app has only test records, you can start clean. **This removes all test bills, payments, customers, materials and slip books. It keeps the staff, their phones and the settings.** First download a new **Encrypted backup** (step 1). Within one hour, paste `supabase\setup\start-clean.sql` in the SQL Editor and run it. Never do this after the first real bill.
2. Add the materials with today's rates, and one slip book for each person who takes money.
3. **Shop settings** → **Import customers and old dues**. Download the example file, fill it in Excel, save it as **CSV UTF-8**, and choose it. Check the preview and the total with your book. If one row is wrong, nothing is saved.
4. Count the cash. **Opening balance** → **Drawer** → the counted amount. For stage 1b, add **Godown stock** too.
5. Keep the paper books for the first 7 days, and compare them with the app every evening.

## 9. If something fails

Go back in this order. Stop when the shop works again. No entry is lost: phones keep what they could not send.

**The new app does not work.** Cloudflare → the shop's project → **Deployments** → the deployment before this one → **⋯** → **Rollback to this deployment**. Close and open the app two times. The old app works with the new server.

**The server gives errors.** First roll the app back as above. Then put the saved server online:

```powershell
npx supabase@3.8.0 functions deploy shop --remote=YOUR_REF --use-api --workdir "..\visagam-old-server"
```

**The database file 003 stopped with an error.** Nothing is saved when the SQL Editor shows an error. The old app and server go on working. Keep the text of the error.

There is no need to remove 003 when you go back. The old server works with it.

**Records are wrong or lost.** Do not repair them by hand. Ask everyone to stop, then:

1. Download a new **Encrypted backup**, if the app still opens. Then you also have the newest entries.
2. Choose one:
   - **Same project** (sign-ins stay the same): in the SQL Editor run `truncate visagam.records;`. This removes every record, so do it only when you hold a backup that opens.
   - **New project** (when the old one is lost): make a new free Supabase project, run the files 001, 002 and 003 as in step 2, and add the users as in step 5.
3. Supabase dashboard → **Connect** → **Session pooler** → copy the address. Then in PowerShell:

```powershell
npm install --no-save postgres@3.4.7
$env:VISAGAM_DB = "PASTE THE ADDRESS HERE, WITH THE DATABASE PASSWORD IN IT"
node scripts/restore-backup.mjs "D:\visagam-backup\BACKUP-FILE.json" "D:\visagam-backup\password.txt"
Remove-Item Env:VISAGAM_DB
```

It works only on an empty database. It compares every record and every total, and saves nothing if one is different. You must see **Restored**.

4. Only for a new project: do step 3 (server) and step 4 (app, with the new address and key), then **The first owner** in step 5. Add the staff and their phones again, and give each person a new slip book, because their IDs are new.

## Every week

- Download an **Encrypted backup** and copy it to a USB drive. Shop settings shows the date of the last one.
- The database also makes a copy every night at 11:25 PM and keeps 7 days. It is in the same project, so it does not replace your own backup.
- A free Supabase project can be paused when nobody uses it for some days. Open the dashboard to start it again. Entries wait safely on the phones.

## The public demo

The demo is a separate site with made-up data. It has no server and none of the shop's settings.

```powershell
npm run build:demo
npm run preview:demo
```

Open http://127.0.0.1:4180 to try it. To put it online, make a **second** Cloudflare Pages project and drag the folder `dist-demo` into it. Do not use the shop's project.
