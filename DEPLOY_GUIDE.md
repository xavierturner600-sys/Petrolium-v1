# Mustafa Petroleum Service — Cloudflare deployment (free plan)

One Cloudflare **Worker** + one **D1** database. It contains your dashboard (side-panel UI), the credit-client billing system, D1-based login, and two separate Excel systems.

## Deploy (about 15 minutes)
You need a free Cloudflare account and Node.js 20+. In this folder:

1. `npm install`
2. `npx wrangler login`
3. `npx wrangler d1 create mustafa-petroleum` — copy the printed `database_id` into **wrangler.toml**.
4. `npm run db:remote` (answer `y`) — creates all tables.
5. `npx wrangler deploy` — prints your address (https://mustafa-petroleum.YOURNAME.workers.dev).
6. Set two secrets (long random values):
   - `npx wrangler secret put SETUP_KEY` — used once to create the first admin.
   - `npx wrangler secret put PEPPER` — mixed into every password hash. **Never change it later** and keep a copy.
7. Open the address → "Create your admin login" (setup key, username, name, password 10+ chars with letters and numbers).
8. First data load:
   - **Daily sale register** page → upload `Daily_Sale_Register.xlsx` → review comparison → tick → Apply.
   - same page, "Renovation cost file" → upload `Mustafa_Petroleum.xlsx`.
   - **Credit clients** page → upload `Credit_Clients.xlsx` → review → tick → Apply.

Local test: copy `.dev.vars.example` to `.dev.vars`, run `npm run db:local`, then `npm run dev`.

## The two separate Excel systems
| Page (Excel files group) | File | Feeds | 
|---|---|---|
| Daily sale register | Daily_Sale_Register.xlsx (+ Mustafa_Petroleum.xlsx for Renovation) | Overview, Sales, Purchases, Profit, Dip stock, Renovation |
| Credit clients | Credit_Clients.xlsx | Credit overview, Clients, Bills |

Each page: upload → comparison with the cloud (nothing changes yet) → confirm → apply, an upload log, and a download that re-creates the Excel in the same layout (plus JSON backup). Re-uploading replaces the previous *Excel* rows; entries typed in the app are kept, and typed entries that the new file now contains can be removed automatically so nothing is counted twice. Each apply is all-or-nothing.

## Roles
- **Admin** – everything, including Excel uploads, users, activity log.
- **Viewer** – sees all dashboard and billing pages, downloads old bills; cannot change anything.
- **Dip entry** – only Dip stock + adding dip readings.
New users get a temporary password and must change it at first sign-in. Enforced on the server.

## Security
PBKDF2-SHA256 (100,000 rounds) + secret pepper; sessions in D1 (random token, stored hashed, HttpOnly/Secure/SameSite=Strict, 12 h idle, 7 days max); lock after 5 wrong passwords (20 per IP) for 15 min; everything except the login page requires a session (including app code, stamp, signature); CSRF header + origin check; strict CSP/HSTS; activity log of logins, edits, bills and uploads. Optional extra: Cloudflare Zero Trust Access in front of the site.

## Backups
D1 Time Travel keeps 30 days: `npx wrangler d1 time-travel info mustafa-petroleum`. Also download the Excel/JSON exports weekly.

## Notes
- Profit (FIFO) is calculated in the browser from the cloud data — same results as your old local version (verified on your workbook: identical totals), and it keeps the free-plan Worker CPU low.
- If login ever shows "Error 1102", lower `PBKDF2_ITER` in wrangler.toml to 30000 **before** creating the admin, then redeploy.
- Bill PDFs use the standard PDF font, so client names should be in English letters.
- Update later: change files, run `npx wrangler deploy`. Database changes go in new files in `migrations/`.
