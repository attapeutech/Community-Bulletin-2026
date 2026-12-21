# Handoff: 2026-10-22 (updated 2026-12-20)

## Where things stand

- **Branch:** everything is merged into `main`. Work goes on a short-lived branch per change and is merged by PR; `gh` isn't installed locally, so PRs are opened from the GitHub link that `git push` prints.
- **Production:** deployed from `main` in Coolify (manual **Redeploy**; auto-deploy is not on). The deploy succeeded, and login and ad renewals work.
  - On 2026-10-27 a Redeploy kept serving an older build until the app's **Git Source** settings were saved again (Branch `main`, Commit SHA `HEAD`) and it was redeployed. If a deploy doesn't show a merged change, check those two fields and the commit line in the deployment log.
- **Database:** moved from the Coolify Postgres container to **Neon** (Postgres 18, `us-east-2`).
  - Data was copied with `pg_dump` / `pg_restore` (14 tables: users, ads, payments, sessions, locations, geography, etc.).
  - Coolify's `DATABASE_URL` now points to the Neon **pooled** connection string.
  - Verified after cutover: two ad renewals on 2026-10-23 were written to Neon (payments 55 → 57).
- **Socket.io:** runs inside the main Next.js server (`server.ts`, port 3000). No separate service is needed.

## 2026-10-28 summary

- **Stripe is live.** Coolify has the live `STRIPE_SECRET_KEY` and a live-mode `STRIPE_WEBHOOK_SECRET`. The account (**Bulletin Board**, `acct_1QVftJIAfIVqJj1P`) shows card payments as Active.
  - Its public business name is now **Community Bulletin** (it showed "ADS EZ").
  - Stripe's review was still in progress.
  - **Open task:** provide the tax ID (EIN), or Stripe pauses payouts to our bank on 2026-11-27 or after $600 in volume.
- **Live webhook events:** `checkout.session.completed` and `checkout.session.async_payment_succeeded`, sent to `/api/payments/stripe/webhook`.
- **Webhook fix:** the webhook now records a payment only when `payment_status` is `paid`. Bank payments offered through Link complete as "unpaid" and are recorded on `async_payment_succeeded`. Before this, it marked any completed checkout as paid.
- **First live test passed at Fast Eddies:**
  - a $10 real card payment, recorded once
  - Approve put the ad on the store TV
  - admin cancel refunded it (Stripe live refund `re_3UV…`) and removed it from the screen
  - no owner earnings were created (Fast Eddies is admin-owned)
  - the cancelled test ad "Test--please ignorer!!!" stays in the database as history
  - Fast Eddies was set back to $100
- **Pricing is $100 per 4 weeks** (28-day runs); see "4-week pricing" below.
- **Live Ads frame fix:**
  - the display screen's logo and Home links use `target="_top"`
  - `LeaveFrame` (`src/components/layout/LeaveFrame.tsx`, in the root layout) moves any non-display page out of a frame
  - before this, tapping Home inside the Live Ads full-screen view loaded the site inside the iframe, where Stripe checkout can't open
- **This computer** (the second dev machine) was synced to `main`. Its `.env.local` now uses `sslmode=verify-full`, but it still lacks the Google sign-in variables.

## 2026-12-20 summary

