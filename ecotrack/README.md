# EcoTrack — front-end + Laravel API

NOT RUN OR LINTED: the build environment had no PHP. Expect small typos on first run.

## Install (Laravel 11+, PHP 8.2+)
1. `composer create-project laravel/laravel ecotrack-app && cd ecotrack-app`
2. `php artisan install:api` (Sanctum)
3. Copy the contents of this zip over the project (merge). It REPLACES `routes/api.php`, `routes/channels.php`, `app/Models/User.php`.
4. In `.env` set: DB_*, `QUEUE_CONNECTION=database`, `APP_URL` (your real https domain; it goes inside every QR), `APP_TIMEZONE=Africa/Nairobi`, `MAIL_MAILER/HOST/PORT/USERNAME/PASSWORD/FROM_ADDRESS` (Brevo, Postmark, Mailgun or SES), `ADMIN_EMAIL`, `ADMIN_PASSWORD`.
5. `php artisan migrate`, then create your administrator: `php artisan ecotrack:admin you@example.com 'YourStrongPassw0rd'` (run it again any time to reset that password)
6. Run: `php artisan serve` and `php artisan queue:work`
7. Open `http://localhost:8000/index.html` (static front-end lives in `public/`).
8. Live tracking: the collector's phone posts its position every 10 s (kept 2 minutes, then dropped); households poll it every 10 s. Camera and GPS need https (or localhost).

## Endpoints (all under /api, Bearer token)
| Action | Endpoint | Role |
|---|---|---|
| Register / log in | POST register, login | public |
| Book pickup (+bags, QR links) | POST bookings; GET bookings | household |
| Points / redeem | GET points; POST points/redeem | household |
| Scan a bag | POST scan/{token} (`contaminated` optional) | collector |
| Send live GPS (every 10 s) | POST location | collector |
| Recyclers' wanted list, nearest first | GET wants?lat=&lng= | collector, recycler |
| Post wanted item | POST wants | recycler |
| List / reserve / deliver lot | POST lots; POST lots/{id}/reserve; POST lots/{id}/deliver | collector / recycler |
| Approvals, revenue | GET admin/pending; POST admin/approve/{id}; GET admin/revenue | admin |

Admin passes every role check. The QR holds only `https://yourdomain/b/<32-char token>`; the scanner sends the token part to `POST scan/{token}`.

## Not done yet
- The front-end pages still use the localStorage demo. `public/js/api.js` is the helper to swap in; wire each action to the table above.
- M-Pesa/airtime payouts (redemptions are logged; payout is manual), Daraja credentials needed.
- Admin 2FA, audit log, ODPC registration, privacy policy, backups. Not legal advice; confirm Kenyan requirements with a lawyer.
- Remove the demo admin password from `public/js/auth.js` before launch.

## Payments, alerts, disputes (added)
- `.env`: `MPESA_ENV` (sandbox|live), `MPESA_KEY`, `MPESA_SECRET`, `MPESA_SHORTCODE`, `MPESA_PASSKEY`, `MPESA_CALLBACK_KEY` (any long random string). The callback URL (`/api/mpesa/callback`) must be public HTTPS.
- Money flow: recycler weighs lot -> pays YOU by STK push -> callback marks lot paid and queues a payout (lot total minus your commission) -> you send the collector's money, then press "Mark paid". M-Pesa B2C auto-payout needs Safaricom approval, so that step is manual for now.
- Alerts: new wanted item emails all active collectors; new lot emails recyclers whose wanted list mentions that material; reservation emails the collector with the recycler's phone. Phone numbers appear only to the two parties.
- Disputes: collector has 48 h after delivery; admin resolves with corrected kg/price; payouts are blocked while a dispute is open.
- Run `php artisan migrate` again for the new tables. The hardcoded demo admin was removed from `public/js/auth.js`; use the seeder admin.
- SMS alerts are not included (needs a provider such as Africa's Talking).

## Admin view
Log in with the Admin button (the admin account passes every role check). The dashboard opens with totals plus tables of all users (with Suspend/Activate), pickups, lots and M-Pesa payments, then disputes, payouts and approvals. The "view as" buttons show each role's own portal, and `book.html` / `scan.html` also open for admin.

## Can't log in? Check in this order
1. Open `/api/health` in the browser. You should see `{"ok":true,"admin_exists":true}`. A 404 means the site is not being served by Laravel; `admin_exists:false` means run the `ecotrack:admin` command.
2. Use the Admin button (or any button; admin is accepted on all) with the email and password from that command. Password must be 8+ characters.
3. `js/config.js` must say `ECO_PREVIEW = false` and `ECO_API` must point to your API (`/api/` when served from Laravel's `public/`).
4. Login is limited to 6 attempts a minute; wait a minute after repeated failures.
5. If you serve the front-end from a different domain, set `ECO_API` to the full API address (for example `https://api.yourdomain.com/api/`).

## Admin permissions
Admin passes every role check, sees every user, pickup, lot, payment, dispute and payout, can approve, suspend, activate and reset passwords, and can act on any lot (weigh, pay, dispute) on behalf of a collector or recycler. Admin passwords change only through the artisan command, so a bug or a stolen admin session cannot lock you out.
