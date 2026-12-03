# MuneemX — Liquor Retail OS

White-label web app for liquor shops and liquor contractors: scan-locked billing (barcode / photo / AI label scan), Cash + UPI QR, live sales by hour and minute, stock, expenses, staff salary, day close, profit and loss, and a tamper-evident bill ledger. One platform serves many client businesses, each with its own brand.

- **Web app:** plain HTML/CSS/JS in `web/`. No build step and no framework, so it deploys to Netlify as-is.
- **Backend:** Supabase (Postgres with row-level security, Auth, Realtime, Edge Functions).
- **Android / iOS:** the same `web/` folder wrapped with Capacitor.
- **Demo mode:** if Supabase isn't connected, the app runs on sample data stored in the browser. Every demo PIN is `1234`.

---

## 1. Project structure

```
MuneemX/
├─ web/                      ← the app (Netlify publishes this folder)
│  ├─ index.html
│  ├─ css/app.css
│  ├─ js/config.js           ← Supabase URL + anon key (written by Netlify at build time)
│  ├─ js/core.js             ← state, helpers, dialogs, barcode + AI helpers
│  ├─ js/backend-demo.js     ← demo data in the browser
│  ├─ js/backend-cloud.js    ← Supabase: auth, queries, RPCs, realtime, AI
│  ├─ js/views-sell.js       ← Dashboard, Scan & Sell, receipts, Bills
│  ├─ js/views-manage.js     ← Inventory, Expenses, Staff & Salary, Reports, Settings
│  ├─ js/views-admin.js      ← Platform admin: clients, plans, roadmap
│  ├─ js/app.js              ← boot, sign-in, navigation
│  ├─ manifest.webmanifest, sw.js, icons/   ← installable PWA
├─ supabase/
│  ├─ migrations/            ← schema, security, functions, master catalog (run in order)
│  ├─ setup/all-in-one.sql   ← the same migrations in one file for the SQL Editor
│  ├─ setup/make-me-platform-admin.sql
│  ├─ functions/ai-scan/     ← Edge Function: AI label scan (Claude vision)
│  └─ functions/invoice-scan/← Edge Function: AI reads purchase invoices
├─ scripts/write-config.mjs  ← Netlify build step
├─ netlify.toml
├─ capacitor.config.json     ← Android / iOS wrapper
└─ package.json
```

## 2. Try it locally (demo mode)

Open `web/index.html` in a browser, or run a local server:

```bash
npm run dev            # serves web/ on http://localhost:5173
```

Pick a workspace and a person, then enter PIN `1234`. Add `?demo=1` to any URL to force demo mode, even after Supabase is connected.

## 3. GitHub

```bash
cd MuneemX
git init && git add . && git commit -m "MuneemX v0.1"
git branch -M main
git remote add origin https://github.com/<you>/MuneemX.git
git push -u origin main
```

## 4. Supabase (database, logins, live updates)

1. **Create a project** named `MuneemX`. Choose the **Mumbai (ap-south-1)** region for speed in India.
2. **SQL Editor → New query →** paste all of `supabase/setup/all-in-one.sql` and click **Run**. This creates every table, the security rules, the billing functions and the 68-product master catalog.
3. **Authentication → Sign In / Providers → Email:**
   - **Turn OFF "Confirm email".** This is required. Staff log in with a username and PIN, which become an internal address like `ravi.royal-spirits@staff.muneemx.app`. Those addresses can't receive e-mail, so confirmations would fail and bounce.
   - Minimum password length: keep it at **6**. Staff PINs are 6 digits.
4. **Authentication → URL Configuration:** set **Site URL** to your Netlify address (for example `https://muneemx.netlify.app`).
5. **Make yourself platform admin:**
   - Create your own login in Supabase → **Authentication → Users → Add user → Create new user**: your e-mail, a password, and tick **Auto Confirm User**. Keep this login only for the platform. Don't use it to create a shop workspace.
   - Run `supabase/setup/make-me-platform-admin.sql` with your e-mail in it.