- **Community ads** (PR #203, migration `0037_community_ads` applied to Neon: 38 migrations; deployed). Admins post an ad for a nonprofit at no charge, running until an event date.
  - **How:** Post a New Ad → Review step → tick **Post as a community ad** (admins only) → Organization + **Runs until** → **Post community ad**. Then **Approve community ad** in the Admin Panel or Review Ads.
  - **Stored** as payment status `free` with `ads.community_org` set (the organization). So, like an owner's free ad, it only fills screen spots paying advertisers haven't taken (`onScreen`), has no payment row, and stays out of Revenue, Earnings and Sales Tax. The advertiser on record is the admin who posted it.
  - **Rules** (`src/lib/free-ads.ts`): ends at 11:59 PM Pacific on the picked date (`endOfPacificDay`), at most `MAX_COMMUNITY_AD_DAYS` (180) ahead; up to `MAX_COMMUNITY_ADS_PER_STORE` (2) per store, running or waiting, separate from the owner's 3 free ads (`freeAdSpots` and the owner limit ignore community ads); never extended by the daily job; renewing is refused (post a new one); no approval notice or email. Admin Panel badge "Community · no charge" with the organization's name.
  - Also: the public ad page and My Ads now format dates in Pacific time (the server could show a late-evening end date as the next day).
  - Tested: type check, build, and 11 logic checks on an in-memory PGlite copy (dates, limits, owner limit unaffected, no extension, on screen). The form itself was first used live for the ad below.
  - **First one:** **Believe In Me** ("A Place to Call Home", a free holiday gingerbread-house activity for young people) at **Marathon**, approved 2026-12-20 5:34 PM Pacific, runs until **2026-12-31** 11:59 PM Pacific. Own design (1920×1080 flyer made from the nonprofit's photos), QR code on with their website. It was the only ad running at Marathon, and Marathon's screen checked in 3 minutes after approval. Its name was left as the default "Poster ad"; rename it in the Admin Panel (Edit) to find it easily.
- **Stripe (from 2026-12-18) still open:** Connect in live mode. See the 2026-12-18 "Next" steps.

## 2026-12-18 summary

- **Stripe is switched to the new account** (**AdsEZ LLC**, live `acct_1UeQto2a3Y3WcDFR`). Coolify has its live `STRIPE_SECRET_KEY` (Full access; "except sensitive" would block Connect and transfers), `STRIPE_WEBHOOK_SECRET` and `STRIPE_CONNECT_WEBHOOK_SECRET`. No code change. The 2026-12-14 "Switch day" steps are done except the Connect test.
  - **Webhooks** (live): "Community Bulletin payments" (`/api/payments/stripe/webhook`, Your account, 2 events) and "Community Bulletin direct deposit" (`/api/payments/stripe/connect-webhook`, Connected accounts, `account.updated`).
  - **Activation snags:** the first live Pay failed with Stripe `testmode_charges_only`. Payments and Payouts were **paused** (since 2026-11-21) until the representative's full ID number (SSN) was given under Settings → Business → Account status; it then showed **Enabled**. The dashboard had also been open in **sandbox**, where profile review and Connect onboarding can't be done; check the mode toggle first.
  - **Live test passed (2026-12-18, 8:42 PM Pacific):** "15% OFF Lao History Book", $110.50 ($100 + $10.50 WA tax), recorded paid, webhook delivery 200. Cancelled in the Admin Panel 8:50 PM: refund `re_…` recorded, ad cancelled and refunded.
  - **Old account** (Bulletin Board `acct_1QVftJIAfIVqJj1P`): its only Stripe payment is the 2026-11-13 $100 (Free Pepsi Cemitas, ended). Any refund of it must be done in the old dashboard. 0 owners had a `stripe_account_id` and there were 0 Stripe payouts, so nothing else carries over.
- **Connect: not finished, so direct deposit still doesn't work** (ad payments do).
  - In the **sandbox**, "Set up Connect" is done with business model **"You collect payments and pay recipients"** (our flow: Express accounts with only `transfers`, paid by `transfers.create`; not "merchants collect payments directly"). Stripe also made a sandbox demo "Test connected account" ($100, Stripe Test Bank); ignore it.
  - In **live**, Connect → Connected accounts still said "Connect setup almost complete", and Settings → Connect → Platform profile said "Onboarding incomplete" (Funds flow showed "Sellers will collect payments directly", Dashboard "Stripe Dashboard"). "View onboarding" there asked to switch to sandbox.
  - **Next:** in live mode, see whether "almost complete" is gone; if not, finish Setup guide → "Set up your live account". Expected platform profile: platform collects payments and pays recipients, Express Dashboard, platform responsible for negative balances. Then a store owner (or a test owner) clicks **Get paid by direct deposit**; check the owner's `stripe_account_id` is saved and the Connect webhook delivers 200. Don't create connected accounts by hand in the dashboard; the app creates them.
  - Connect branding (Settings → Connect → Onboarding interface → Branding): Community Bulletin icon and logo, navy `#1A3A5C`, coral `#E8563A`; support email shown.
- **Later:** this computer's `.env.local` can get the new account's **sandbox** keys (it points at the production database, so never live keys).

## 2026-12-14 summary

- **Stripe account switch: waiting on the EIN and bank account** from the business partner (done on 2026-12-18, see above). No code change is needed for the switch.
  - **New account:** **AdsEZ LLC** (live `acct_1UeQto2a3Y3WcDFR`; its sandbox is `acct_1UeQNsFFPzvm9Fc7`). Verified on 2026-12-14, but the EIN and bank account aren't in yet. Don't switch before both are in: without an EIN Stripe pauses payouts or charges after a limit (the old account's 2026-11-27 trap), and without a bank account the money can't be paid out.
  - **Stripe's Setup guide:** only **Verify your account** matters. Skip "Set up payments" and products (the app makes its own Checkout with `price_data`), invoices, Treasury and the Stripe plan. **Leave Stripe Tax off:** the app adds each store's WA sales tax itself, so Stripe Tax would charge it twice.
  - **Can be done now:** Connect set up as before (platform, Express accounts, Stripe-hosted onboarding) with the **platform profile** finished (that's what blocked direct deposits on the old account), and Public details: business name and statement descriptor "Community Bulletin", support email and phone.
  - **No old-account fallback** (decided 2026-12-14): the old account has had only one real Stripe customer (Cemitas Tepeaca at Fast Eddies). Their ad has ended and won't renew, and Fast Eddies is admin-owned, so no store earnings are owed from it. After the switch:
    - A refund of an old payment must be done in the **old** dashboard. In the app, cancelling such an ad shows "refund pending", because the app only reaches the new account.
    - Any fee lookup for an old payment that's still missing (the daily job) just logs an error.
  - **Switch day:**
    1. In the new account (live): add the EIN and bank, and finish Connect and its platform profile if not done.
    2. **Webhooks** (Developers → Webhooks, live):
       - payments: `https://communitybulletin.com/api/payments/stripe/webhook`, with events `checkout.session.completed` and `checkout.session.async_payment_succeeded` ("Your account");
       - Connect: `https://communitybulletin.com/api/payments/stripe/connect-webhook`, with event `account.updated` ("Connected accounts").
    3. At a quiet time, first check the **old** dashboard for open checkouts or payments still processing (a late payment would come through the old account's webhook, which the app would no longer accept).
    4. In Coolify, replace `STRIPE_SECRET_KEY` (live secret key), `STRIPE_WEBHOOK_SECRET` and `STRIPE_CONNECT_WEBHOOK_SECRET` (each webhook's signing secret), then Redeploy. No publishable key is used. `STRIPE_CONNECT_ENABLED=true` stays.
    5. Test: a $1 ad on a test store, then refund it from the Admin Panel; "Get paid by direct deposit" on a store owner account; and check both webhooks' deliveries return 200.
    6. Keep the **old account** open, for any refund of that one old payment.
  - **First payouts:** store-owner payouts on the 15th come from the **new** account's balance, which starts at $0. That's fine for now, since no store earnings came from the old account.
  - **This computer's `.env.local`** can later use the new account's **sandbox** test keys, so local test payments land in the new account's sandbox.
- This computer was synced to `main` (71 commits from the other dev machine, PRs #166–#197). No migrations today; Neon is still through `0036`.
- **Locations list: quick filter and pagination** (PR #200, deployed and working). On Dashboard → Locations (`/dashboard/store-owner`):
  - A search box matches store name, store #, address, city, state, zip, category and display slug, plus the store owner's name for admins. With several words, every word must match.
  - Admins get an **All / Active / Inactive (n)** switch, shown only when some locations are inactive.
  - 10 cards a page (Prev / page numbers / Next). Changing the filter or status goes back to page 1.
  - The filter bar is hidden when there's only one location. Filtering and paging run in the browser: `src/app/dashboard/store-owner/LocationsFilter.tsx` gets the cards already rendered by `page.tsx`. No API or migration change.

## 2026-12-13 summary

- **Every store has exactly one TV** (checked 2026-12-13 1:16 PM Pacific): 76 (Store-10), Chevron, Crossroads 76, Fast Eddies, M&M Mart, Marathon, New Berry Market, SAS Food Mart and Shell (`UZ0yK3`). Chevron and Crossroads 76 were then found swapped and switched back (below). Exceptions:
  - **Shell at Casino Road:** its TV (`e0803af2`) hasn't checked in since 2026-12-12 9:38 AM Pacific. A signed-in browser on the same connection (`24.19.165.247`) was showing Chevron's page. Remote in to check. **Waiting on the store owner for the Wi-Fi details** (2026-12-13).
  - **76 Lake Goodwin Store (Store-11):** the screen is still being put up. Its computer is already set up with the script; it checked in briefly on 2026-12-12 7:33–7:38 PM Pacific (`176fa76e`, over a phone hotspot) **signed in to the site**, so it won't assign itself. Before or after it goes up: sign out of the site in its Chrome, or assign it in Admin → Screens with the dropdown. It also needs to join the store's Wi-Fi once it's there.
- **Screen setup fixes** (PRs #193, #194, no migration):
  - The script **stops if PowerShell runs as a different account** from the one signed in on the screen. At SAS Food Mart the setup had gone to another account, so the screen didn't open and OneDrive still popped up.
  - **`-NewPassword`** replaces the saved automatic sign-in password. Changing a TV account's password left SAS Food Mart at the lock screen: automatic sign-in kept the old password, and with Windows 11's lockout (about 10 failed tries) even the right password was refused for a while. Typing over remote access with a sticking laptop key made it worse; use the eye icon in the password box to check.
  - **Slugs with `_`** are accepted (store slugs end in a nanoid, which can contain `_` and `-`). M&M Mart's command (`mandm-mart-lIA_zr`) used to stop at "That doesn't look like a store slug" before changing anything.
- **Mixed-up screens, found and fixed 2026-12-13:**
  - **Chevron and Crossroads 76:** the Chrome Remote Desktop names were misleading, and the two stores' TVs were briefly assigned the wrong way round on 2026-12-13 (about 12:05 PM until the swap back that afternoon). A photo of the TV inside Crossroads 76 settled it. **The real mapping:**
    - **Crossroads 76** = `3cd56d76`, connection `50.251.240.42` ("Store 9" in Chrome Remote Desktop). It has been Crossroads 76's TV since 2026-12-07, so Crossroads' views since then are right.
    - **Chevron** = `63b292e3`, connection `67.185.220.65` ("Store 8"). It had been opened on Crossroads 76's page and signed in to the site, so it never assigned itself. Each should be rerun with its own store's command so it starts on the right page.
  - Store 10's computer (`90e384a4`, `73.239.110.208`) had been set up with **Chevron's** command and had assigned itself as Chevron's TV on 2026-12-12. It now shows 76 (Store-10) and is assigned there.
  - M&M Mart's computer was rerun with **Marathon's** command on 2026-12-13 about 10:30 AM, so it showed Marathon's ads. Its TV used to run in Edge (`311e9a0e`, now unassigned); the Chrome kiosk (`f38bcb22`) is now assigned as M&M Mart TV and switches itself to M&M Mart's page. M&M Mart's command was rerun on it later that afternoon (same screen, no new device), so its startup shortcut now opens M&M Mart's page.
- **Lessons for setting up screens** (also in "Store TV computers (kiosk setup)"):
  - Copy each store's command from that store's page **on your own computer** and paste it through Chrome Remote Desktop; signing in on a TV computer makes it look like a person's browser, and it won't assign itself.
  - Check which store a computer is at with `Invoke-RestMethod https://api.ipify.org` and compare with the IPs in Admin → Screens. Chrome Remote Desktop names can be wrong.
  - An **assigned** screen switches itself to its store's page within a minute, whatever it was opened on. So a TV that "keeps going back" to another store's page is assigned to that store in Screens: fix it there, not by rerunning.
  - The green one-click button offers the store whose page the screen is **showing**. To assign a screen to another store, use the dropdown and Save.
- **Chrome Remote Desktop names** now match the stores: "Store 8 – Crossroads 76" and "Store 9 – Chevron Gas Station".
- **End of 2026-12-13** (2:36 PM Pacific): 9 of 10 store TVs online on their own page, none signed in; Shell at Casino Road offline.
- **Still open:** Shell at Casino Road (Wi-Fi), Lake Goodwin (going up), the **Stripe account switch** (next, see 2026-12-11), and the 2026-12-06 and 2026-11-26 lists.

## 2026-12-12 summary

- **A new store screen is one command now** (PRs #189, #190, #191, no migration). The setup script also:
  - switches off Windows' "You're almost done setting up your PC" screen, the welcome screen after updates, tips and pop-up notifications (for the TV's Windows account), and the password prompt when the screen wakes;
  - switches off **OneDrive** (its "Turn On Windows Backup" pop-up isn't a Windows notification);
  - **turns on automatic sign-in**: if it's off, it asks for the account's Windows password (hidden, checked with Windows). See "Store TV computers (kiosk setup)".
- **Why the second Shell was black:** after its restarts Windows stopped at the **lock screen**, because automatic sign-in was off, so Chrome never started. Remote access showed black and didn't respond while it sat there. It wasn't the internet or our page.
- **Store TV computers use local Windows accounts.** On newer Windows 11, netplwiz hides the "Users must enter a user name and password" checkbox until `DevicePasswordLessBuildVersion` is 0; the script now sets that itself.
- **Both Shells are done:** each now signs in by itself, opens full screen after a restart, and has the latest script (checked by restarting).
  - First Shell (`/display/shell-gas-station-at-casino-road-1FllC7`, Windows account `adses_admin`): automatic sign-in turned on by the script on 2026-12-12, the first real test of that step.
  - Second Shell (`/display/shell-gas-station-UZ0yK3`, `adsez_admin`): automatic sign-in turned on by hand with netplwiz, then the script rerun.
- **More screens were installed** (2026-12-12): see the 2026-12-13 summary for where every store's TV stands.
- **Crossroads 76:** still to be set up with the script (see 2026-12-11).
- **Still open:** the Stripe account switch (2026-12-11) and the 2026-12-06 and 2026-11-26 lists.

## 2026-12-11 summary

- **Applicants can see their application** (PR #184, no migration). After applying, a store owner sees an **application status panel** (`src/components/partners/ApplicationStatus.tsx`): sent → in review / approved / not approved (with the reason) → store and screen set up → partner agreement, plus "What you sent us".
  - It's on `/partners/apply` (pending, declined and approved applicants) and at the top of the store owner dashboard while they have no store yet. The menu item reads **My Application** instead of "Become a Store Partner" once they've applied, and My Ads' pending banner links to it.
- **Direct deposit error:** "Get paid by direct deposit" now shows a friendly message ("Direct deposit setup isn't available right now…") instead of Stripe's error. Stripe still refuses, with "You must complete your platform profile to use Connect", so **no store owner can set up direct deposit yet** (none has a `stripe_account_id`). See "Stripe account switch" under Still open.
- **Store screens stay full screen** (PRs #186 and #187, no migration). See "Store TV computers (kiosk setup)" under "Remote screen setup".
  - A screen in page full screen no longer reloads after a deploy. It keeps playing and loads the new version when full screen ends. F11, kiosk and windowed screens reload straight away, as before.
  - **Setup script:** each store's page has a **"Full screen on the store's Windows computer"** card with a one-line command (the store's slug filled in). Pasted into PowerShell as administrator on the TV computer, it puts Chrome in kiosk mode so the screen opens full screen by itself after every restart.
  - **Self-reload:** a screen whose page code hasn't started within a minute reloads itself (an inline script in `src/app/display/layout.tsx`; the page sets `window.__cbDisplayReady`).
- **Shell (first one, `/display/shell-gas-station-at-casino-road-1FllC7`):** set up with the script on 2026-12-11 (Windows account `adses_admin`). It stayed full screen through the next deploy. (Rerun with the latest script on 2026-12-12.)
- **Shell (second one, `/display/shell-gas-station-UZ0yK3`):** set up with the script (Windows account `adsez_admin`), but after a restart remote access showed only black and didn't respond, even after reconnecting. No live ads there yet. (Cause found and fixed on 2026-12-12: the Windows lock screen.)
- **Crossroads 76:** not set up with the script yet. Its owner runs ads there, so check whether staff use Chrome on that computer for anything else first. If they do, leave `-StartNow` out and restart at a quiet time.
- **Still open**
  - **Stripe account switch:** a new Stripe account just for Community Bulletin has been created. To switch: activate it (business details, EIN, bank; public name and statement descriptor "Community Bulletin"); set up Connect the same way as before (platform; buyers purchase from you; payouts split; Stripe-hosted onboarding; Express) and complete its **platform profile**; add the payment webhook (`/api/payments/stripe/webhook`: `checkout.session.completed`, `checkout.session.async_payment_succeeded`) and the Connect webhook (`/api/payments/stripe/connect-webhook`: `account.updated`, connected accounts); then replace `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and `STRIPE_CONNECT_WEBHOOK_SECRET` in Coolify and redeploy. No publishable key is used. Afterwards, test "Get paid by direct deposit" and the next paid ad. Keep the old account open: refunds for payments made through it must be done there.
  - The 2026-12-06 and 2026-11-26 lists below still apply.
- **This computer:** Neon is still through **`0036`** (no new migrations).

## 2026-12-06 summary

- **Free ads for store owners** (PR #176, migration `0035_free_owner_ads` applied, deployed). A partner can run a few ads at their own store without paying.
  - **Admin Panel → All Ads → Approve free**, on pending ads posted by store owners (`/api/admin/ads/[id]/approve-free`, `approveFreeAd()` in `src/lib/free-ads.ts`). It refuses unless the advertiser is the store's owner (`ads.user_id = locations.store_owner_id`). Limit: **3 at a time per store** (`MAX_FREE_ADS_PER_STORE` in `src/types/index.ts`).
  - New payment status **`free`**, with no payment row, so Revenue, Earnings and Sales Tax leave them out. It's set by Approve free, or when an owner posts or renews at their own store (below), never by the Edit form.
  - **Paying advertisers come first:** screens and Live Ads show free ads only in the spots paid ads leave under 40 per store (`onScreen()` in `src/lib/ad-filters.ts`, `ADS_PER_STORE_GOAL`). The newest free ad drops off first, and it comes back when a spot opens. The Sales page's live count is paid ads only.
  - **They keep running:** the daily cron adds 4 weeks to free ads ending within 7 days (`extendFreeAds()`), while the advertiser still owns the store and it's active. Otherwise they end normally.
  - New code that checks `payment_status = 'paid'` for a live ad should use `clearedAd` or `onScreen()` instead.
- **Store owners post without paying** (PR #179, no migration). At their own store, an owner's ad skips Stripe and goes straight to review, up to the same 3 per store. Renewals there are free too.
  - Post a New Ad asks `/api/ads/free-stores` which stores are free. `POST /api/ads` decides again on the server and returns `payAdId`, the ad to pay for (null if none). In a mixed order, only the other stores are paid for.
  - Reviewers get a notification (`notifyFreeAdToReview`) and approve these in **Review Ads**. Approve free is still there for ads posted as unpaid.
- **Admins can post for a store's owner** (PR #182, no migration): on Post a New Ad, pick one store and tick **Post for the store owner**, then approve the ad in Review Ads. The ad is in the owner's account, free, and counts toward their 3.
  - `POST /api/ads` with `forOwnerId` (admins only; one store; not test or demo ads). The box's details come from `/api/admin/locations/[id]/owner`, and the form uses the owner's saved contact details, not the admin's.
  - It isn't offered for stores under an admin account. An ad can't be moved to another account after it's posted.
  - **Test ads never show on a store's TV**, only on the preview link (`?preview=brand`), so don't use one for a real ad.
- **Best image size on Post a New Ad** (PR #178, no migration): 1920 × 1080 for a flyer or design, 1080 × 1350 for the Sale template photo (`ImageSizeGuide` in `src/app/ads/new/page.tsx`). Also on the Help page.
- **People can change their own email** (PR #180, no migration): Account → Change email. See "Changing your email" below.
- **A new store's TV assigns and names itself** (PR #181, migration `0036_auto_assign_screens` applied, deployed). See "Remote screen setup".
- **Store owner picker** (admins): All Locations → Manage → Edit Location → Store owner. Lists store-owner and admin accounts. The new owner earns on new payments only; recorded earnings don't move.
- **Crossroads 76** (#Store-8, 5200 172nd St NE, Arlington, 9.3% tax, 50% share) is the store first added as **76 Gas Station**. The owner had applied more than once, which left duplicate stores; the extras were deleted and this one is under the account they use. Its screen address is still `/display/76-gas-station-kTugzK`, so don't change the TV. The owner's "Poster ad" is live and free. Its TV is assigned as "Crossroads 76 TV" (`3cd56d76…`), and views are counting (checked 2026-12-06; confirmed by a photo of the store's TV on 2026-12-13).
- **Fix:** denial emails no longer promise a "$0.00 refund" for ads that were never paid.
- **Still open** (the 2026-11-26 list below also applies)
  - **Shell:** someone is signed in on the browser assigned as its TV. If it is the TV, sign out there.
  - **M&M Mart TV:** last seen 2026-11-29, so it may be off or offline.
  - **Store ownership:** Fast Eddies, SAS Food Mart, M&M Mart, New Berry and Shell (#Store-7, Everett, 25%) were still under admin accounts when last checked. Move any partner stores with the new picker.
  - **Stripe EIN:** not confirmed as done; the payout pause date was 2026-11-27.
  - **CPA:** also ask how to treat free ads given to store partners.
- **This computer:** dev server stopped. Neon is through **`0036`**.

## 2026-11-26 summary

- **Sales tax on ads** (PR #174, migration `0033_sales_tax` applied). Washington taxes advertising as a retail sale since Oct 1, 2025 (ESSB 5814; the 2026 rollback, ESSB 6346, kept advertising taxable). Ads are taxed where they're shown, so each store has the rate for its own address.
  - Rates come from the **WA DOR address rate service** (free, no key: `webgis.dor.wa.gov/webapi/addressrates.aspx`), in `src/lib/sales-tax.ts`. Saved on `locations` (`tax_rate_bps`, `tax_location_code`, `tax_area_name`, `tax_rate_period`, `tax_rate_checked_at`). New stores and address changes look up their rate automatically (`src/lib/store-tax.ts`).
  - Current stores (Q4 2026): Fast Eddies, Marathon, New Berry = **Unincorporated Snohomish County (3131), 10.5%**, despite Everett/Lynnwood mailing addresses; SAS Food Mart = **Everett (3105), 9.9%**; M&M Mart = **Marysville (3111), 9.4%**.
  - All three Stripe checkouts add a Stripe Tax Rate per line (`src/lib/stripe-tax.ts`). Tax Rates are found or made by `metadata.cb_key` in whichever Stripe mode the keys are for, so nothing Stripe-specific is saved (local test keys share the production database).
  - `payments.tax_cents` (inside `amount_cents`) plus the rate, code and area at payment time. **Store shares and Total Revenue use `amount_cents - tax_cents`.**
  - Prices read "$100 + tax"; the review, payment, pay-link and proposal pages show tax and total; the receipt email says how much tax is included.
  - **Admin → Sales Tax:** store rates (Refresh all from WA DOR; Edit by hand) and tax collected per quarter by county → taxing area with DOR location codes, for the excise tax return. **Refresh rates each quarter** (Jan, Apr, Jul, Oct).
  - Tested in Stripe test mode: M&M Mart ad charged $109.40 with $9.40 tax, recorded with area and code. Test ad removed.
- **Earnings breakdowns** (PR #175, migration `0034_offline_store_paid` applied).
  - **Store owners:** their share of the ad price (before tax) less a **card fee of 2.9% of the share + 30¢** (`STORE_CARD_FEE_BPS`, `STORE_CARD_FEE_FIXED_CENTS` in `src/types/index.ts`; `storeEarning()` in `src/lib/store-earning.ts`). $100 at 50% = $50.00 − $1.75 = **$48.25**; at 25% = $25.00 − $1.03 = $23.97. Release no longer waits for Stripe's fee. Shown per ad on Earnings, in a **new earnings-available email** (`sendEarningsAvailableEmail`; before, it was only a bell notice), and as a "What you earn from one $100 ad" card on /demo. Earnings released before this keep their old amounts.
  - **Community Bulletin (admin only):** our part + tax collected − our part of Stripe's real fee (Stripe's total − the store's card fee; Stripe's 30¢ is charged once) − tax owed to WA = **CB keeps** (`cbEarning()` in `src/lib/cb-earning.ts`, rows in `src/lib/cb-revenue.ts`). Example: $50.00 + $9.40 − $1.72 − $9.40 = $48.28; it reconciles to Stripe's deposit ($109.40 − $3.47 = $48.25 store + $9.40 tax + $48.28 CB).
  - **Admin → Revenue** (new): per month or all time, totals, per-ad store and CB breakdowns, and a "How to read this page" note for partners. A CB box on the admin Earnings view; a **CB Keeps** card on the Admin Panel.
  - Stripe's real fee is saved when a payment is recorded (`fillStripeFees`), and the daily cron fills any missing ones. Until then rows show "est." (2.9% + 30¢).
  - **Record cash payment** on Revenue rows with no system share (`payments.offline_store_paid_*`): for store owners paid in cash/Zelle/check outside the system, e.g. Fast Eddies' owner for the Cemitas ad. It counts as the store's share; CB pays the whole Stripe fee on it.
  - Not included yet: Stripe Connect payout costs (0.25% + 25¢ per payout, $2 per active owner per month).
- **Research shared with the partner** (no code): WA sales tax for Everett and Marysville, Stripe Connect benefits and fees, ACH Direct Debit (0.8%, $5 cap).
- **Still open**
  - **Stripe EIN:** the 2026-10-28 note says Stripe pauses payouts to our bank on **2026-11-27** without the tax ID. Check the Stripe Dashboard.
  - **Back sales tax:** ad sales from Oct 1, 2025 until today charged no tax. Ask a CPA, and about DOR's penalty-waiver program for the newly taxable services.
  - **Store ownership:** Fast Eddies, New Berry, SAS Food Mart and M&M Mart are under admin accounts, so they create no store share. Move each to its owner's store-owner account with the right share, or keep using Record cash payment.
  - **ACH bank payments:** waiting on the partner's decision (add `us_bank_account` to the three checkouts, a processing state, `async_payment_failed`, enable in Stripe).
  - Possibly turn off Klarna in Stripe (it appeared on the Sandbox checkout via Link).
- **This computer:** synced to `main` (`a171e8a`), merged branches deleted, dev server stopped. Neon is through **`0034`**.

## 2026-11-17 summary

- **Ads: switch to hide our QR code** (PR #171, migration `0032_ad_show_qr` applied, 33 rows). Grease Monkey wants to advertise with a flyer that already has its own QR code.
  - `ads.show_qr` and `ad_swaps.show_qr`, **default true**: all 40 existing ads (including the live Cemitas ad at Fast Eddies) were set on, so no screen changed.
  - Ad form: a **"Show the Community Bulletin QR code on the screen"** checkbox, ticked by default (poster: above the website box; Sale template: end of Contact info). When off, the website and address are still saved and the previews drop the QR code.
  - `showsQr(ad)` in `src/lib/ad-templates.ts` = something to offer (`hasQr(qrOffer(ad))`) **and** `showQr !== false`. Used by the store screen (`display/[slug]`) and the Review Ads previews. The setting is carried through `POST /api/ads`, swaps (create and approve), demo ad edits and the display API.
  - Checked in headless Chrome with a poster fed to a preview screen: QR shown when on, none when off.
  - **For Grease Monkey:** post with Upload your own design and untick the box.
- **Admin → Screens: store address with a map pin** (PR #172, no migration). Each screen assigned to a location shows the store's street, city, state and ZIP under its details line, with the orange 📍. Clicking it opens Google Maps for "<store>, <address>". Unassigned screens are unchanged. The address is built in `dashboard/admin/screens/page.tsx` (joins `cities`, `states` and `postal_codes`) and shown in `ScreensClient.tsx`. Merged, redeployed, and confirmed working in production.
- **Idea, not built:** one map at the top of Screens with a pin for every store. `locations` has no latitude/longitude, so this needs a migration plus geocoding each address (the Google API key is already set up).
- **This computer** (`~/Community-Bulletin-2026`) had been stuck on the April "Phase 1" commit. It's now synced to `main` with `npm install` done. The `new projects/Community-Bulletin-2026` folder is not a git checkout; ignore it.

## 2026-11-16 summary

- **Find nearby businesses: Closest / A→Z sort and a quick filter** (PR #166, from another session).
- **Store locations everywhere** (PRs #167, #168 and the `feat/nearby-store-address` branch). Store and business addresses now show with an orange 📍 and open **Google Maps** (`https://www.google.com/maps/search/?api=1&query=…`):
  - **Sales → Advertisers store cards:** street, city and state under the name.
  - **Sales lead rows:** the business's address, plus the store with its number and address.
  - **Proposal email:** the Screen row shows the store address as a map link (plain-text version too). The **proposal page** (`/p/<token>`) location opens Maps.
  - **Post a New Ad / demo ad / swap:** "📍 Store · address" under the subtitle (one store picked).
  - **Find nearby businesses:** the store dropdown shows name, number and address; the chosen store's location line and each **business address** are links. A business link adds `query_place_id` so Maps opens the business's own listing.
  - **All Locations / My Locations** (`/dashboard/store-owner`): each store address is a link.
  - **Data to fix:** Marathon's street line reads "130 128 SE Everett washington" (Manage → Edit). It now shows on cards, in proposal emails and in the dropdown.
- **Proposal default subject:** "Your Demo ad at <store> is ready to see" (`sales/[id]/proposal/page.tsx`). **Every email's footer** now ends "· Powered by ADSEZ.com" (link), in the shared `emailWrapper` in `src/lib/email/templates.ts`.
- **Post a New Ad breadcrumb:** the first step is a pill (house icon only on "Home"; Sales / My Ads / Dashboard also get the pill) that fills navy on hover.
- **Local dev now uses Webpack: `npm run dev` = `next dev --webpack`.** On the user's Windows machine, Turbopack's dev server kept starting `postcss.js` workers (around 1,000 at times) until memory ran out, stalling the machine and Claude sessions; orphaned workers survived the server. A guarded test (`next dev --webpack`, pages loaded for 70 s) stayed at **2 node processes with no workers**. Production (`npm run build` in Coolify) is unchanged. `caniuse-lite` was updated to silence "browsers data is 7 months old" (no target browser changes). **If the machine slows down:** count `node.exe` processes and stop leftover `…Community-Bulletin-2026…postcss.js` ones; don't switch dev back to Turbopack without testing.

## 2026-11-15 summary

- **Store share: 50% with own equipment, 25% when we supply and install** (PR #158). `SHARE_OWN_EQUIPMENT_BPS` (5000) / `SHARE_WE_SUPPLY_BPS` (2500) in `src/types/index.ts`.
  - Public wording updated everywhere it appeared: `/demo` (setup step, revenue intro, the two earnings cards, details and note), Help FAQ, partner application and Account page. The partner application's TV question shows each share.
  - Admin store forms: ticking "Store owner provides the TV, Wi-Fi & hardware" sets 50% and unticking sets 25% (any rate can still be typed); quick buttons "50% · own equipment" / "25% · we supply". New stores made from an application pre-fill from the TV answer.
  - **Existing 4 stores kept 50%** and recorded earnings keep their rates. The store partner agreement needs updating to match (see To do).
- **/demo earnings rounded** (PR #160): ~$2,000/mo and about $24,000/yr at 50%; ~$1,000/mo and about $12,000/yr at 25%; the "August Revenue" preview shows $2,000.00.
- **/demo "The Platform" bullets** (PR #161): a logo-style push pin SVG (`PushPin` in `demo/page.tsx`) replaces the five check circles.
- **Multi-store ads, step 1** (PR #159, migration `0030_ad_orders` applied). See "Multi-store orders" below. Tested in Stripe test mode, and the test data was removed.
- **All Earnings: admin-only note** on the $25 payout minimum (PR #162), a collapsed box using `MIN_PAYOUT_CENTS`.
- **Sales: store cards always showed 0** (PR #163, first commit). The store-goal query reads only `locations` (no join), so Drizzle wrote columns without table names and the subqueries compared each ad/lead's `location_id` with its own `id`. Fixed by naming `"locations"."id"` in full (`storeIdRef`). **Watch for this:** in a single-table Drizzle query, a correlated subquery must reference the outer table explicitly. Queries with a join are qualified automatically; the other similar subqueries (My Ads saves, the screen-view check, `listedAd`) were checked and are fine.
- **Sales: Find nearby businesses** (PR #163, migration `0031_lead_places` applied) and **Find email** (PR #164); dark-mode store dropdown (PR #165). See "Nearby finder and Find email" below. `GOOGLE_PLACES_API_KEY` was added to `.env.local` and Coolify on 2026-11-15.
- **Brainstormed, not built:** the store-owner "neighbor invite" tool (store owners invite nearby businesses). The user wants it for the sales manager first, which is what the nearby finder does. Store-owner invites can come later.

## 2026-11-14 summary

- **QR code: scan for deal & directions (and call)** (PR #153, migration `0029_qr_counters` applied, 30 rows). Requested by the paying advertiser Cemitas Tepeaca (Free Pepsi Cemitas, Fast Eddies). See "Ad analytics definitions" and "QR code page" below.
  - `/go/<id>` counts a QR scan. When the ad shows an address or phone, it opens **`/go/<id>/options`**, a phone page with photo, business, offer, **See the deal** (`/go/<id>/deal`, a website visit), **Get directions** (`/go/<id>/map`) and **Call** (a `tel:` link that reports `{event:"call"}` to `/api/ads/<id>/track`). It shows only the buttons that apply, plus the address with map-pin links (PR #154) to Google Maps and Apple Maps (`?app=google|apple`). An ad with only a website still goes straight there.
  - Directions use Apple Maps on iPhone / iPad / Mac (user agent) and Google Maps elsewhere (`mapsUrl()` in `src/lib/ad-templates.ts`).
  - The screen label comes from `qrOffer()` / `qrLabel()`: **SCAN FOR DEAL & DIRECTIONS**, SCAN FOR DEAL or SCAN FOR DIRECTIONS (posters use sentence case via `qrCaption()`). The QR now also shows for ads that have only an address.
  - **Poster ads** get an optional **"Store address for directions"** (kept by `posterFields`, not printed on the screen).
  - New counters `qr_scan_count`, `directions_click_count`, `call_click_count`, through `recordAdEvent()` in `src/lib/click-tracking.ts` (bots and repeats within a minute excluded). Shown in My Ads, on the ad page and in Admin → All Ads, always for ads with a QR code, even at 0 (PR #156).
  - Tested with curl (counts as a bot, so nothing counted) and headless Chrome; the user tested live with a phone.
- **Screen views: at most one per ad per screen per minute** (PR #155). With Cemitas the only live ad at Fast Eddies' single TV, it was shown slide after slide, 24/7, and counted ~4,600 views in 13 hours. The window went from 5 s to 60 s, and only a counted view restarts it (before, every attempt reset it, which with 60 s would have stopped a lone ad counting). Normal multi-ad loops are unchanged.
- **All ad counters reset to 0 on 2026-11-14** (user approved, after PR #155 was live): 6 ads, 4,700 screen views, 6 website visits, 2 scans, 1 directions tap (mostly testing).

## 2026-11-13 summary

- **Sales: Pay now / Copy link on advertiser leads** (PR #152). One click on the Advertisers list replaces four (open the lead, Send proposal, Text it / show it, Make the link).
  - Shown on advertiser rows in open stages, not Won or Lost (`QuickPayButtons` in `SalesClient.tsx`). **Pay now** opens the proposal page in a new tab to hand the phone over; **Copy link** copies it.
  - `src/lib/proposal-quick.ts`:
    - `quickPayFor(rows)` gives each row a state: `ready` (an open proposal: unpaid, with its demo not expired), `can_make`, `need_email` (has a demo ad but no email) or `missing` ("Make a demo ad first", shown as a small note under the lead).
    - `getOrMakeProposalLink()` reuses the open proposal. Otherwise it inserts one like "Text it / show it": the newest open demo and its newest ad, the lead's email, no subject or message, `sentAt` now. It adds a lead note and bumps `updatedAt`.
  - `POST /api/admin/proposals/quick { leadId, email? }` (admin only). For `need_email`, the button asks for the email with `window.prompt`, and the server saves it to `leads.email`.
  - Pay now opens a blank tab during the click, then points it at the link; if the browser blocks it, a toast offers **Open**. Copy link uses a `ClipboardItem` with a promise, so Safari allows the copy after the link is made.
  - On 2026-11-13: 14 of 33 advertiser leads were `ready`, 18 `need_email` and 1 `missing`.
- **Dark mode: Call, Email, Copy link** (same PR). Under the general dark remapping in `globals.css`, these buttons showed white text on a pale hover. They now share `ROW_BTN` with explicit `dark:` colours (`dark:hover:bg-[#2A5179]`, white text). Explicit `dark:` classes compile to `:is(.dark *)` and beat the `:where(.dark)` remapping. Use the same fix for any other button that's hard to read on hover in dark mode.

## 2026-11-12 summary

- **"Upload your own design" ads are full-screen posters** (PR #148, sales manager feedback):
  - New template value **`poster`** (`AD_TEMPLATES` in `src/lib/ad-templates.ts`). `posterFields()` keeps only the website and is used in `POST /api/ads`, ad swaps (`src/lib/ad-swaps.ts`) and demo ad edits. Poster ads save no description, phone or address, and set `showWebsite` whenever a website is given. They don't touch the phone and address saved in the advertiser's profile.
  - **Form** (`src/app/ads/new/page.tsx`): "Ad name (optional)", just for records; blank is saved as `POSTER_TITLE` "Poster ad" and shows empty again when editing. No description field. Contact info is hidden except **"Website for the QR code · important"**. Previews use the poster layout; the old split-layout preview code was removed.
  - **Screen** (`src/components/display/PosterSlide.tsx`): the flyer fills the screen (`object-fit: contain`), with a blurred, darkened copy behind it so a portrait flyer has no black bars. A website shows as a "Scan to visit" QR code in the bottom-right corner, going through `/go/<id>` on store screens so scans count. Used on store screens, in the ad form previews and in Review Ads.
  - **Older own-image ads** (`template` null) keep the old split layout with title and contact info. Editing or swapping one saves it as a poster.
  - Title rules: `title` is `max(120)` in the schemas, with "at least 3 characters" checked in code unless the ad is a sale or poster.
  - Checked in headless Chrome with a fake poster ad fed to `/display/<slug>?preview=1`; the user tested the form locally.
- **Sales: search box stands out** (PR #149, `SalesClient.tsx`, both tabs): orange search icon and thicker orange border, with a peach tint only while empty. Typed text is 15px semibold dark navy on white. The colour is set inline (with `-webkit-text-fill-color`) after the user found typed text hard to read.
- **Sales: Advertisers list opens A→Z** (PR #150):
  - `defaultLeadSort(kind)` in `src/lib/leads.ts`: Advertisers sort by name, Store partners keep follow-up date. Switching tabs resets the sort, and the address bar and "Clear filters" only change when the sort differs from the tab's default.
  - The database collation is **`C.UTF-8`**, so a plain `ORDER BY` puts capitals first ("EL POLLO RICO" before "Echigo"). The name sort now uses `lower(business_name)`, with newest first for identical names. Keep this in mind for any other alphabetical list.
- **Dev machine note:** on 2026-11-12 the computer ran out of memory, and a crashed `next dev` left **~800 orphaned `postcss.js` workers** (`.next/dev/build/postcss.js`). If the machine slows down, count `node.exe` processes and stop the ones whose command line contains `Community-Bulletin-2026`. The user's other project **`champa`** also uses port 3000. Community Bulletin must run on **3000**, because `BETTER_AUTH_URL` in `.env.local` points there and sign-in fails on 3001.

## 2026-11-10 summary

- **All Ads: coloured payment badges** (PR #146, `AdminPanelClient.tsx`): payment status is a `PaymentBadge` pill with a dot and a readable label (`PAYMENT_BADGE`): **Unpaid** orange with a pulsing dot, **Paid** green, **Refund pending** purple (pulsing), **Refunded** light purple, **Payment failed** red. Ad status badges (`STATUS_BADGE_CLASS`) got stronger borders; Pending is amber so it doesn't blend with Unpaid.
- **"← Sales" is a button** (same PR): on the lead page (`sales/[id]/LeadDetailClient.tsx`) and New lead (`sales/new/NewLeadClient.tsx`), a white pill with an orange `ArrowLeft` that fills navy on hover.
- Not checked in a browser by Claude (admin pages need a sign-in); the user reviewed both on localhost before committing.

## 2026-11-09 summary

- **Home page: the store network** (PR #139): 4 stores now (Fast Eddies, SAS Food Mart and Marathon in Everett; M&M Mart in Marysville).
  - `src/lib/network.ts`: `getStoreNetwork()` returns active stores newest first, with cities, total store-reported shoppers, and a **New** flag for 14 days (`NEW_STORE_DAYS`). `formatCities()` gives "Everett & Marysville", "A, B & C" or "N cities".
  - The hero has the shoppers card ("~2,000 shoppers a day across 4 stores in …") beside a **Post your first ad** button with the price, then **See how it works ↓**.
  - Below that, a "NOW ON SCREENS AT" strip: a single scrolling line of store chips (CSS `cb-marquee` in `globals.css`; it pauses on hover and stops for reduced motion) and **View all →**.
  - **`/stores`** (new): a card for every store (address, shoppers a day, 4-week price), **Post here** and **Details**. It's in the proxy's public routes.
- **Store page fix:** the `/stores/<slug>` buttons used `?locationId=`, which Post a New Ad ignored. They now use `?location=<slug>`, so the store is pre-selected.
- **Breadcrumb on Post a New Ad:** replaces "← Back to dashboard". Links add `?from=home|stores|store` (`src=screen` from the TV QR code) to choose the trail:
  - Home › Stores › store
  - Home
  - Sales › lead (demo ads)
  - My Ads (swaps)
  - Dashboard (default)
- **Tighter page tops** (PR #140): public pages start `pt-8 sm:pt-10` below the navbar. That covers home, stores, contact, help, privacy, terms and partners/apply; `/demo`'s `.d-hero` is 40px (32px on phones).
- **Proposals: pay without signing up** (PR #141):
  - The advertiser's `/p/<token>` page has no account form anymore: tick the two boxes, then **Pay $X**, which goes straight to Stripe.
  - `POST /api/proposals/[token]/pay` puts the ad in the account with the proposal's email. If there's none, it creates one with no password and the email marked verified.
  - If an advertiser is signed in, the ad goes to their own account. A signed-in admin pays *as the advertiser*, so a rep can take payment on their own phone.
  - Nobody is signed in by the link.
  - Back from Stripe, the page records the payment through the shared `recordPaidCheckout` (`src/lib/stripe-checkout.ts`, also used by `/api/payments/stripe/confirm`).
  - The thank-you page offers **Email me a link to set one**: the normal reset-password email, which creates the password login.
  - The old `/api/proposals/[token]/signup` and `/accept` routes are gone. The email button now says **See your ad & pay**.
- **Proposals: text it** (same PR):
  - **Send proposal** has tabs: **Email it** and **Text it / show it**. The second makes the link without emailing; the email field is only for the receipt and the account.
  - Once the link is made: **Text it** (an `sms:` link with the lead's phone and the message, from `proposalTextMessage` / `smsHref` in `src/lib/proposals.ts`), **Copy message**, **Copy link**, **Open it**.
  - The lead page has **Text** and **Copy link** on each open proposal.
- **Hide unpaid proposal copies** (PR #142):
  - The Pay button copies the demo ad into a real unpaid ad before Stripe opens, so an unfinished checkout left a "pending / unpaid" duplicate. A test on 2026-11-09 left one: the Jeep ad under lao tech.
  - `listedAd` (`src/lib/ad-filters.ts`) leaves out demo ads and these unpaid copies in:
    - the Admin Panel list and totals (including Pending)
    - `/api/admin/ads` and `/api/admin/stats`
    - the store owner's location ads
  - The copy still shows in the advertiser's own My Ads, so they can pay from there.
- **Pay links for unpaid ads** (PR #143):
  - Admin → All Ads: pending, unpaid ads have a coral **Pay link** button. It opens a message panel with **Text it** (the owner's saved phone), **Copy message**, **Copy link** and **Open it**.
  - The advertiser opens `/pay/<token>`, sees their ad, store and price, and taps **Pay $X**. That goes to Stripe with no sign-in (`POST /api/pay/[token]`). After payment the ad goes to **normal review**: proposals skip review, pay-link ads don't.
  - Links are signed with `BETTER_AUTH_SECRET`, not stored (`src/lib/pay-links.ts`): `<ad id>.<expiry>.<signature>`. Each works for 30 days, for one ad, only while it's pending and unpaid. No migration.
  - `/pay` and `/api/pay/` are in the proxy's public routes. The page has a `noindex` tag.
- **How to use Sales** (in the app) is updated for Text it / show it, sign-up-free payment and pay links.
- No migrations today; Neon is still through `0028`.

- **Lighter store screens for 40 ads** (PR #145), prompted by choosing 10 more mini computers (budget $120 each):
  - **Uploads are shrunk:** `/api/upload` runs `shrinkImage()` (`src/lib/storage/shrink-image.ts`, sharp): max 1920 px, photos to JPEG (quality 85), transparent images stay PNG, EXIF/GPS dropped, EXIF rotation applied. GIFs, and images already ≤1920 px and ≤1.5 MB, are stored unchanged. Unreadable images are refused. Covers ads, avatars and store logos. `/api/upload` now only accepts the folders `ads`, `avatars`, `locations` (before, any folder name was accepted).
  - **Screens load only nearby slides:** in `src/app/display/[slug]/page.tsx`, `isNear()` keeps the previous, current and next ad slides drawn (wrapping around the loop); the others are empty frames until their turn. Tested in headless Chrome with 40 fake ads (the `/api/display` response replaced inside the test browser only): 3 ad images loaded at a time instead of 40. House slides are unaffected.
  - **Older large images:** `scripts/shrink-existing-ad-images.ts` (report only by default; `--apply` writes). Ran with `--apply` on 2026-11-09: 4 of 23 ad images, 7.7 MB → 2.1 MB; ads now point at the new copies, **originals kept** in R2 (`ads/jkdjtSnXMQWOC_nkMYRol.jpg`, `ads/1-OgfBXKQdj634zys82so.png`, `ads/qZnaCJUtlRO3slo7oxEbb.webp`, `ads/KC8e3NEv-tt6grp2tpkx0.jpeg`; safe to delete later if nothing else uses them).
  - `sharp` 0.34.5 is now a direct dependency in `package.json` (it was only installed through Next.js).
  - Before this, every slide kept its original upload in memory (one ad was a 5422×3899 photo, about 85 MB once decoded), so 40 phone-photo ads could need about 2 GB.
- **Mini computer advice (2026-11-09):** memory prices jumped in 2026; new Intel N150 mini PCs mostly cost $160–360 now (e.g. Beelink Mini S13 about $349). At $120 or less, the suggestion was refurbished business minis (HP EliteDesk 800 G3 Mini, Lenovo ThinkCentre M710q / M715q, Dell OptiPlex 3050 / 5050 Micro) with 8 GB RAM, an SSD, Windows 10/11 Pro, then test one with a full loop before buying ten. Not Android TV boxes or Chromeboxes: Chrome Remote Desktop can't be set up for unattended access on them.

## 2026-11-08 summary

- **Remote access fields on mini computers** (PR #136, migration `0027`): a "Remote access & Windows login" box in the equipment form (type Mini computer only) for Chrome Remote Desktop: Google account, URL (one-click default `https://remotedesktop.google.com/access`), remote computer name, plus the Google password and PIN (encrypted). The list shows "Remote: <computer name> · <account>" and a **Connect ↗** link; search covers computer name and account.
- **Windows admin login** (PR #137, migration `0028`): Windows admin name and password (encrypted) in the same box.
- Both tested and working. Migrations applied through `0028` (29 rows). The store setup moved to 2026-11-09.
- Suggested to the user: use a Google account made only for the store computers, with 2-Step Verification.

## 2026-11-07 summary

- **New logo** (PR #128): monitor-and-pin "CB" mark plus "COMMUNITY BULLETIN.com" lettering (Space Grotesk, converted to shapes). The designer's source files are in `communitybulletin-logo/` (untracked, kept as the master copy; README has the brand colours).
  - `BrandMark` (`src/components/layout/BrandMark.tsx`) draws the new mark inline; used on display screens, the TV brand bar, house slides and the display loading screen.
  - `BrandLogo` (`src/components/layout/BrandLogo.tsx`) shows the full logo from `public/brand/`: `logo.svg` on light backgrounds, `logo-dark.svg` (white "COMMUNITY") on navy, `tone="auto"` swaps in dark mode. It replaced the serif text logo in the website header (48 px) and footer, dashboard sidebar (50) and phone header (40), phone side menu (52), sign-in pages and store pages. Below about 40 px tall the lettering looks soft on 100% Windows screens.
  - Emails: the header is `${APP_URL}/brand/logo-dark@2x.png` (email apps don't show SVG).
  - `/brand` is in the proxy's public routes (logged-out visitors and email apps).
- **Favicon** (same PR): the designer's favicon is a navy box that vanished on dark browser tabs, so `src/app/icon.svg` and `src/app/favicon.ico` (16/32/48, built with sharp) add a white outline. The 512 px icon moved to `public/icon.png` (still `/icon.png` for `display.webmanifest`) so browsers don't use it as a tab icon. `/icon.svg` is public. Browsers cache tab icons hard: Ctrl+Shift+Delete → cached images, or a private window.
- **Phones: page slid sideways** (PR #129): on iPhone Safari the home hero's grid column grew to the slideshow's content width, cutting off the headline and pushing the header's ☰ off screen. Fixed with `grid-cols-1` / `min-w-0` in `LandingPage.tsx` and `HeroSlides.tsx`, plus `overflow-x: clip` on html/body in `globals.css` (Safari ignores `overflow-x: hidden` for panning). Chrome never showed it, so test layout changes on a real iPhone.
- **Sign-in pages on phones** (PR #130): `AuthLayout` starts the form near the top on phones (centring left a ~180 px gap above the short sign-in form); desktop stays centred. Register and the other account pages share it.
- **Account forms focus the first field** (PR #131): sign in and forgot password (email), create account (name), reset / set password. iPhone Safari won't open the keyboard by itself (Apple blocks it).
- **Phones: no zoom on form fields** (PR #132): iPhone Safari zooms in when a field under 16 px gets focus (e.g. the form focusing the first error after an empty submit), and the page then slid around. `Input`, `Textarea` and `Select` use `text-base sm:text-sm`, and a phone-only rule in `globals.css` (`max-width: 639px`) sets every text field to 16 px. Pinch-zoom is left on (no `maximum-scale`).
- **3D-pin logo** (PR #133): the designer's `communitybulletin-logo/logo/icon-3d-pin.png` (512 px, 3D push pin) replaced the flat mark. Built by a sharp script (session scratchpad, not the repo):
  - `logo.svg`, `logo-dark.svg`, `logo-mark.svg` embed the icon as a 256 px PNG (base64 `<image>`) in place of the flat mark; the lettering is unchanged. `logo@2x.png` / `logo-dark@2x.png` (emails) re-rendered from them.
  - `BrandMark.tsx` (store-screen badge) is now an `<img>` of `public/brand/logo-mark-256.png`; `logo-mark-512.png` is the designer's file.
  - `public/icon.png` (512) and `src/app/apple-icon.png` (180, corners filled navy) rebuilt from it.
  - Left as before: the browser-tab favicon (simplified "CB" box with white outline; the 3D pin is a blur at 16 px). On navy panels the icon box still blends in (see To do).
  - To redo with a new icon: replace the PNG and rebuild the same files; the SVG mark sits where the old `<rect ... rx="26" fill="#1A3A5C"/>` + `translate(0 -1.8)` group was.
- **Header location pin** (same PR): the `MapPin` on "All locations" (desktop) and next to search (phones) in `PublicLayout.tsx` is orange (#E8563A), 15 px, bolder, with a light orange fill.
- **Admin → Equipment** (PR #134, migrations `0024` + `0025` applied, 26 rows): for setting up the ~10 stores' hardware. See "Equipment and store setup" below. `ENCRYPTION_KEY` was added to `.env.local` and Coolify (same value) on 2026-11-07.
- **Equipment photos** (PR #135, migration `0026` applied, 27 rows): snap and attach up to 12 photos per equipment item (team request). Tested and working. See "Equipment and store setup".
- **Testing tip:** headless Chrome via the DevTools protocol (node + the built-in WebSocket, no extra packages) can screenshot pages at phone width and list elements wider than the screen; scripts lived in the session scratchpad, not the repo.

## 2026-11-06 summary

- **Sister-site figures updated** in `src/lib/house-content.ts` (shared by the home page slideshow; store screens show no numbers): AdsAndClassifieds.com **76k+** users (was 75k+), 89k+ listings unchanged; Blog-Directory.org **84k+** users (was 83k+), **143k+** blogs (was 142k+). Update them by hand there when ADSEZ.com's numbers change.

## 2026-11-04 summary

- **User menu** (PR #125): `src/components/layout/UserMenu.tsx`, a Radix dropdown on the user's avatar with name, email and role, then **My Ads**, **Saved**, **Dashboard**, **Admin Panel** (admins only) and **Sign out**. It opens on tap / click, and on hover with a mouse (a 250 ms close delay lets the pointer reach the menu). Where:
  - dashboard phone header, next to the bell (`dashboard/layout.tsx`)
  - website header on phones and tablets, next to the bell and theme toggle
  - website header on desktop: avatar + the user's **first name** ▾ (cut off at about 110 px; "Account" with no name), replacing the old "Dashboard" button
- **Phone side menu scrolls** (`MobileNav.tsx`, `overflow-y-auto`): with all 14 admin items, Sign out at its bottom ran off short screens; that was the original report.

## 2026-11-03 summary

- **Ad swap** (PR #121, migration `0023` applied, 24 rows): an advertiser replaces a running paid ad with a new version for the same business (e.g. the next car for sale), reviewed, no new payment. See "Ad swaps" below. Tested locally end to end with Approve (ad made "paid" by an Admin Panel edit, no real payment); **Deny wasn't tested yet**.
- **No CB logo sweep on store screens** (same PR): slides now cut straight to the next one (house slide to house slide still glides). The footer brand bar already carries the brand. `BrandWipe.tsx` was deleted (it's in git history if wanted back).
- **Swap notes** (PR #122): Help FAQ "Can I swap my ad for a new one while it's running?" (and "Can I edit my ad after submitting?" now points to it); a collapsed "How Swap ad works" box in My Ads (shown only with a running paid ad or a swap); a collapsed "How ad swaps work" box in Review Ads.
- **Screen views from registered screens only** (PR #123): views counted only when the screen's device is assigned to the ad's store in Admin → Screens. Found because a test ad got ~290 views in 46 minutes from three browsers (the Fast Eddies TV, a View Live tab, a localhost tab). See "Ad analytics definitions". The Fast Eddies TV was reloaded after the deploy.
- **Test data:** the swap test ad ("TEST AD: Car for sale…", Fast Eddies) was deleted. A stale local dev server from 2026-11-01 had kept port 3000; stopping a dev server through the Claude task left its child node processes running.
- **Proposal test leftovers** from 2026-11-01 are done (refund confirmed in Stripe, Cemitas Tepeaca lead moved out of Won).

## 2026-11-02 summary

Context: after two weeks of door-knocking, store owners and advertisers are interested, but nobody has posted at Fast Eddies yet. Advertisers keep asking "how many advertisers are already at Fast Eddies?", and the site and screens looked empty during launch. Today's changes add credibility without overstating anything.

- **Footer** (PR #117): "Powered by ADSEZ.com", linking to https://adsez.com (`PublicLayout.tsx`).
- **Home page hero** (PR #118): content left, slideshow right, like the `/demo` store partner page; stacks on phones.
  - **Left:** headline, buttons, and two stat cards: the busiest active store's store-reported shoppers a day ("~500 shoppers a day at Fast Eddies, Everett", from `locations.daily_customers`, queried in `src/app/(public)/page.tsx`) and the 4-week price. A small note says the count is store-reported.
  - **Right:** `src/components/marketing/HeroSlides.tsx`, rotating every 7 s (pauses on hover, no auto-rotate with reduced motion): **Live now** (only when paid ads are running), a **Sample ad** (Sale template, labeled), **Part of the ADSEZ family**, and **Your ad could be here**. It replaced `HeroScreen.tsx`.
- **Store screens, house slides** (PR #119): the house slot after every N paid ads now takes turns between **Your ad could be here**, **This could be YOUR ad** and **Part of the ADSEZ family**. A store with no paid ads (Fast Eddies today) cycles through all three, gliding between them instead of the coral brand sweep. See "Advertise here" slide below.
- **The honesty rules** (agreed with the partner's concern about traffic numbers):
  - The ADSEZ "brands" are our own sister sites (AdsAndClassifieds.com: 76k+ users, 89k+ listings; Blog-Directory.org: 84k+ users, 143k+ blogs (updated 2026-11-06)), not client logos. Those figures are **online and worldwide**, not Everett or in-store traffic.
  - On the **website** they always appear with the disclaimer "Online users and listings across our sites, worldwide. Not Community Bulletin screen viewers or local store traffic."
  - On **store screens** there are **no numbers**: the disclaimer can't be read at TV distance, so shoppers would read them as local traffic.
  - The sample ad is always labeled; on screens it sits under a big coral "This could be YOUR ad · Sample ad" banner so no shopper takes it for a real deal.
  - No "X of 40 spots left": 40 is only a sales goal (`ADS_PER_STORE_GOAL`), not an enforced limit.
  - The figures live in `src/lib/house-content.ts` (shared by the home page and screens); update them by hand when ADSEZ.com's numbers change.
- **Fast Eddies photos:** two setup-day photos are in `public/Fast Eddies Photos/` (untracked, not deployed). Not usable: they show the old classic design with "From $100 / week" and the "Testing advertising" test ad, and are blurry. A retake is wanted (see To do).

## 2026-11-01 summary

- **Sales proposals** (PR #112, migration `0022` applied, 23 rows): email a demo ad that the advertiser accepts and pays for; see "Sales proposals" below. **First live test passed** on 2026-11-01 (Cemitas Tepeaca, sent to `demonterock@gmail.com`): viewed → accepted (account created) → paid $100 live → ad live on Fast Eddies, lead Won and linked. The test ad was then cancelled and deleted in the Admin Panel; deleting an ad also deletes its payment rows, so confirm the $100 refund in Stripe → Payments. The lead is still Won (move it back to Interested or Lost if it shouldn't count).
- **Admin Panel** (PR #113): each Store Owner in Users has a **Stores →** link to `/dashboard/store-owner?owner=<user id>` (admin only; heading "<name>'s locations" with "Show all locations"). The Users count updates after a delete.
- **Dashboard menu icons** (PR #114): `src/components/layout/NavIcon.tsx` maps icon names to lucide icons; the server-built `navItems` (dashboard `layout.tsx`) carry a name, used by the sidebar and `MobileNav`.
- **Sales how-to** (PR #115): "How to use Sales" has a section **3 · Close an advertiser with a demo ad and a proposal** (steps plus notes on chips, Viewed, expiry and finding Won leads).
- **Admin Panel, ad actions (for reference):** **End Ad** stops an ad with **no refund**; **→ cancelled** (needs a review note) stops it, **refunds the full payment** through Stripe and emails the advertiser.

## 2026-10-31 summary

- **Admin Panel hides Sales demo ads** (PR #103): its first load, Overview counts (total, denied, views, clicks) and `/api/admin/stats` skip ads with a `demo_id`, matching `/api/admin/ads`. Before, demo ads showed on load and vanished on the panel's refresh.
- **Edit a demo ad** (PR #104): a pencil on each demo ad in the lead's Ad demos card opens `/ads/new?demo=<id>&edit=<ad id>`, filled in from the ad; Save changes updates the same ad, so the demo link doesn't change (`GET / PATCH /api/admin/demos/[id]/ads/[adId]`).
- **Local dev:** a dev server whose background workers crashed ("Jest worker encountered 2 child process exceptions" in `.next/dev/logs/next-development.log`) still serves pages but fails real work such as sign-in; restart it. Only one dev server can hold port 3000.
- **Sales Email opens Gmail** (PR #106): the Email buttons (Sales list and lead page) open a Gmail compose tab sent as `sales@communitybulletin.com` (`gmailComposeUrl` in `src/lib/leads.ts`, `authuser` picks that signed-in Google account).
- **Lead form autofill fix** (PR #107): `LeadForm` field changes now build on the latest values, so browser / phone autofill that fills several fields at once keeps them all (a regression from #96's per-type drafts).
- **Sales calendar, Phases 1 and 2** (PRs #108, #109): see "Sales calendar" below. Migrations `0020` and `0021` applied by the user (22 rows).
- **Coolify scheduled tasks (fixed 2026-11-01):** both tasks' calls were refused with 401 since they were set up, so the daily job had **never** run (harmless so far: no paid ads are live). Coolify doesn't fill in `$CRON_SECRET` in a task's command, with or without the `$`, so curl sent the literal text. The commands now let Node read the secret from the app's environment:
  - **Expire Ads** (daily): `node -e "fetch('https://communitybulletin.com/api/cron/expire-ads',{method:'POST',headers:{Authorization:'Bearer '+process.env.CRON_SECRET}}).then(r=>r.text()).then(console.log)"`
  - **appointment-reminders** (`*/15 * * * *`): the same with `/api/cron/appointment-reminders`.
  - Execute Now on 2026-11-01 returned `{"success":true,...}` for both (all counts 0). Changing a task's command needs no Redeploy.

## 2026-10-30 summary

- **Sales ad demos** (PRs #99–#101): a sales manager makes demo ads for an advertiser lead and shows them on the lead's store screen through a private link. See "Sales ad demos" below. Tested on **Cemitas Tepeaca** (advertiser lead, store Fast Eddies): one demo with one demo ad ("10 % OFF Demo AD - 1"), kept as a real demo.
- **Brand sweep fix:** the CB mark in the coral transition between slides now spins a full turn (`rotationY: 360` in `BrandWipe.tsx`); a half turn left it mirrored for a moment on every store screen.
- **Migrations `0018` and `0019` applied** to Neon (20 rows). The permission classifier blocks Claude from running migrations against production even with the user's OK, so the user ran it in a terminal; see "Migrations".

## 2026-10-29 (evening) summary

- **50% revenue share for every store owner** (PR #95): `DEFAULT_SHARE_RATE_BPS = 5000`, the column default is 5000 (migration `0018`), the store setup form has one 50% quick button, and Help and the demo page say "50% whether you provide the screen or we do" (~$2,100/mo at 40 ads). Admins can still set a special percentage per location. Fast Eddies was already at 50%; no existing data changed.
- **Store owner agreement docs** (outside the app, Claude Docs):
  - Full agreement: [Store Display Space Sublease Agreement](https://claude.ai/artifact/D7zij44Lef7iLjq1QQjCqX). Now says 50% (6.2), $100 per 4-week run (6.1), "4-week ad placements" (2.2), and direct deposit through Stripe (6.3 refund-after-payout sentence, 6.4 (a)–(f), 6.6 taxes / W-9 / 1099).
  - One-page plain-English summary for the business partner: [Store Partner Agreement at a Glance](https://claude.ai/artifact/RWAbFSbBzYyQ9CPyQPW8jA). Contact line at the bottom filled in by the user.
  - The 6.4 / 6.6 draft ([link](https://claude.ai/artifact/7SWPMaBbfQeXA9aXHUBym1)) is merged into the full agreement and says so at the top.
- **Sales New lead fix** (PR #96): Store and Advertiser each keep their own draft on New lead (switching types no longer carries one business's details into the other); the Sales list search box resets with the tab, including on Back / Forward.
- **SEO and Google Analytics** (PR #97): see "SEO and analytics" below. The sitemap was submitted in Google Search Console.
- **Demo page** (`/demo`, PR #98) now lives under `src/app/(public)/demo` and uses the site's header and footer; its colours follow the site's light/dark switch (`.dark` on `<html>`), not the OS setting.

## 2026-10-29 summary

- **The new "Clean channel" screen design is live** on every store screen (switched on 2026-10-29 at about 2:20 PM in Admin Panel → Screen design). Fast Eddies has no paid ads yet, so its TV shows the "Advertise here" slide with the new brand bar; the coral sweep starts once a second slide (a real ad) exists. Switch back on the same card if anything looks wrong.
- **Phase 2 shipped:** admin test ads (preview-only; migration `0017`) and the **Sale / Offer template** (sections below), plus Post a New Ad's two-column desktop layout with a pinned screen preview.
- **Brand bar:** slim (~8% of the screen), with the full date and time and "Powered by ADSEZ.com" centred.
- **Admin Panel:** "All Ads (N)" and Total Ads count the loaded list, so they update after deletes (PR `fix/admin-ads-count`).
- **Remote access:** to reach the store's mini PC from a laptop, install a remote desktop host on it once (e.g. Chrome Remote Desktop: remotedesktop.google.com/access, a dedicated Google account, a 6+ digit PIN, Windows set to never sleep). Anything done remotely shows on the store TV.
- **Sales:** the salesperson reports a deal with **Pada Express**; as of 2026-10-29 2:15 PM they had no account, lead, ad or payment yet.
- **Test data:** the two test ads made today were deleted; no ads are in the database.

## Sale / Offer template (Phase 2, step 2, 2026-10-29)

- **What it is:** a built-in ad template the screen draws itself (`ads.template = "sale"`, fields in `ads.template_data`; photo in `ads.image_url`). Fields and limits: business name 40, offer big 8 ("20%", "$5", "BOGO"), offer small 10 ("OFF"), headline 40, details 80, ends 20 (`src/lib/ad-templates.ts`, checked by `POST /api/ads`). The ad's title elsewhere is built from them ("20% OFF any large pizza"); details become the description.
- **Drawing:** `SaleTemplate` (`src/components/display/templates/SaleTemplate.tsx`): fixed design size whose long side stretches to the space (no letterbox strips), landscape and portrait layouts, GSAP entrance (photo, offer stamp, SplitText headline, underline, details, QR) then a slow photo push; reduced motion shows it still. Shows address, phone and website (as text) when turned on; the website is also the "Scan for deal" QR (`/go/<id>` on screens, so scans count as website visits). Used on display screens (both designs), in Post a New Ad and in Review Ads.
- **Post a New Ad:** three steps for both designs (Location · Details & image · Review); Details offers "Use the Sale template" (default) or "Upload your own design". **The screen preview is the image upload:** click it or drop an image on it (`PreviewDropTarget`, one dropzone per preview); it uploads immediately. On desktop the page is up to 1,400 px wide with the form left and the pinned **Screen preview** right (droppable from Details on); on phones the live preview inside Details is the drop target. The own-design preview follows the typing (title, description, contact details beside the image area, the same rule as the screen: text shows only when a contact detail is filled in). The Details button reads "Next: Review & Pay". The own-design Review preview is 16:9.
- **Fixes:** the template headline is keyed by its text so SplitText can't leave a stale headline; the home page and public navbar render signed-out links until mounted (no hydration mismatch when signed in).
- **Next (step 3):** more templates (Grand opening, Services); the user's ad page under My Ads still shows the photo rather than the template.

## Test ads (Phase 2, step 1, 2026-10-29)

- **Admins** can tick "Post as a test ad" on Post a New Ad's Review step: no payment or review; the ad is saved `approved` + `unpaid` with `is_test = true`, and the browser opens the store's preview screen on it.
- **Where they show:** only on display previews (`/api/display/<slug>?preview=1`, which the display page requests when the URL has `?preview=`), with an amber "TEST AD" tag. Because they stay unpaid, every paid-ads query ignores them (store TVs, Live Ads, public ad page, earnings); counts that only check `approved` exclude `is_test` explicitly (admin stats, Admin Panel, store owner counts, public store page, Sales live count, "ends soon" notices); the cron expires them without an "expired" notice.
- **My Ads** labels them "Test ad"; the ad page links to the preview screen and has **Delete test ad** (admin `DELETE /api/ads/[id]`).
- **Next (step 2):** the Sale / Offer template (`ads.template = "sale"`, fields in `ads.template_data`), drawn and animated with GSAP on both designs, with an editor and live preview in Post a New Ad.

## Display screens: new "Clean channel" design (Phase 1, 2026-10-29)

- **Switch:** Admin Panel → Overview → **Screen design** (setting `display_design` in `app_settings`; switching refreshes every screen within seconds, and switching back works the same way). **On since 2026-10-29**: store TVs show the new design.
- **Preview links:** `/display/<slug>?preview=brand` (new) and `?preview=classic` (current) show either design with the store's real ads, with an orange "Preview" tag. Previews don't count ad views and don't check in on Admin → Screens. Add `&fps` for a frame-rate meter (`FpsMeter`).
- **New design:** `BrandFrame` (slim bottom brand bar, about 8% of the screen: CB mark, Community Bulletin, "Ads from your neighbors · at <store>", "Powered by ADSEZ.com" centred, "Advertise here · $X / 4 weeks", time and full date) replaces the header and footer bars; `BrandWipe` (GSAP 3.13, the coral sweep + CB flip) replaces Embla's glide, every 8 s. The ads themselves are unchanged (their CSS animations still play). Screens set to reduce motion skip the sweep.
- **Not yet:** the speed test on the store's mini PC (`/display/<slug>?preview=brand&fps`), best once ads are rotating. Phase 2 (test ads, Sale template) is done; step 3 = more templates.

## 2026-10-28 (end of day): Post a New Ad, brand template mockup

- **Post a New Ad, Choose a location** (PR #84): every active store is listed (A–Z) before searching; typing 2+ letters still searches. The picked store is outlined in blue with a "✓ Selected" tag; the separate "Selected:" box only shows when the pick isn't in the list on screen.
- **Local-business rule** (PR #84): a note under the store list, and a required checkbox on the Review step ("my business is within about 10 miles of this store, or serves its area") before Submit & Pay unlocks. `LOCAL_AD_RADIUS_MILES` (`src/types`, currently 10) drives that wording, the Help answer "Can any business advertise at any store?", the Terms ad-review section, and the "Too far from store" one-tap deny reason in Review Ads (also "Low-resolution image", "Content guidelines"). Nothing measures distance yet; see the to-do "Distance check".
- **Automatic image upload** (PR #85): choosing or dropping an image on step 3 uploads it right away (no Upload button), with "Uploading…", a Try again button on failure, and clear messages for files over 10 MB or of the wrong type.
- **Privacy:** `GET /api/locations` no longer returns store owners' names and emails (only signed-in users could call it; nothing used them).
- **Help:** store owner payouts now describe direct deposit through Stripe (it said Zelle/check and "coming soon").
- **Earnings dark mode** (PR #83): "Monthly, 15th" on the store owner Earnings page is readable in dark mode.
- **Agreement draft:** replacement wording for store owner agreement sections 6.4 (payment method and schedule) and 6.6 (taxes) is in a shared doc, [Store Owner Agreement: Sections 6.4 and 6.6](https://claude.ai/artifact/7SWPMaBbfQeXA9aXHUBym1), with [Company] placeholders and review notes.
- **Brand template mockup:** `public/demo/brand-template.html`, a standalone page (GSAP 3.13 from jsDelivr, no data) showing a brand frame on every slide, a coral-sweep + CB-flip transition between ads, an animated Sale / Offer template ("Joe's Pizza", placeholder), an advertiser flyer shown inside the frame, and the "Advertise here" slide.
  - Controls: Look (Clean channel / Bulletin card), Screen (Landscape / Portrait), Slide, Auto-play. URL options: `?kiosk` (no controls, as on a TV), `?fps` (frames-per-second meter), `?look=`, `?orient=` (default follows the screen's shape).
  - Fits and centers on any screen size. Slides hold 8 s (template), 11 s (flyer), 10 s (advertise here).
  - All motion is GSAP (timelines, SplitText headline); CSS only styles the layout. The live display screens still use their CSS animations (`globals.css`) and are unchanged.
  - 60 fps on the dev machine. Public URL once deployed: `/demo/brand-template.html` (the proxy allows `/demo/*`).

## 2026-10-28 (later): direct deposits are live

- **`STRIPE_CONNECT_ENABLED=true` and `STRIPE_CONNECT_WEBHOOK_SECRET` are set in Coolify** (live Connect webhook: `account.updated`, events on connected accounts, to `/api/payments/stripe/connect-webhook`). Store owners now see the Direct Deposit card on Earnings; admins see the Direct Deposits card on Payouts.
- **Stripe live Connect:** the platform profile is complete; branding is set (Community Bulletin, the CB icon from `src/app/icon.png`, navy `#1A3A5C`, coral `#E8563A`). The EIN is available.
- **The DD test owner was deleted** (`dd-test-owner@example.com`, their test store, 2 earnings rows and the test payout) by a one-off script, so no account holds a test-mode Stripe id.
- **First automatic run** (daily cron, 2026-10-28 8:00 AM): 0 paid, as expected: no owner has finished onboarding or has a signed agreement.
- **Agreement status on Payouts:** each owner row has Not sent / Sent / Signed buttons (`PATCH /api/admin/direct-deposits/owner/[id]` with `agreementStatus`). Owners set up from a Sales lead have no partner application, so before this their agreement could never be marked Signed and payouts stayed held.
- **Onboarding is real now:** Express onboarding asks for a real name, date of birth, SSN and bank. The test values further down only work in test mode.

## 2026-10-27 summary

- **Home page badge** now says "Now booking ad space" (was a hard-coded "Now live in 48 states").
- **Database SSL:** `DATABASE_URL` uses `sslmode=verify-full` (locally and in Coolify) instead of `require`, which silences the `pg` warning and keeps the strict check after future driver upgrades.
- **Sign in with Google** is live (section below).
- **`src/middleware.ts` is now `src/proxy.ts`** (Next.js 16 rename; same logic, exported function `proxy`).
- **Dark mode** is readable across the app: `:where(.dark)` rules and `--cb-*` variables in `globals.css` remap the hard-coded light colors. Anything that must stay white in dark mode (QR codes, the Live Ads dot) uses `dark:bg-white`.
- **Mobile:** the dashboard menu closes when a link is tapped; All Locations cards no longer squeeze on phones.
- **Admin → Screens:** the "Showing" path opens that display in a new tab.
- **Sales** page for the field sales process (section below), with migrations `0015` and `0016` applied to Neon.
- **Coolify:** all `.env.local` variables were checked against Coolify; the Git Source settings were re-saved (see Production above).

## 4-week pricing (2026-10-27)

- **Ads are priced per 4-week run and run 28 days** (`AD_DURATION_DAYS = 28` in `src/types`). This was briefly "per month / 30 days" earlier on 2026-10-27. The partner preferred 4 weeks, because "a month" varies in length and 13 runs a year earn about 7% more than 12.
- **The price field is now `pricePerRunCents`** (also `MIN_/MAX_PRICE_PER_RUN_CENTS`). The database column is still `price_per_week_cents`, so no migration was needed.
- **Copy:** says "per 4 weeks" / "4 weeks (28 days)" everywhere. Owner payouts stay **monthly** (on the 15th).
- **Cost per 1,000 shoppers** is worked out over 28 days. For Fast Eddies: $100 / (500 x 28) x 1,000 = $7.14.
- **Demo page projections** use 40 ads x $100 per 4 weeks, 13 runs a year and about 3% card fees: ~$2,100/mo average (~$25,200/yr) at a 50% share, ~$1,050/mo (~$12,600/yr) at 25%.
- **First live payment test passed on 2026-10-28:** a $10 card payment, then an admin cancel with automatic refund, at Fast Eddies. Afterwards, set the Fast Eddies price back to $100.

## Sales calendar (2026-10-31)

- **Where:** Sales → **Calendar** tab (`/dashboard/sales/calendar?month=YYYY-MM&owner=me`; `calendar/page.tsx` + `CalendarClient.tsx`). Desktop: month grid (today circled; click a day to see it in full below; double-click or **New appointment** to add; drag a chip to another day to move it). Phones: day-by-day list from today. Filter My leads / Everyone (by lead owner).
- **Shows:** appointments (coloured by type) and open leads' follow-up dates (grey ↻, click → lead; dragging one moves `leads.next_follow_up`).
- **Appointments:** `appointments` table (lead, `type` visit | call | demo | meeting, `starts_at` / `ends_at` timestamptz, place, notes, `created_by`, `reminder_sent_at`); deleting a lead deletes them. Form: `AppointmentDialog.tsx` (Radix Dialog; date and times in the browser's time zone; place suggested from the lead's address). API: `POST /api/admin/appointments`, `PATCH / DELETE /api/admin/appointments/[id]` (PATCH takes every field; a new start clears `reminder_sent_at`).
- **Google Calendar:** "Add to Google Calendar" on a saved appointment opens a filled-in event in the sales account (`googleCalendarUrl` in `src/lib/appointments.ts`); no API sync.
- **Lead page:** an **Upcoming** box (`LeadAppointments.tsx`) with the lead's appointments and **Schedule**.
- **Times:** shown in the browser's time zone only after the first render (the server is UTC), to avoid wrong times and hydration warnings. Reminders format times in Pacific (`LEADS_TZ`).
- **Bell reminders:** the daily job sends each salesperson (appointment creator, else lead owner) today's appointments, once a day (`notifyTodaysAppointments`); `POST /api/cron/appointment-reminders` (every 15 minutes) reminds once about each appointment starting within the hour (`notifyAppointmentsSoon`).
- **Dark mode:** the chips and out-of-month days carry their own `dark:` classes (the global dark-mode map doesn't cover emerald, orange, violet or slate-700).

## Ad swaps (2026-11-03)

- **Advertiser:** **Swap ad** on a paid, approved, running real ad (`canSwap` in `src/lib/ad-swaps.ts`: not a test or demo ad, `ended_at` in the future), in My Ads and on the ad's details page. It opens `/ads/new?swap=<ad id>` at the Details step, filled in from the ad (`GET /api/ads/[id]/swap`); store fixed, no payment, a required "same business" checkbox; **Send for review** → `POST /api/ads/[id]/swap`. While it waits, My Ads shows a purple note with **Withdraw** (`DELETE`, status `withdrawn`); after a denial, a red note with the reviewer's note.
- **Reviewer:** pending swaps appear in Review Ads (`dashboard/approver/page.tsx`) with a **Swap** tag and the ad they replace; only while that ad is still approved and running. `PATCH /api/ad-swaps/[id]` `{action:"approve"}` copies the new content onto the **same ad row** (title, description, image, contacts, template) in a transaction, so payment, earnings, start/end dates, QR link (`/go/<id>`), saves and counts stay; the screen refreshes. `{action:"deny", reviewNote}` (10+ characters; quick reason "Different business") keeps the current ad; no refund.
- **Notifications:** reviewers get the `ad_pending_review` bell and `sendAdSwapReviewEmail`; the advertiser gets an `ad_approved` / `ad_denied` bell and `sendAdSwapResultEmail`. No store owner notice.
- **Data:** `ad_swaps` (ad, user, status `pending | approved | denied | withdrawn`, the new content columns, review note / reviewer / time); a partial unique index allows one pending swap per ad. Approved swaps are the history; old images stay in R2.
- **Choices made:** unlimited swaps (one at a time), same business only (checked by the reviewer), counts keep adding up across versions (My Ads notes "swapped <date>").

## Sales proposals (2026-11-01)

- **Flow (updated 2026-11-09):** advertiser lead → Ad demos → **Send proposal** (`/dashboard/sales/[id]/proposal?demo=<id>`, `ProposalComposer.tsx`):
  - **Email it**: the message comes from `defaultProposalMessage` (editable). It's sent with Resend, with a **See your ad & pay** button and `replyTo` sales@communitybulletin.com.
  - **Text it / show it**: makes the link only (`send: false` to `POST /api/admin/proposals`), then Text it / Copy / Open.
  - The advertiser's page `/p/<token>` (`src/app/(public)/p/[token]/`) plays the demo ad. Two boxes, then **Pay**: `POST /api/proposals/[token]/pay` finds or creates the account by the proposal's email (no password, never signed in), copies the demo ad into a real unpaid ad, and returns a Stripe Checkout URL. That checkout comes back to `/p/<token>?session_id=…`, which records the payment.
- **On payment** (Stripe webhook and confirm route → `completeProposalPayment` in `src/lib/proposal-payments.ts`): the ad is approved and live right away (no review emails), the proposal is marked paid, the lead turns **Won** and is linked to the account, notes are added, and the creator gets a `proposal_update` bell notification. The payment page says "goes live" for these ads (`fromProposal` from `GET /api/ads/[id]`).
- **Status** (`proposalStatus` / `PROPOSAL_STATUS` in `src/lib/proposals.ts`): Sent → Viewed → Accepted → Paid, or Expired when the demo expires (30 days; Extend on the demo turns it back on). Shown as chips under the demo in `LeadDemos.tsx`; the lead page needs a refresh.
- **Viewed** is recorded the first time `/p/<token>` loads for someone who isn't a signed-in admin (opening the email alone doesn't count), with a bell notification "<business> opened your proposal".
- **Data:** `proposals` table (lead, demo, demo ad, token, email, subject, message, created_by, sent/viewed/accepted/paid timestamps, user, real ad); migration `0022_sales_proposals` (also the `proposal_update` notification type). Deleting the lead deletes its proposals; deleting an ad only clears the link.
- **Public routes:** `proxy.ts` allows `/p` and `/api/proposals/` (and `/pay`, `/api/pay/` for pay links); `robots.ts` disallows `/p/`. Access checks in `src/lib/proposal-access.ts`.

## Sales ad demos (2026-10-30)

- **What it is:** demo ads made for an **advertiser lead**, shown on the lead's store screen design through a private link, to pitch the advertiser before they pay. Admin-only (the sales manager needs an admin account).
- **Where:** the advertiser lead page in Sales has an **Ad demos** card (`src/app/dashboard/sales/[id]/LeadDemos.tsx`): Make a demo at <store> (needs the lead's store set), Show demo, Copy link, Add a demo ad, Extend 30 days (or "Turn back on" once expired), delete a demo ad, Delete demo.
- **Data:** `demos` (lead, store at creation, `token`, `created_by`, `expires_at`; migration `0019`) and `ads.demo_id`. Demo ads are test ads (`is_test`, unpaid, approved) with `demo_id` set and `ended_at` = the demo's expiry. Deleting a lead deletes its demos and their ads (FK cascade). Helpers in `src/lib/demos.ts` (30 days, token = `crypto.randomUUID()` without dashes, `demoPath`).
- **The link:** `/display/<store slug>?demo=<token>`. `GET /api/display/<slug>?demo=` returns **only that demo's ads**, no "Advertise here" slide, and 404 "This demo link has expired or was removed" when the token is unknown, expired or for another store. The screen shows a small **DEMO** tag top-left, cuts between ads without the brand sweep, and (like `?preview=`) doesn't check in as a store screen or count views.
- **Editing a demo ad:** `/ads/new?demo=<id>&edit=<ad id>` (pencil on the thumbnail; hidden on expired demos) loads the ad's design, image, offer and contact details and saves with `PATCH /api/admin/demos/[id]/ads/[adId]` (admin; the ad must belong to the demo; store, payment and status stay).
- **Adding a demo ad:** `/ads/new?demo=<id>` starts at the Details step with the store fixed and the business name, phone and address filled in from the lead (not the admin's profile, and the admin's profile isn't overwritten); no payment; returns to the lead page. `POST /api/ads` with `demoId` (admin only, demo must be open).
- **Kept out of:** store screens, `?preview=` screens (they show only test ads without `demo_id`), My Ads, the Admin Panel (its ad list, Overview counts and `/api/admin/stats`), and the store owner's location ad list.
- **API:** `POST /api/admin/demos` `{ leadId }`; `GET / PATCH { extend: true } / DELETE /api/admin/demos/[id]`.

## SEO and analytics (2026-10-29)

- **Site address:** `src/lib/site.ts` (`SITE_URL` from `NEXT_PUBLIC_APP_URL`, fallback `https://communitybulletin.com`; `SITE_NAME`, `SITE_DESCRIPTION`).
- **`/robots.txt`** (`src/app/robots.ts`): disallows `/dashboard`, `/api/`, `/display/`, `/ads/`, `/go/`, `/partners/`; points to the sitemap.
- **`/sitemap.xml`** (`src/app/sitemap.ts`, rebuilt hourly): public pages, every active store page, every running paid non-test ad.
- **Metadata:** root `metadataBase`, title template `%s · Community Bulletin`, Open Graph / Twitter defaults; per-page titles, descriptions and canonicals (help, contact and live-ads get them from small `layout.tsx` files because the pages are client components); store pages "Advertise at <store>, <city>, <ST>" with the store logo or the site image; dashboards, sign-in pages (`(auth)/layout.tsx`) and display screens are `noindex`; Organization + WebSite JSON-LD on the home page.
- **Link preview image:** `src/app/opengraph-image.tsx` (generated 1200×630 card). A page that sets its own `openGraph` must name `images` too, or it loses the site image.
- **`proxy.ts` public routes** now include `/stores` (store pages had required login, though the dashboard calls them "Public Page"), `/robots.txt`, `/sitemap.xml` and `/opengraph-image`.
- **Google Analytics 4:** measurement ID `G-TRMHS7J1CJ` (public) in `src/components/layout/GoogleAnalytics.tsx`, loaded from the root layout; skipped on `/display` and `/dashboard`. Realtime showed visits after deploy. The privacy policy's Cookies section mentions it.
- **Search Console:** sitemap submitted 2026-10-29 (it first failed to fetch because the code wasn't deployed yet).

## Environment and config

- Local config is in **`.env.local`** (git-ignored). It points at the **production** Neon database (pooled), so admin actions taken locally change live data.
- In `.env.local`, `APP_URL`, `NEXT_PUBLIC_APP_URL` and `BETTER_AUTH_URL` must be `http://localhost:3000`, or local login silently fails (the auth cookie lands on the production domain). Run locally with `npm start`; it includes Socket.io.
- **`.env` is no longer tracked** (commit `2cec282`). It still exists in older git history, including the old Coolify Postgres password.
- `drizzle.config.ts` loads `.env.local` first, then `.env`.
- **`DATABASE_URL`** ends with `?sslmode=verify-full&channel_binding=require` (locally and in Coolify).
- **Google sign-in:** `NEXT_PUBLIC_GOOGLE_CLIENT_ID` (a Coolify **build variable**) and `GOOGLE_CLIENT_SECRET`, in both `.env.local` and Coolify.
- **Stripe** runs on **live** keys in production (since 2026-10-28): `STRIPE_SECRET_KEY` (`sk_live_…`) and the live-mode `STRIPE_WEBHOOK_SECRET`. Checkout uses Stripe-hosted pages, so no publishable key is needed (`NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` and `APP_URL` in `.env.local` are unused). **Keep test keys in `.env.local`:** it points at the production database. With test keys, local scripts can't look up live payments.
- **`GOOGLE_PLACES_API_KEY`** (2026-11-15): Google Places API (New) for Sales → Find nearby businesses. It's a dedicated key named "Community Bulletin – Places (server)" in the user's "laotech" Google Cloud project, restricted to **Places API (New)** only, with no application restriction (server-side only). Without it the finder page says it isn't set up; nothing else breaks. `.env.example` has an empty placeholder. Google's terms limit how long some place details may be kept; storing businesses as sales leads you're working is the intended use, so don't export or resell lists.
- **`ENCRYPTION_KEY`** (2026-11-07): encrypts store WiFi passwords and the mini computers' Google password, PIN and Windows password; same value in `.env.local` and Coolify. See "Equipment and store setup".
- **PayPal is off** (2026-10-26) unless `NEXT_PUBLIC_PAYPAL_ENABLED=true` (`src/lib/payment-options.ts`). While it's off, checkout shows card only, `create-order` refuses, and the Help and home page text drops PayPal. Refunds of older PayPal payments still work. Turning it on needs a redeploy (build-time variable), plus `PAYPAL_MODE=live` and live credentials.

## Migrations

- Production had been built with `db:push`, so Drizzle's migration history was empty. All migrations up to `0004_ad_analytics` were recorded as applied in Neon's `drizzle.__drizzle_migrations`, so `npm run db:migrate` works normally from here.
- **Run migrations against the direct (non-pooled) Neon host:** remove `-pooler` from the hostname. Restores and DDL can fail through the pooler.
- `0003` and `0004` have hand-written timestamps (`when: 1750…`) that are older than `0002`. They are already applied, so this is harmless, but generate future migrations with `npm run db:generate` rather than writing them by hand.
- **Applied to Neon through `0036`** (`0035_free_owner_ads` and `0036_auto_assign_screens` 2026-12-06; `0033_sales_tax` and `0034_offline_store_paid` by 2026-11-26; `0032_ad_show_qr` 2026-11-17; `0030_ad_orders` and `0031_lead_places` 2026-11-15; `0022_sales_proposals` applied 2026-11-01, `0023_ad_swaps` 2026-11-03, `0024_equipment`, `0025_location_setup` and `0026_equipment_photos` 2026-11-07, `0027_equipment_remote` and `0028_equipment_windows_login` 2026-11-08, `0029_qr_counters` 2026-11-14):
  - `0012_location_traffic`: `locations.daily_customers` and `traffic_updated_at`
  - `0013_screen_devices`
  - `0014_direct_deposits`
  - `0015_sales_leads` (leads, lead_notes, `lead_stage` enum, `lead_follow_up` notification type)
  - `0016_lead_locations` (`leads.location_id`)
  - `0017_ad_templates_and_tests` (`ads.is_test`, `ads.template`, `ads.template_data`), applied 2026-10-29
  - `0018_share_50_default` (`locations.share_rate_bps` default 5000) and `0019_sales_demos` (`demos` table, `ads.demo_id`), applied 2026-10-30 (20 rows)
  - `0020_sales_appointments` (`appointments` table) and `0021_appointment_reminders` (notification types `appointments_today`, `appointment_soon`; `appointments.reminder_sent_at`), applied 2026-10-31 (22 rows). drizzle-kit printed no success line either time; a read-only check confirmed them.
- **Who runs them:** Claude's permission classifier refuses migrations against production ("Production Deploy"), so the user runs this in a PowerShell terminal in the project folder (it reads `.env.local`, uses the direct host, then clears the variable):
  `$env:DATABASE_URL = ((Get-Content .env.local | Select-String '^DATABASE_URL=').Line -replace '^DATABASE_URL=','' -replace '"','' -replace '-pooler',''); npx drizzle-kit migrate; Remove-Item Env:DATABASE_URL`
  Apply a migration **before** deploying code that reads its columns.

## Store owner earnings and payouts (Phase 1, added 2026-10-23)

- **Ledger:** `owner_earnings` has one row per advertiser payment at a location owned by a `store_owner`. Admin-owned locations earn nothing. `payouts` has one row per manual payment sent.
- **Rules:** the owner's share is the location's `share_rate_bps` (admin-set; default 25%), taken **after processor fees**. The rate is locked at payment time.
- **Pricing:** each location's `price_per_week_cents` is what Stripe and PayPal charge. Only admins can change price, share or `equipment_provided` (now informational only). The locations API strips those fields for store owners. Limits are $10–$1,000 a week and 0–90% share (`src/types`).
- **Lifecycle:**
  - **pending:** created when the payment is recorded
  - **available date:** set to the run's end when the ad is approved
  - **available:** set by the daily `POST /api/cron/expire-ads` job once the run ends, which also fetches the Stripe fee
  - **paid:** set when an admin clicks Mark paid on `/dashboard/admin/payouts`
  - **void:** set on refund
- **Payouts:** monthly, minimum $25 (`MIN_PAYOUT_CENTS` in `src/types`), by Zelle or check only. No bank details are stored. Owners enter their payout details on their Earnings page.
- **Code:** `src/lib/earnings.ts`. Hooks are in the Stripe webhook and confirm routes, PayPal capture, both approve paths, and `src/lib/refund.ts`.
- **Requires** the Coolify scheduled task that calls the cron endpoint daily. Without it, earnings never leave *pending*.
- **Phase 2 (direct deposits)** is built; see the next section.

## Direct deposits (Phase 2, built 2026-10-26, live since 2026-10-28)

- **On/off switch:** `STRIPE_CONNECT_ENABLED=true`, set in Coolify since 2026-10-28 (live keys, so onboarding and transfers are real).
- **Stripe account:** **Bulletin Board** (`acct_1QVftJIAfIVqJj1P`), the account customers pay through. A new account just for Community Bulletin is being set up to replace it (see the 2026-12-11 summary).
- **Not working yet (2026-12-11):** creating an owner's Express account fails with "You must complete your platform profile to use Connect"; the button shows a friendly message and the error is logged (`POST /api/stripe/connect/onboard`).
  - Connect is set up in **live and test mode** the same way: platform; "buyers purchase from you"; payouts split between sellers; Stripe-hosted onboarding; Express Dashboard.
  - A second, unused account (`acct_1UUztilbfkCF3OIq`) was created by mistake and can be closed.
- **Owner setup** (`/dashboard/store-owner/earnings`, `DirectDepositCard`):
  - `POST /api/stripe/connect/onboard` creates the Express account once (`users.stripe_account_id`) and returns a Stripe onboarding link.
  - Returning to the Earnings page re-checks the account with Stripe (`syncConnectAccount`), as does the Connect webhook.
  - `POST /api/stripe/connect/dashboard` returns an Express Dashboard login link.
- **Status fields:** `users.stripe_details_submitted` and `stripe_payouts_enabled` give the status: not set up, incomplete or active. `manual_payout_allowed` is the admin-approved Zelle/check exception.
- **Payout run** (`runDirectDeposits` in `src/lib/direct-deposits.ts`) pays each eligible owner's full available balance by Stripe **transfer**.
  - **Skipped:** exception owners; owners not set up or incomplete; unsigned agreements; owners already paid this month; balances under $25; and anyone whose payout exceeds the Stripe available balance.
- **Never paying twice:**
  - a unique index on `payouts` (`owner_id`, `period`, e.g. `2026-11`, Pacific time)
  - a transfer group plus idempotency key `dd_<ownerId>_<period>`
  - a check for an existing transfer in that group before sending
  - everything happens inside a DB transaction that locks the earnings rows
- **Payout records:** method `stripe`, with the transfer id in `payouts.reference` and `created_by` null for automatic runs.
- **Schedule:** the daily `POST /api/cron/expire-ads` job calls the run when it's day 15 or later (Pacific). Each owner is paid once a month, a missed day catches up, and there's no extra Coolify task.
- **Admin run:** `POST /api/admin/direct-deposits/run`, the "Run direct deposits now" button.
- **Saved and sent:** the last run is saved in `app_settings` (`direct_deposit_last_run`), and admins get a summary email when anything was paid or failed.
- **Admin Payouts page:** shows each owner's direct deposit status, the exception toggle and the agreement buttons (`PATCH /api/admin/direct-deposits/owner/[id]`). Mark paid is hidden for owners on direct deposit, and the payouts API refuses it.
- **Connect webhook:** `POST /api/payments/stripe/connect-webhook` (`account.updated`) needs `STRIPE_CONNECT_WEBHOOK_SECRET`.
- **Middleware fix:** both Stripe webhooks are now public (they check signatures). The payment webhook was previously redirected to `/login`, so payments were only recorded by the browser-side confirm call.
- **Test data:** the test-mode owner, store, earnings and payout were deleted on 2026-10-28 (the Stripe test-mode account `acct_1UV0boIYAyzHtHLa` and transfer `tr_1UV0jg…` remain in Stripe's test mode only).
- **Test values for Express onboarding (test mode only):**
  - SMS code `000000`
  - date of birth `01/01/1901`
  - address line `address_full_match`
  - SSN `000-00-0000`
  - routing `110000000`, account `000123456789` (or the "Test (Non-OAuth)" bank)
- **Stripe costs (confirm):** about $2 per paid owner per month, plus 0.25% + 25¢ per payout, absorbed by us.

## In-app notifications (bell), added 2026-10-23

- **Separate Socket.io namespace `/notifications`** in `server.ts`:
  - It has its own login check, which reads the better-auth session cookie when a user connects.
  - Each user is placed in their own room, `user:<id>`, chosen by the server.
  - The default namespace (`display:<slug>` and `dashboard` rooms, with the `ads:refresh` and `ad:status_changed` events) is unchanged and still needs no login. Display screens never connect to `/notifications`.
- **The database is the source of truth:** `notifications` rows use `channel = 'socket'`, with `read_at` and `link`. The bell refetches `GET /api/notifications` on every connect or reconnect and when the browser tab regains focus. The socket `notification:new` event is only a nudge.
- **Sending:** `notifyUser()` and the event helpers in `src/lib/notifications.ts`. They never throw.
- **Hooked into:** payments (advertiser, reviewers, store owner), approve, deny, admin cancel, the cron job (expiring within 24h, expired), earnings release, and payouts.
- **UI:** `src/components/layout/NotificationBell.tsx`, in the dashboard sidebar, the dashboard mobile header, and the public navbar when logged in.
- **Limit:** pushes reach only users connected to this one server process. Running several app instances later would need the Socket.io Redis adapter.

## Admin-created accounts and temporary passwords

- **What admins do:** on the Users tab, **Add user** creates an account with any role. **Reset password** issues a new temporary password. Both show the password once (format `Word-Word-Word-NN`). It expires after 7 days (`TEMP_PASSWORD_DAYS`).
- **Account state:** admin-created accounts are email-confirmed, with `users.must_change_password = true`. `requireAuth()` redirects flagged users to `/set-password`. Only `POST /api/user/set-password` opts out (`allowTempPassword`).
- **Expiry:** an expired temporary password is refused at sign-in in the auth `session.create.before` hook, with a 403 message the login page shows.
- **Welcome email:** optional `sendAccountCreatedEmail`. It never includes the password.
- **Code:** `src/lib/temp-password.ts`, which hashes with better-auth's own hasher and writes the `credential` account.

## Changing your email (2026-12-06)

- **Steps:** Account → Change email. The new address and current password send a 6-digit code to the **new** address; nothing changes until it's entered. Then other devices are signed out and the old address gets a notice.
- **Google-only accounts** have no password, so they must have signed in within the last 15 minutes.
- **Limits:** codes last 15 minutes, 5 wrong tries per code, 8 requests an hour (wrong passwords count).
- **Code:** `src/lib/email-change.ts` and `/api/user/email` (POST sends the code, PATCH confirms). Pending changes are kept in `verifications`.

## Sign in with Google (2026-10-27)

- **On/off:** on when `NEXT_PUBLIC_GOOGLE_CLIENT_ID` (build variable) and `GOOGLE_CLIENT_SECRET` are set (`src/lib/google-auth.ts`, `socialProviders` in `src/lib/auth/index.ts`). Without them the "Continue with Google" buttons are hidden. Both are set in Coolify and `.env.local`.
- **Google Cloud:** OAuth client "Community Bulletin" (Web application) in the **laotech** project. Redirect URIs: `https://communitybulletin.com/api/auth/callback/google` and `http://localhost:3000/api/auth/callback/google`. The consent screen's Branding (app name, support email) and Audience (must be **In production**) are set there.
- **Accounts:** a Google sign-in with the same email as an existing account links to it (Google confirms the email). New Google users get role `user`; store owners apply at `/partners/apply`.
- **Errors** (e.g. suspended account) return to `/login?error=…`, which shows a message.

## Sales leads (2026-10-27)

- **Page:** **Sales** (`/dashboard/sales`), admin-only (the co-founder doing sales is an admin). A `sales` role can come later.
- **Process (two tabs):** 1 · **Stores**: sign up store owners to host a screen (`kind = store_partner`). 2 · **Advertisers**: sign up businesses near each store (`kind = advertiser`). **Goal: 40 live ads per store** (`ADS_PER_STORE_GOAL` in `src/lib/leads.ts`).
- **Tables** (migrations `0015_sales_leads`, `0016_lead_locations`): `leads` (kind, business, contact, phone, email, city, address, source, `stage`, `next_follow_up`, `lost_reason`, `location_id`, `owner_id`, linked customer `user_id`, `won_at`) and `lead_notes` (time-stamped history).
- **`location_id`:** for an advertiser lead, the store they'd advertise at; for a store lead, the location it became. **Set up this store** on a store lead opens the new-location form pre-filled from the lead (`?lead=<id>`); the store belongs to the lead's linked account (promoted to store owner, agreement `not_sent`), or to the admin if none is linked, and the lead is marked Won with a note.
- **Store goal cards** (Advertisers tab): per active store, ads live now (approved and inside their run dates) out of 40, plus paid ads awaiting review and open / interested advertiser leads. Clicking a card filters the leads to that store.
- **Stages:** new → contacted → interested → won / lost. Stage changes add an automatic note; Won sets `won_at`; Won/Lost clear the follow-up; Lost asks for a reason.
- **Follow-up dates** are calendar days in Pacific time (`src/lib/leads.ts`).
- **List:** counts (due today, overdue, interested, won in 30 days) double as filters; search, stage (default: open leads), follow-up window, city, owner, sort; 25 per page. Filters are in the URL. Quick actions: stage, follow-up tomorrow / +1 week / date. Tap to call or email.
- **Lead page:** details (edit), notes timeline, stage and follow-up, delete. **Link account** attaches the customer account (by email) and shows what it has paid: kept so sales credit or commission can be calculated later (payments from that account after `won_at`).
- **Reminder:** the daily cron (`notifyLeadFollowUps`) sends each owner one bell notification when they have follow-ups due today or overdue (split into stores and advertisers), at most once a day.
- **API:** `POST /api/admin/leads`, `PATCH`/`DELETE /api/admin/leads/[id]`, `POST /api/admin/leads/[id]/notes`.

## "Advertise here" slide on display screens

- **Built-in slide:** `AdvertiseHereSlide` (now shared, in `src/components/display/AdvertiseHereSlide.tsx`, with the motion helpers and layout hooks), a built-in slide (not an ad record). It appears after every N paid ads, once per loop when a store has fewer than N, and alone when a store has none. It's never counted as an ad view.
- **Settings:** stored in `app_settings`, key `advertise_slide` (enabled, headline, sub-line with `{store}`, every N). They're edited on the Admin Panel's Overview tab, and saving refreshes all screens. The display feed returns them as `advertiseSlide`.
- **QR code:** opens `/ads/new?location=<slug>&src=screen`. Post a New Ad pre-selects the store through `GET /api/locations?slug=`.
- **Return trip after login or sign-up:**
  - The proxy (`src/proxy.ts`, formerly `middleware.ts`) keeps the query string in `callbackUrl`.
  - Login and register read it with `useNextParam()` and pass it to sign-in, Google sign-in, the verification email (`callbackURL`) and the links between the two pages.
  - `safeNext()` allows same-site paths only.
- **House slides (2026-11-02):** the slot takes turns between `AdvertiseHereSlide`, `SampleAdHouseSlide` and `FamilyHouseSlide` (`src/components/display/HouseSlides.tsx`). Settings `showSample` and `showFamily` (both default on; missing counts as on) are switches under "Take turns with" in the Admin card. With no paid ads, all enabled house slides show; on the brand design they glide between each other, and the coral sweep plays only when a paid ad is involved. The sample slide's QR opens the same Post a New Ad link ("Scan to advertise"). The family slide shows the sister sites by name only.
- **Later (option 2):** custom house ads (admin-made, no payment, chosen stores), for example a store's own "Welcome to Fast Eddies" slide or free community spots.

## Display screens (2026-10-24)

- **Layouts:**
  - Portrait phones (`usePortraitPhone`, ≤820px) stack the image on top, with the text and QR below.
  - Short landscape (`useShortLandscape`, height ≤560px) is compacted.
  - TVs and computers are unchanged.
  - The root uses `100dvh` with a `100vh` fallback (`.cb-display-root` in `globals.css`).
- **Motion** (CSS in `globals.css`, all off for `prefers-reduced-motion`):
  - Slow zoom on photos (`cb-kenburns`, gentler `cb-kenburns-soft` for image-only ads).
  - Title words reveal one by one (`cb-word`, 180ms apart) and then pop (`cb-pop`), with a coral bar (`cb-underline`); the rest of the text rises after (`cb-rise`).
  - Triggered by the selected slide, starting `REVEAL_START_MS` (280ms) into the glide.
- **`?ad=<id>`** opens the screen on that ad (used by "View Live Display" links and the approval email).
- **iPhone has no page fullscreen:** a "Full screen tip" explains Add to Home Screen instead. The display layout and `public/display.webmanifest` open it standalone.
- **Tap/hover controls:** Home, Fullscreen, ♡ Save and Share for the ad on screen. Store TVs never show them.
- **Offline:** screens keep the current ads and retry silently; a never-loaded screen shows "Connecting…".
- **Auto-reload after deploys:** `/api/display/[slug]` returns `version`, set per server process (`globalThis.__cbServerVersion`). Screens reload once when it changes, except a screen in page full screen (the on-screen button), which keeps playing and reloads when full screen ends, because a reload would end it (2026-12-11). The carousel also resets to the first slide if its current slide disappears.
- **Stuck screens reload themselves** (2026-12-11): an inline script in `src/app/display/layout.tsx` reloads the page after a minute unless the page's code has started (`window.__cbDisplayReady`), e.g. when the internet dropped while it loaded.
- **Store traffic:** `locations.daily_customers` is admin-set in Edit Location and dated automatically (`traffic_updated_at`). It's shown as "~500 shoppers a day" on that store's Advertise slide only (not on `/display/all`), in Post an Ad together with the cost per 1,000 shoppers (`src/lib/traffic.ts`), and on the location page.

## All-locations screen and Live Ads (2026-10-25)

- **`/display/all`:** the reserved slug `all` in the display API returns every live ad from active stores, plus "From $<lowest price>". It uses generic copy, doesn't count views, and its QR code goes to `/ads/new` with no store chosen.
- **Instant updates:** `notifyDisplayScreen()` also pushes `ads:refresh` to the `display:all` room.
- **Live Ads:** with no ads live anywhere (and no search), `/live-ads` opens `/display/all` full screen in an iframe with a Close button (`AdvertiseFullscreen`). A search with no results shows a "Your ad could be here / Post an Ad" card instead.

## Remote screen setup (2026-10-26)

- **Check-ins:** every display page (including the iframe inside Live Ads) keeps a random device id in localStorage (`src/lib/screen-device.ts`). It checks in about once a minute through public `POST /api/display/screen/checkin`, which records it in `screen_devices` and ignores bots, including headless browsers.
- **Admin page:** **Admin → Screens** (`/dashboard/admin/screens`) lists screens with online status, time on the current page without a break, check-ins, device and IP. **Store TVs** (assigned) are separate from **Other browsers**, which are mostly people looking. **This is the <Store> TV** assigns and names a screen in one click (`PATCH /api/admin/screens/[id]`).
- **Automatic assignment** (2026-12-06, `autoAssign()` in `src/lib/screens.ts`): an unassigned screen that shows one active store's page for 2 hours (`AUTO_ASSIGN_HOURS`) is assigned to it and named "<Store> TV".
  - A silence over 10 minutes or a change of page starts the 2 hours again.
  - It skips phones, browsers where someone is signed in, stores with an assigned screen seen in the last 7 days, and screens an admin unassigned. A store's second TV is assigned by hand.
  - `screen_devices.assigned_by` is `auto` or `admin` (null if assigned before this).
  - For a new store: open its display page on the TV, leave it on, and don't sign in on it.
- **Switching:** the screen switches to `/display/<slug>` (the whole tab, even from inside the iframe) at its next check-in. It remembers the slug, so `/live-ads` jumps straight there after a reboot.
- **Clean-up:** unassigned devices not seen for 30 days are deleted when the Screens page loads.
- **Fast Eddies TV:** assigned this way on 2026-10-26 (IP 174.61.164.96, label "Fast Eddies TV"), after it had been set up pointing at `/live-ads`.

### Store TV computers (kiosk setup, 2026-12-11)

- **Why:** a web page can't put itself in full screen; browsers only allow it after a real click or key press. Chrome's kiosk mode opens full screen with no click, so it's set up on the store's Windows TV computer instead.
- **How:** the store's page (Locations → the store) has a **"Full screen on the store's Windows computer"** card (`KioskSetupCard` in `LocationDetailClient.tsx`). Its command downloads `public/screen-setup.ps1` (public at `/screen-setup.ps1`, listed in `src/proxy.ts`) and runs it with `-Slug <slug> -StartNow -NightlyRestart 04:00`. The address comes from `NEXT_PUBLIC_APP_URL`, so a command copied from the local site says `localhost:3000` and won't work at a store; copy it from the live site.
- **Steps:** remote in, signed in as the Windows account the TV uses (a local account); open Windows PowerShell **as administrator** (Start → type PowerShell → right-click → Run as administrator); paste the command; type the account's Windows password if it asks (Enter if it has none); green `[ok]` lines mean it worked; restart once to check that it goes straight to the ads.
- **Through Chrome Remote Desktop**, Win+R and Alt+F4 can go to your own computer. Type commands (e.g. `netplwiz`) in the store computer's PowerShell or Start menu instead, and for Alt+F4 use the side panel's Full-screen with Send system keys, or Ctrl+Alt+Del → Task Manager → end Chrome.
- **What the script does:**
  - Saves a start-up script (`%LOCALAPPDATA%\CommunityBulletin\start-screen.ps1`) and a shortcut to it in the Startup folder. After a restart it waits (up to 5 minutes) until `/api/health` answers, closes any running Chrome, and opens the screen with `--kiosk`.
  - Removes other Chrome start-up entries (Chrome's "Launch when Windows starts" and Startup-folder shortcuts), since a Chrome already running makes Windows ignore `--kiosk`.
  - Turns off Chrome background mode, translate, notifications, promo tabs, password and autofill prompts (Chrome policies, HKLM when run as administrator).
  - Sets the screen and computer to never sleep when plugged in (and no password prompt on wake), and adds a nightly restart task (`Community Bulletin nightly restart`).
  - Switches off Windows set-up reminders, the welcome screen after updates, tips and pop-up notifications (HKCU `UserProfileEngagement\ScoobeSystemSettingEnabled`, `ContentDeliveryManager` values, `PushNotifications\ToastEnabled`).
  - Switches off OneDrive: removes its HKCU Run entry (saved to `%LOCALAPPDATA%\CommunityBulletin\onedrive-startup.txt` for `-Uninstall`), closes it, and as administrator sets policy `DisableFileSyncNGSC`. Files in OneDrive stay online.
  - **Automatic sign-in:** green if it's already on for this account; a warning if Windows signs in as a different account. If it's off, it asks for the password (hidden, checked with `PrincipalContext.ValidateCredentials`, 3 tries; Enter skips) and turns it on like netplwiz / Sysinternals Autologon: the password goes in the LSA protected store (`DefaultPassword`), `AutoAdminLogon`=1 and `DefaultUserName` / `DefaultDomainName` are set, a plain-text `DefaultPassword` registry value is removed, and `DevicePasswordLessBuildVersion` is set to 0. The password is never in the command, on the site or in a file.
  - `-StartNow` closes all Chrome windows and opens the screen right away.
- **Leaving kiosk mode:** Alt+F4. Run the command again, or restart, to bring it back.
- **Password changed?** Run the store's command with `-NewPassword` added (or the script with only `-NewPassword`) and type the new password, or the TV stops at the lock screen after the next restart.
- **Copy the command on your own computer** and paste it through Chrome Remote Desktop, rather than signing in to the site on the TV computer.
- **Which store is this computer at?** `Invoke-RestMethod https://api.ipify.org` prints its internet address; compare with the IPs in Admin → Screens. Chrome Remote Desktop names have been wrong before, and an IP only shows which computers share a connection, so when in doubt check the store's TV in person or with a photo (the bottom bar names the store).
- **Assigning:** an assigned screen goes to its store's page within a minute, whatever it opened. The one-click "This is the <Store> TV" button names the store it's currently showing; to assign it elsewhere, use the dropdown and Save. Unassign a store's old screen when its TV is replaced (e.g. after moving from Edge to the Chrome kiosk, the device id changes).
- **Undo:** the same command with `-Uninstall` in place of `-StartNow -NightlyRestart 04:00`. It puts back Chrome's settings, Windows reminders and OneDrive; sleep and automatic sign-in are left as they are (turn sign-in off in netplwiz).
- **Moving a TV to another store:** run the command from the new store's page.

## Locations (2026-10-25)

- **Edit Location:** has Country, State, City and ZIP dropdowns. The PATCH accepts all four together and checks that the ZIP belongs to the city, the city to the state, and the state to the country.
- **Admin Danger zone:**
  - **Deactivate / Reactivate.** Admins still see inactive stores on All Locations, labeled Inactive.
  - **Delete** (`DELETE /api/locations/[id]`, admin only, type the store name to confirm). It's refused when the location has payments or owner earnings; otherwise it removes the location and its unpaid draft ads.

## Equipment and store setup (2026-11-07)

Admin only: `/dashboard/admin/equipment` (sidebar "Equipment", under Screens). Two tabs:

- **Store setup** (default): one row per active location with checklist progress (x/6), item count, screen online status (screens assigned on the Screens page, seen in the last 3 min), WiFi status, and a **live screen link + QR code** (`${NEXT_PUBLIC_APP_URL}/display/<slug>`; click the QR for a big one with Copy / Open). A row expands to:
  - **Checklist** (`SETUP_STEPS` in `src/lib/location-setup.ts`): delivered, TV mounted, mini computer set up, connected to WiFi, screen paired, first ad showing. Ticking saves at once with the date. Manual; "paired" and "delivered" only show hints (screens assigned/online, items listed).
  - **WiFi & contact:** WiFi name, password, store contact + phone, network notes.
- **Equipment list** (`?tab=items`): items per store, or "In stock" with no store. Types and statuses are in `src/lib/equipment.ts` (plain text columns, so adding a type needs no migration). Picking a store sets status Installed; clearing it sets In stock. A mini computer can be linked to a screen device to show online/offline. Filters, search, "Show retired"; Delete asks first (Retired is preferred for old gear).

Tables: `equipment` (`0024`; `location_id` and `screen_device_id` set null on delete) and `location_setup` (`0025`; one row per location, created on first save, cascade delete; `checklist` jsonb of step → date).

**WiFi passwords** are encrypted with AES-256-GCM (`src/lib/secret-box.ts`, stored as `v1:iv:tag:data`) using **`ENCRYPTION_KEY`** (32 random bytes, base64). The page only gets `hasPassword`; the password is fetched from `GET /api/admin/location-setup/<id>/password` (admin only, `no-store`) when "Show" is clicked. **The key must be identical in `.env.local` and Coolify** (shared database); with a different or missing key, saving refuses with a message and "Show" says the password can't be read. Lost key = re-type the passwords. Never put the key or passwords in chat, HANDOFF or git. To make a key (PowerShell, doesn't print it): `$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); Add-Content .env.local "ENCRYPTION_KEY=$([Convert]::ToBase64String($b))"; Remove-Variable b`

**Photos** (`equipment_photos`, `0026`; cascade with the item): Photos section in the add/edit form ("Add photos" offers camera or library on phones; new items queue photos and upload on save), up to 4 thumbnails per item in the list with a full-size viewer (arrows, Esc). Code: `EquipmentPhotos.tsx`.
- The browser shrinks each photo (1600 px JPEG + 400 px thumbnail) before upload, which also strips GPS/EXIF and turns iPhone HEIC into JPEG; the server accepts only JPEG bytes (5 MB / 1 MB caps).
- Stored in R2 at `files/equipment/<item id>/<random>.jpg` (and `-thumb.jpg`) via `putFile` in `src/lib/storage/r2.ts`. Shown through `GET /api/admin/equipment/photos/<id>[?size=thumb]` (admin only), which redirects to a 10-minute signed link (`createSignedReadUrl`). Deleting a photo or an item removes the R2 files too.
- **Privacy caveat:** the bucket is public, so a photo's permanent public URL works for anyone who has its exact key (random, never on the page, but visible inside the signed link). For full privacy, move these photos to a separate private bucket (small change: a second bucket name in `r2.ts`). Router photos can show WiFi passwords.

**Remote access & Windows login** (mini computers; `0027`, `0028`): plain columns `remote_account`, `remote_url`, `remote_computer_name`, `windows_user`; encrypted `remote_account_password_enc`, `remote_pin_enc`, `windows_password_enc` (same `ENCRYPTION_KEY`). Save routes go through `equipmentColumns()` in `src/lib/equipment-server.ts` (a secret left out keeps the saved one, null clears it; no key → 503 with a message). The page only gets `hasRemotePassword` / `hasRemotePin` / `hasWindowsPassword`; values come from `GET /api/admin/equipment/<id>/secret?field=password|pin|windows` (admin only, `no-store`) on "Show". `SecretField.tsx` is the reusable Show / Copy / Change / Keep old input (the WiFi field in `StoreSetupClient.tsx` predates it and has its own copy). Changing an item's type away from Mini computer clears these fields on save. `remote_url` must start with http(s):// (it's rendered as a link).

**Store screens and memory:** screens draw only the nearby ad slides and uploads are max 1920 px (see the 2026-11-09 summary), so a 40-ad loop is light enough for an 8 GB mini computer.

Ideas not built yet: printable QR labels per device (scan → its record), offline-screen alerts, a history log (moves/repairs).

## Sharing and deploys

- **`ShareButton`** (`src/components/ui`): native share sheet, or a menu (copy link, Facebook, X, WhatsApp, email). It's on the public ad page, the advertiser's live ad page and the display controls. The public ad page has Open Graph and Twitter preview tags using the ad image. If WhatsApp previews lack the image (WebP), add a JPEG preview image.
- **Zero-downtime deploys:** Coolify health check on `GET /api/health` (public; checks the DB within 4s). Without it, Traefik shows "no available server" during deploys.

## Store partner applications (2026-10-25)

- **How people apply:**
  - The register page's "I own or manage a store" checkbox reveals store fields (`StorePartnerFields`, schema in `src/lib/partner-application-schema.ts`). After `signUp`, the form posts to public `POST /api/partners/apply-signup`, which only accepts unconfirmed accounts created in the last 30 minutes.
  - Signed-in users (including Google sign-ups) apply at `/partners/apply` (`POST /api/partners/apply`).
- **Table:** `partner_applications` (migration 0011), with the address as free text. Status: pending → approved / declined. One pending application per user.
- **Admin page:** `/dashboard/admin/applications`, via `PATCH /api/admin/applications/[id]` with `{action: approve | decline | agreement}`.
  - **Approve:** role `user` becomes `store_owner`, and `users.partner_agreement_status` is set to `not_sent`.
  - **Set up location:** opens `/dashboard/store-owner/locations/new?application=<id>`, pre-filled, and `POST /api/locations` with `applicationId` creates the store under the applicant's account.
  - **Notifications:** bell and email to admins on a new application, and to the applicant on approve or decline.
- **Agreement:** `users.partner_agreement_status` is `not_sent`, `sent` or `signed`; `null` means not tracked (older partners). Manual payouts are refused until it's `signed`, and the Payouts page shows a notice. Signing itself happens outside the app for now.
- **Applicant status:** shown on My Ads, and as a step-by-step panel (`ApplicationStatus`, 2026-12-11) on `/partners/apply` and on the store owner dashboard until they have a store. The menu item becomes **My Application** once they've applied.

## Saved ads (wishlist hearts)

- **Table:** `saved_ads` has primary key (`user_id`, `ad_id`), cascading on user and ad delete, and an index on `ad_id` for per-ad counts (migration 0010).
- **API:** `GET`/`POST`/`DELETE /api/saved`, signed-in users only (401 in the route; the proxy also requires a session).
- **UI:**
  - `HeartButton` (`src/components/ui`): `overlay` variant on Live Ads cards, `pill` variant on the public ad page. Signed-out visitors go to login and are returned to the page.
  - Shared client store in `src/lib/use-saved-ads.ts`, with one fetch per page and optimistic updates.
  - `/dashboard/saved` lists saved ads; "Saved" is in the dashboard menu.
  - Advertisers see a **Saves** count on the ad page's Performance card and in My Ads.

## Ad analytics definitions

- **Screen views** (`ads.view_count`): one each time a display screen actually shows the ad.
  - Sent by `display/[slug]` on each carousel `select`, plus once at load. Data refreshes never re-count.
  - Recorded by public `POST /api/ads/[id]/track` with `{event:"view", location:<slug>, device:<screen device id>}`. It only counts approved, currently running ads booked at that store, **shown on a screen registered to that store** (a `screen_devices` row with that `location_id`, set in Admin → Screens; since 2026-11-03). View Live tabs, store owners' browsers and localhost play ads but don't count. **Views count only once a new store's TV is assigned**, which happens by itself after about 2 hours (see "Remote screen setup") or in Admin → Screens.
  - **At most one view per ad per screen per minute** (since 2026-11-14; was 5 seconds). Only a counted view restarts the minute. In memory, per server process, so a restart forgets it.
  - Dashboard page opens no longer count.
- **Website visits** (`ads.website_click_count`): opening the advertiser's website. That's a QR scan of a website-only ad, **See the deal** on the QR page (`/go/[id]/deal`), or a website-link click on the public ad page (track route, `website_click`), both through `recordWebsiteVisit()` in `src/lib/click-tracking.ts`.
  - Counted once per IP per ad per minute (shared between both paths).
  - Bots and link-preview fetchers are skipped by user-agent.
  - Visitors are always redirected, whether or not the visit is counted.
  - The owner's own dashboard link isn't tracked, and the old `/api/ads/[id]/visit-website` route was removed.
- **QR scans** (`ads.qr_scan_count`): every scan of the screen's QR code (`/go/[id]`), whatever the shopper does next. **Directions** (`directions_click_count`): taps on Get directions or the map links (`/go/[id]/map`). **Calls** (`call_click_count`): taps on Call (`{event:"call"}` on the track route). All through `recordAdEvent()`: one per IP per ad per minute per kind, bots skipped.
- **Reset:** view counts and website visits were inflated before these fixes and were reset to 0 at deploy. **All five counters were reset to 0 again on 2026-11-14** after the one-view-per-minute fix.

## QR code page (2026-11-14)

- **An ad can turn our QR code off** (`ads.show_qr`, since 2026-11-17): use `showsQr(ad)` rather than `hasQr(qrOffer(ad))` wherever the screen decides whether to draw the QR.
- Files: `src/app/go/[id]/route.ts` (scan; decides page or straight to the website), `src/app/go/[id]/options/page.tsx` + `CallButton.tsx`, and `src/app/go/[id]/deal/route.ts` and `map/route.ts`. All of `/go/...` is in the proxy's public routes.
- What it offers comes from `qrOffer(ad)` in `src/lib/ad-templates.ts`: deal = website shown, directions = address shown, call = phone shown. Older ads with a website but the show switch off still go to the website.
- A route file may only export handlers, so the helpers (`websiteUrl`, `mapsUrl`, `qrOffer`, `qrLabel`, `qrCaption`) live in `ad-templates.ts`.

## Multi-store orders (2026-11-15)

- **Model:** one checkout for the same ad at several stores. Each store still gets **its own ad row** (`ads.order_id` → `ad_orders`), with its own payment row, review, screen, counts and store earnings. Screens, earnings, payouts and the QR page needed no changes.
- **Ad form** (`src/app/ads/new/page.tsx`): new ads can tick several stores (`picked[]`; `selectedLocation` is the first). Demo ads, edits and swaps stay single-store (`multiStore`). A sticky bar in the list shows "x of y selected · $total" with **Select all** (all *shown* after a search) and **Clear**; the review step lists stores and the total.
- **Posting** (`POST /api/ads`): `locationIds[]` (max 25) creates an `ad_orders` row and one ad per store; the response is the first ad plus `orderId` and `adIds`.
- **Checkout** (`create-checkout`): for an ad with `orderId`, one Stripe session with **a line per unpaid store**, each line's product carrying `metadata.adId`; session metadata `{adId: first ad, userId, orderId}`. The payment page lists the stores and "Total · one payment"; PayPal is hidden for orders.
- **Recording** (`recordPaidCheckout()` in `src/lib/stripe-checkout.ts`, **now also used by the webhook**): for an order, it reads the session's line items (`listLineItems`, product metadata) and writes **one payment row per store** with that line's amount, all sharing the payment intent. It marks the ads paid, sets `ad_orders.paid_at`, and sends one receipt, one "submitted" and one review email per order. Single-store ads are recorded as before.
- **Money safety for shared payments:** `processAdRefund` passes `amount: payment.amountCents` (refunds only that store's share; same as before for single ads), and the Stripe fee lookup at earnings release splits the fee by each row's share of the payment intent (`fetchStripeFeeCents(intent, rowAmount)` in `src/lib/earnings.ts`).
- **Tested 2026-11-15** (Stripe test mode, admin-owned stores so no earnings): 3 stores gave one $300 payment and three $100 payment rows; refunding one store refunded $100 of $300 in Stripe; each store's preview screen showed its copy of the ad. The test rows were deleted.
- **Step 2 (not built):** group an order in My Ads ("Running at 3 stores") and Review Ads; one "new ad to review" notice per order (today each store's ad notifies every admin/approver, 12 bells for a 3-store order); optional multi-store discount and "select all in a city".

## Nearby finder and Find email (2026-11-15)

- **Find nearby businesses:** Sales → Advertisers → **📍 Find nearby businesses** → `/dashboard/sales/nearby` (admin only).
  - Pick a store and it lists businesses **within 1 mile, closest first**: name, Google type, distance, address, phone and website. **Chains** are hidden behind "Show chains (N)" (a name list in `src/lib/nearby-places.ts`). Rows already in the pipeline show "already a lead ↗".
  - Tick businesses (or **Tick all**), then **Add N as leads**: advertiser leads for that store, source `nearby` ("Nearby finder"), `ownerId` = the admin, with a note giving type and distance. Duplicates are skipped by `place_id` or the same business name.
  - **API:** `GET /api/admin/leads/nearby?store=<id>` and `POST /api/admin/leads/nearby {storeId, businesses}`.
  - `src/lib/nearby-places.ts`: Places API (New) **Text Search** places the store from its address (cached per process), then **3 Nearby Searches** (max 20 each) over business-type groups likely to buy local ads; results are merged, open businesses only, closest first. Not every Google "type" name is accepted ("tax_preparation_service" was rejected, so "accounting" is used instead).
  - New lead columns: `website`, `category`, `place_id` (indexed).
  - Fast Eddies on 2026-11-15: 58 within 1 mile (48 local, 10 chains), 53 with a phone, 43 with a website.
- **Find email:** on a lead's page (`sales/[id]`), the website and business type now show. With a website and no email, **"Find email on their website"** calls `POST /api/admin/leads/[id]/find-email`, which reads the home page plus its contact/about page and lists published emails (own domain first, max 5). Clicking one saves it through the normal lead edit. **Google Places never provides emails.**
  - `src/lib/find-email.ts` **fetches public http(s) sites only.** Every address, redirects included, is resolved and refused if it's private or local (localhost, 10.x, 172.16–31.x, 192.168.x, 169.254.x, IPv6 local, other ports, `file:`). Limits: 8 s and 1.5 MB per page. Refused or unreachable sites simply return none. Keep these checks if you change it.
  - Tested: Woods Coffee gave info@ and donations@; Dick's Drive-In and Bento Time list none (contact forms only).

## To do

- [ ] **Stripe account switch** (see the 2026-12-14 summary): waiting on the **EIN and bank account** from the business partner. Then the webhooks, the three keys in Coolify, and the tests. The old account's EIN to-do no longer matters once switched.
- [ ] Watch for the email saying Stripe's account review is complete (it said 2–3 days on 2026-10-27).
- [ ] In Stripe → Webhooks (live), check that deliveries to `/api/payments/stripe/webhook` succeed. The test payment was recorded; confirm the webhook also returned 200, not only the browser confirm call.
- [ ] Optional: turn off Link's **Bank** and **Klarna** options in Stripe (Settings → Payment methods) to keep checkout to cards. Bank payments work, but the advertiser sees "payment not confirmed" until the payment clears.
- [ ] **Local checkouts:** local `.env.local` (test keys) points at the production database, so a local test checkout would create a fake "paid" ad and owner earnings in production. Avoid local test checkouts, or set up a Neon branch for local development.
- [ ] **Stripe, new account:** set up Connect (platform, Express, Stripe-hosted onboarding) and finish its **platform profile**; set Public details ("Community Bulletin", support email and phone). Can be done before the EIN arrives.
- [ ] **Direct deposits, remaining:**
  1. Partner sign-off on direct deposits and Stripe's costs.
  2. Store owner agreement: the direct-deposit wording (6.3, 6.4, 6.6) and 50% share are now in the [full agreement](https://claude.ai/artifact/D7zij44Lef7iLjq1QQjCqX). Fill in the blanks and the legal entity, then partner and attorney review (especially 6.3 and 6.4). The agreement lives outside the app.
  3. First real owner: they onboard from Earnings with their real details, an admin marks their agreement **Signed** on Payouts, and from the 15th their available balance (at least $25) is paid automatically.
  4. **1099 tax forms:** Stripe opens Connect → Tax forms only once there's a US connected account. After the first owner onboards and before January 2027, turn on 1099 reporting and pick the form type (MISC vs NEC: ask the accountant).
- [ ] **Brand template (display screens):**
  1. Test the speed on the store's mini PC with the real new design: open `communitybulletin.com/display/<store slug>?preview=brand&fps` for a minute (in person or by remote desktop), then reopen the store's display page. The mockup (`/demo/brand-template.html?kiosk&fps`) tests the heavier Phase 2 template animation. Meanwhile: Chrome DevTools → Performance → CPU 4× / 6× slowdown with `?fps`. Smooth = about 60 fps.
  2. Done: look chosen (**Clean channel**), Phase 1 (brand frame + transition) live on all screens since 2026-10-29, Phase 2 steps 1–2 (test ads, Sale / Offer template) live.
  3. Next: **Grand opening** and **Services** templates (same pattern as `SaleTemplate` + `src/lib/ad-templates.ts`, then a template picker in Post a New Ad); show the template on the ad's page under My Ads (it still shows the photo); later seasonal themes and comparing QR scans of template ads vs flyers.
- [ ] **Pada Express:** have the salesperson add them in Sales (Advertisers tab, store Fast Eddies) and, once they sign up, link their account on the lead. Their ad will arrive in Review Ads after payment; with the Sale template it shows animated there.
- [ ] **Distance check (local-business rule, step 2):** ask for a business ZIP in Ad Details, load free US Census ZIP centroids, warn before payment when the business is farther than `LOCAL_AD_RADIUS_MILES` from the store, and show "~N mi from store" in Review Ads. Later: a per-store radius and a store list sorted by distance.
- [ ] Optional: hide the clock on display screens while the tap/hover controls are showing (they overlap on desktop).
- [ ] **Search Console:** check the sitemap shows "Success" and pages start appearing under Pages → Indexed. Optional: in Google Analytics, define internal traffic (office / home IPs) and turn on the Internal traffic filter.
- [ ] **Sales calendar, check:** after a run of the appointment-reminders task, its Coolify log shows `{"success":true,"sent":N}`; add a test appointment 30–45 minutes ahead once to see the bell reminder, then delete it. Ideas: week view, a per-salesperson filter once there's a Sales role, reminders by email as well.
- [ ] **Sales demos, ideas:** a "Sales" role (see below) so the sales manager needn't be an admin; show a demo count on advertiser cards in the Sales list. (Turning the demo ad into the real ad is done: proposals.)
- [ ] **Proposals, ideas:** a reminder email after a few days without a view; live chip updates without a refresh. (The 2026-11-01 test leftovers are done.)
- [ ] **Leftover from the 2026-11-09 Pay test:** the unpaid "$4,990 2014 Jeep Cherokee sport" ad under lao tech (a proposal copy). It's hidden from the Admin Panel now, but still in lao tech's My Ads; delete it there if it isn't needed.
- [ ] **First real pay link:** send Rosalba a pay link for "Free Pepsi Cemitas" (Admin → All Ads → Pay link) and check that it lands in Review Ads after she pays.
- [ ] **Pay links / proposals, ideas:** a "Pay right here" button on the lead page (opens checkout on the rep's device, without making the link first); show a Pay link on the Sales lead page when the lead is linked to an account; sending texts from CommunityBulletin.com (Twilio) instead of the rep's phone. Proposals and pay links offer Stripe only (no PayPal).
- [ ] **Store map on `/stores`** (agreed 2026-11-09, idea #2 from the home page brainstorm): "Find screens near your business", a map with a pin per store beside the list. Needs latitude/longitude per store (a small migration the user runs) and a free map library with no API key.
- [ ] **Multi-store bundle** (idea #3, later): one ad on several stores at a discount. Needs partner decisions on pricing.
- [ ] **Ad swap:** test **Deny** once (on the first real swap, or a test ad made "paid" by an Admin Panel edit, then deleted). Ideas: show the swap history on the ad's details page; let admins see swaps in the Admin Panel.
- [ ] **Ad form checkboxes:** (still open) on Post a New Ad's Review step, unticked checkboxes ("Post as a test ad", "My business is within…") look filled dark grey in dark mode. Give them a light background or explicit colours.
- [ ] **Store partner agreement:** update it for the new shares (50% with the store's own equipment, 25% when we supply and install) before signing new stores. Decide whether any existing store where we supplied equipment should move to 25% (Manage → Edit; affects new payments only).
- [ ] **Multi-store ads, step 2:** grouped order views in My Ads and Review Ads, one review notice per order, optional discount (see "Multi-store orders").
- [ ] **Store-owner neighbor invites (later):** a "My neighbors" page where store owners invite nearby businesses with a text from their own phone, reusing the nearby finder's leads and the proposal flow.
- [ ] **10 more mini computers:** buy one (≤$120, 8 GB RAM, SSD, Windows Pro), run a 40-ad loop on it for a day, then buy the rest.
- [ ] **Store setup (moved to 2026-11-09):** set up the 10 stores using Admin → Equipment: add each store's mini computer (with its remote access and Windows login) / TV / cables, tick the checklist, save WiFi details, and on the Screens page assign each new screen to its store (then link the mini computer to it in the Equipment list). Remove test entries made on 2026-11-07 if any are left.
- [ ] **New logo, remaining:** the link preview image (`src/app/opengraph-image.tsx`, shown when the site is shared) still writes "CommunityBulletin" in text; switch it to the new logo. The old `src/components/layout/Logo.tsx` is unused and can go. Optional: a light outline around the logo icon on navy backgrounds (dashboard sidebar, sign-in left panel), where the navy box blends in.
- [ ] **Store screens:** after the next deploy that touches the display, reload each store TV once so it runs the new code (since 2026-11-03 its views count only when it sends its device id).
- [ ] **This computer:** `.env.local` still lacks the Google sign-in variables (`NEXT_PUBLIC_GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`), so Google sign-in fails locally.

- [ ] **About 1 week after 2026-10-23:** if Neon is stable, delete the old Postgres resource in Coolify (`postgresql-database-gt2gswqg8jmybj5l2ydntnfg`). Until then, don't reuse its password; it's in git history.
- [ ] If a separate Socket.io service still exists in the Coolify project, stop and remove it.
- [ ] Optional: turn on **Auto Deploy** in Coolify (needs the GitHub App source or a webhook).
- [ ] Put the Coolify dashboard behind a domain with HTTPS. It's currently plain HTTP on `:8000`.
- [ ] `npm audit` reports 39 vulnerabilities (3 critical). Review with `npm audit` before running `npm audit fix`.
- [ ] Local `git stash@{0}` holds only lockfile `"peer": true` noise and can be dropped (`git stash drop`).
- [ ] **Test data from 2026-10-27:** **Thai Grocery Tacoma #TGT-101** is an active location owned by `demonterock@gmail.com` (a User again as of 2026-11-01; also the proposal test account), with a Won store lead in Sales. If it was only a test: deactivate or delete the location (Danger zone), set the account back to User, and delete the lead.
- [ ] Delete the leftover remote branch `feat/google-signin-and-proxy` (an early, broken version of PR #68).
- [ ] **Sales team role, later:** the Sales page is admin-only today (the co-founder doing sales is an admin). When a sales team joins: add `sales` to the `user_role` enum (migration), allow it on `/dashboard/sales` and `/api/admin/leads` (`requireRole("sales", "admin")`), add it to `ROLE_OPTIONS` in `UserCredentials.tsx` and the role menus, and decide whether sales staff see all leads or only their own. Store setup stays admin-only.
- [ ] **Sales, optional ideas:** create a store lead automatically when someone applies on the website (source "Website"); a clearer Delete lead button or bulk delete; a per-store goal instead of the fixed 40.
- [ ] **Partner decisions (from 2026-11-02):** a founding-advertiser offer (locked price, free second run, or other); free screen spots for local nonprofits and schools; a free AdsAndClassifieds.com listing bundled with each screen ad. Each can become another house slide or home page slide.
- [ ] **Fast Eddies screen photo:** retake with the new design showing (ideally "This could be YOUR ad" or "Your ad could be here"), 1× lens and closer rather than zoom, tap to focus and lower brightness, steady, landscape with store context, no faces. Then shrink it, add a "Live at Fast Eddies, Everett" slide to `HeroSlides`, and delete `public/Fast Eddies Photos/` (don't commit the old photos).
- [ ] **Sister-site links:** confirm `https://adsandclassifieds.com` and `https://blog-directory.org` (in `src/lib/house-content.ts`) are the right addresses.
- [ ] **Home page stats, later:** the bar under the hero shows launch highlights (`HIGHLIGHTS` in `LandingPage.tsx`) instead of the old made-up figures. When the numbers are worth showing, add live stats (stores, cities, ads run) that switch on automatically above a chosen threshold, for example 25+ stores.
