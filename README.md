# DeepKamal — full working app

SQLite-backed operations + customer/partner marketplace for DeepKamal Electrical & Fire Safety.

## The server issue (and fix)

If you see **`EADDRINUSE: address already in use :::3000`**, an old Node process is still holding port 3000.

**Fixed:** `npm start` and `npm run dev` now **free port 3000 automatically**, then start the app.

## How to run (do this)

In the project folder:

```powershell
npm start
```

Or double-click **`START.bat`**.

Then open **only**:

**http://localhost:3000**

Do **not** use VS Code Live Server or open `index.html` as a file — that has no database/API.

For a new local SQLite database, set a private `LOCAL_SEED_PASSWORD` in `.env` before the first start. If `DATABASE_URL` points to PostgreSQL/Supabase, automatic seeding is skipped unless you explicitly opt in with `ALLOW_REMOTE_SEED=1`.

### Dev mode (auto-reload)

```powershell
npm run dev
```

## Logins

There are no shared demo credentials. Set `LOCAL_SEED_PASSWORD` before first-time local SQLite bootstrap, then sign in with the owner email and password you configured. Managers, partners, and customers should use their individually provisioned credentials. Do not run a seed against a remote Postgres database unless you intentionally set `ALLOW_REMOTE_SEED=1`.

## What works

- SQLite database (`data/deepkamal.db`) — **not Supabase** (run `npm run supabase:check` or see `.env.example`)
- Colour-coded cables + Code128 barcodes
- **Dispatch / tickets** with partner GPS + photo evidence
- **Detailed GST quotations** → approve → auto ticket + material issue
- **Inventory** receive / issue to site
- **Payroll**: attendance accrues wages → claim → approve → pay
- **Payments** on quotations (advance / balance)
- **AMC due** alerts, site works, banks, feedback
- Customer: services, **quotes**, bookings
- PWA shell cache (API/HTML never cached)

### Clean dummy / test data

```powershell
npm run purge-dummy
```

## Check database

```powershell
npm run db:check
```

Or Owner → **Database** in the sidebar → **Test write**.