6. **Project Settings → API:** copy the **Project URL** and the **anon public** key. You need both for Netlify.
7. **AI label scan (optional, can be done later)** with the Supabase CLI:
   ```bash
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   npx supabase functions deploy ai-scan
   npx supabase functions deploy invoice-scan
   npx supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
   ```
   The key comes from https://console.anthropic.com. Each scan is one paid API call. Barcode scanning works without it.

## 5. Netlify (hosting)

1. **Add new site → Import from Git →** choose the `MuneemX` GitHub repo. The build settings are read from `netlify.toml`: publish `web`, command `node scripts/write-config.mjs`.
2. **Site configuration → Environment variables →** add:
   - `SUPABASE_URL` = your Project URL
   - `SUPABASE_ANON_KEY` = your anon public key
3. **Deploys → Trigger deploy.** The build log should say `MuneemX: cloud mode → https://…supabase.co`.
4. Optional: rename the site to `muneemx` and add a custom domain.

Every `git push` to `main` redeploys automatically.

## 6. First run in cloud mode

| Who | How they get in |
|---|---|
| **You (platform admin)** | **Owner / Admin** tab → your e-mail and password → **Clients** screen |
| **New client (created by you)** | **Clients → New client** → enter business details, owner e-mail, temporary password and approval PIN. The owner then signs in on the **Owner / Admin** tab. |
| **New client (self sign-up)** | **New business** tab → e-mail and password → set-up form (name, workspace code, first shop, approval PIN) |
| **Managers & salesmen** | The owner adds them in **Staff & Salary → Add staff** (username + 6-digit PIN). They sign in on the **Staff PIN** tab with the workspace code, username and PIN. |

Then follow the owner's first-day checklist: branding → shops and UPI IDs → sale-lock policies → staff → catalog → **Stock inward** for opening stock → a test bill.

Counter devices remember the workspace code. You can also share a link like `https://muneemx.netlify.app/?w=royal-spirits`, which opens straight to that client's branded sign-in.

## 7. Android and iOS (Capacitor)

The app is ready to wrap. On your computer (Node 20+, Android Studio and/or Xcode):

```bash
npm install
npm run build          # writes web/js/config.js (set SUPABASE_URL / SUPABASE_ANON_KEY in your shell first)
npm run android        # creates android/ and opens Android Studio → Run / Build APK
npm run ios            # macOS only: creates ios/ and opens Xcode
```

After any change in `web/`, run `npx cap sync`. Suggested native upgrades for v2:
- `@capacitor-mlkit/barcode-scanning` for live camera scanning;
- a Bluetooth ESC/POS printer plugin for 3-inch receipts;
- `@capacitor/preferences` to remember the counter's workspace.

## 8. Scanning, language and theme

- **USB / Bluetooth scanners** act like a keyboard. On Scan & Sell they work anywhere on the screen, even if the scan box lost focus.
- **Camera**: the **Camera** button on Scan & Sell, Stock inward, Transfer and Link barcodes scans live with a phone or webcam. It uses the browser's built-in barcode reader (Chrome / Android), falling back to ZXing on other browsers such as iPhone Safari. The site must be opened over https, which Netlify does.
- **Real bottle barcodes**: the master catalog ships with sample barcodes. The first time a real bottle is scanned, tap **Link to a product**, or use **Inventory → Link barcodes** to teach a whole carton quickly. Salesmen need a manager PIN to link. Links are per workspace (table `product_barcodes`).
- **English / हिन्दी**: the **हिं / EN** button in the top bar and on the sign-in page. Translations live in `web/js/i18n.js` (`HI` dictionary + `HI_RX` patterns). Add a line there to translate new text. Product names, shop data and numbers stay as entered.
- **Light / dark**: the sun/moon button. It follows the phone's setting until changed, and the choice is remembered per device.

## 8a. Cartons, transfers and reports

- **Carton barcodes**: in **Link barcodes** (or the first time an unknown code is scanned on Stock inward / Transfer) choose **A carton / case** and enter the bottles per carton (defaults: Full 12, Half 24, Quarter 48, Pint 12, Can 24). After that one scan of that carton adds the whole carton; a bottle barcode still adds one bottle.
- **Stock inward**: scan cartons or bottles, edit cartons + loose bottles per line, then **Receive into stock**. Tick **Instant mode** to put each scan straight into stock.
- **Main store**: Settings → Shops → pick the ★ main store / godown. Transfers start from it by default.
- **Transfer**: owner (any shop) or a shop's manager (from their own shop) moves cartons/bottles to another shop. Stock leaves the sending shop and lands in the receiving shop in one step, with a `TRF-…` ref, an audit entry, and *Transfer in / Transfer out* columns in the Daily register.
- **Reports → Sales report**: Today / Yesterday / This week / Last 7 days / This month / Last month / Custom, any shop or all. One-click **PDF**, **Excel** (8 sheets: summary, daily, shops, products, salesmen, every bill, expenses, stock moves), **Print**, and **WhatsApp to owner** (shares the PDF on phones that allow it; otherwise downloads it and opens WhatsApp with the summary to the number in Settings → Owner WhatsApp number).
- **Reports → Stock movements**: every receipt, transfer and adjustment by date, with a drill-down per ref.

## 8b. Desi liquor and non-liquor items

- **Inventory → Product catalog → Product type**: *Liquor (has barcode)*, *Desi / no barcode*, or *Water, soda, snacks*.
- Desi and other items without a barcode get a short manual code (**Auto** gives the next free one: D101, D102… / X501, X502…). Type or scan that code in Scan & Sell, Stock inward and Transfer.
- **Label** prints sticker sheets with a real Code 128 barcode of the code, so normal scanners read them.
- **Scan & Sell → Quick scan** shows only products that are in stock at that counter; manual-code items are always listed first.

## 8c. Find product photo (AI)

**Find photo (AI)** in *Enroll a product* and *Edit product* looks up a photo for the brand/variant you typed (edge function `product-photo`).
- With the `ANTHROPIC_API_KEY` secret set: Claude searches the web, the function reads the product pages, and Claude keeps only photos that clearly show that exact product. Up to 4 choices; tap one to use it.
- Without the key it still tries free sources (Wikimedia Commons by name, Open Food Facts by barcode).
- Set the key: Supabase → Edge Functions → Secrets → `ANTHROPIC_API_KEY`. The same key turns on *Fill from label photo* / AI scan.

## 8d. Client plans & billing (platform admin)

Sign in as the platform admin → **Clients**.
- **Plans (default prices):** Starter ₹3,999 · Pro ₹4,999 · Ultra ₹6,999 · Max ₹9,999, ₹999 per extra branch. **Edit** changes a plan's default price, branch price, login limit, AI limit and features.
- **Plan & billing** per client: plan, *custom* monthly price, extra branches and branch price, billing cycle (monthly / quarterly / half-yearly / annual — standard 0 / 5 / 10 / 15% off), *custom* discount % and extra ₹ discount, GST, start / valid-till dates, status (trial / active / cancelled), grace days, login limit override, extra features. A live quote shows the total and can be copied or sent on WhatsApp.
- **Record a payment** (amount, date, mode, UTR, months to extend) — moves *valid till* forward and keeps a payment history.
- The app follows the plan: features outside the plan are hidden; staff-login and shop limits are checked in the database; after *valid till* + grace days the client becomes read-only (no new bills, stock, expenses). Owners see their plan and payments in **Settings**, and a banner 7 days before expiry.
- New clients start on a 14-day trial of the chosen plan.

## 8e. Stock health, suppliers, customers

- **Inventory → Stock health:** per shop — out of stock, running low (≤ 3 days left), order list (keeps 7 days of stock, rounded to cartons for fast movers), dead stock (in stock, no sale in 30 days) and slow movers. Copy / WhatsApp / Excel the order list, or *Receive this order* to pre-fill Stock inward. The dashboard shows the counts. Days are set in Settings → Stock alerts & loyalty.
- **Inventory → Suppliers** (Pro and above): supplier list with opening balance, purchases (pick the supplier and invoice amount in Stock inward), payments, running ledger and balance due, WhatsApp statement. Cash paid from a shop counter is deducted in Day close.
- **Customers** (Pro and above): every customer added to a bill — visits, lifetime spend, favourite product, Silver / Gold / Platinum tier (₹25k / ₹1L, editable), udhar due and for how many days, defaulter flag (warned at billing and shown in Udhar).

## 9. How security works

- **Data isolation:** every table has row-level security. A client can only read its own workspace. A salesman sees only his own bills, and a manager only his own shop.
- **Protected operations:** bills, voids, stock changes, transfers, counts and salary run only through database functions. These check the role, the shop, stock, MRP, scan-lock policy and the manager's approval PIN on the server, so the browser can't bypass them.
- **Approval PINs** are bcrypt-hashed in `member_secrets`. That table has no read access from the app at all.
- **Tamper-evident bills:** each bill's SHA-256 lock code chains to the previous bill. **Bills → Verify ledger** recomputes the chain on the server.
- **Owner limits:** owners can rebrand, but only the platform admin can change a client's plan, status or workspace code.

## 10. Known limits of v0.1

- Platform admin's **Open workspace** is read-only in cloud mode. Writes require being a member.
- The dashboard loads the last 40 days. Older bills load on demand when you pick an older date.
- The master catalog MRPs are **samples**, and MRPs differ by state. Edit them, or add your own products, before going live.
- Plan prices in **Clients → Plans** are suggestions only.
- No offline billing yet. Planned: queue bills on the device and sync them later.

## AI scan of purchase invoices (Inventory → Stock inward, Ultra/Max)
- Tap **AI scan purchase invoice**, take photos (up to 6 pages) or pick a PDF of the depot / supplier bill.
- AI reads supplier, invoice no., date, total and every line (cases → bottles, rate, MRP) and matches each line to your catalog.
- Review screen: fix the product, bottles or cost per line; unmatched lines become **new products** (brand + MRP required; desi gets a D-code, water/soda/snacks an X-code, liquor an EAN if the invoice has none).
- One tap: new products go into the catalog, cost prices of matched products are updated (optional), stock is received, and the purchase is added to the supplier ledger (new supplier created if needed).
- Needs the same `ANTHROPIC_API_KEY` secret. Demo mode shows sample lines.

## AI credits & top-up packs
- Every AI action uses credits (1 credit ≈ ₹3.5 of AI cost): label scan / add product from photo = 1, invoice scan = 3 (+1 per page after the 2nd), AI photo finder = 3.
- Monthly credits per plan: Ultra 150, Max 400, plus 50 per extra branch (edit in Admin → Plans). A custom number can be set per client in *Plan & billing*.
- Monthly credits reset on the 1st (India time). Top-up packs (100 / 250 / 500 credits for ₹1,199 / ₹2,899 / ₹5,799 + GST) are added by the platform admin in *Plan & billing → AI credits*; they never expire and are used after the monthly credits.
- Enforced on the server: the AI edge functions call `ai_take` (service role) before Claude and `ai_refund` if the AI call fails. Owners see usage in Settings → AI credits.

## AI Manager (Ultra / Max — owner & manager)
- **Daily report per shop:** yesterday's sales vs the 7-day average, stock alerts, purchase plan, offers live now.
- **Stock alert:** any product that sells but has less than 20% of the stock needed for the "keep stock for" days (Settings) is flagged — red badge on the menu, banner on the Dashboard, a pop-up once a day, and a WhatsApp alert button.
- **Purchase plan:** what to buy in full cartons from the daily sales rate; WhatsApp / copy / "Receive this order" (fills Stock inward).
- **AI advice (2 credits, saved once a day per shop):** headline, trend, to-do list, carton suggestions and festival / event offers that can be created with one tap. Made automatically on the first visit each day (can be switched off).
- **Pricing & offers:** rules for an everyday price, time of day (e.g. after 8 PM, crossing midnight works) and festival / event dates, for all products, categories or chosen products. Rules add up and the bill applies them automatically as an "offer" discount. The price never goes above MRP (selling above the printed MRP is illegal in India) — a "raise" rule only removes a discount.
- Scan & Sell: the AI label scan was removed from billing; the bill shows a live date & time clock.
