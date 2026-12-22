# Running MoneyMap

The technical side: what the pieces are and how to start them. For what the app
is and does, see the [README](../README.md).

## Stack

- **Frontend**: Next.js, React, Tailwind, Recharts
- **Backend**: Node.js, Express, Zod
- **Database**: PostgreSQL, via Prisma
- **Containers**: Docker Compose, for the database and the API

The frontend deliberately runs **outside** Docker: it is the only piece that
writes to the `.xlsx`, and the budget folder is a path on your machine that a
Linux container cannot reach.

## How the spreadsheet is read and written

A budget folder holds one `.xlsx` per year, with the year in the filename
(`2026.xlsx`). On startup, everything in that folder is imported and verified to
the cent against the sheet — if a single monthly total disagrees, the import is
refused rather than half-applied.

Writing back is surgical. The sheet's XML is patched in place, so a cell that
reads `=42.88+11.39` becomes `=42.88+11.39+12.50` and the charts in the workbook
are left exactly as they were. Each amount can carry a label, stored as
`N("Groceries")` inside the formula — `N()` of text is worth zero in both Excel
and LibreOffice, so the cell's total never changes, and the app can show you
what each parcel was.

If Excel has the file locked, the entry is queued instead of lost, and applied
the next time the file is free.

## Setup

**1. Environment files.** Three of them, none committed:

`db.env` — the Postgres container:

```env
POSTGRES_USER=moneymap_user
POSTGRES_PASSWORD=...
POSTGRES_DB=moneymap
```

`backend/.env` — the API:

```env
DATABASE_URL="postgresql://moneymap_user:...@db:5432/moneymap"
ACCESS_SECRET=...
REFRESH_SECRET=...
FRONTEND_ORIGIN=http://localhost:3000
```

`frontend/.env.local` — the budget folder, kept server-side so the path never
reaches the browser:

```env
BUDGET_FOLDER=D:\budget
NEXT_PUBLIC_API_BASE=http://localhost:5000
```

**2. Database and API:**

```bash
docker compose up -d
```

The API container generates the Prisma client, pushes the schema and seeds on
start — no separate migration step.

**3. Frontend**, in its own terminal:

```bash
cd frontend
npm install
npm run dev
```

Then open <http://localhost:3000>.

## Trading 212 (optional)

Leave `T212_API_KEY` unset and the investments page simply says it is not
configured; everything else works.

```env
T212_API_KEY=...
T212_ENV=live            # or demo
T212_USER_EMAIL=you@example.com
T212_SYNC_INTERVAL_MINUTES=360   # or T212_SYNC_INTERVAL_HOURS; minutes win
T212_BRIDGE_FROM=2026-09-01
```

`T212_BRIDGE_FROM` is a floor, not an override: nothing before that date is
written into the budget. The effective cutoff is the later of it and the last
month the spreadsheet already accounts for, so a month is never counted twice.

## Ideas (optional)

Generating ideas needs [Claude Code](https://code.claude.com/docs) installed and
signed in on the same computer, with `claude` on the `PATH`. The frontend runs it
non-interactively, with web search and page fetching as its only tools, on the
account already signed in — no API key. Without it, only generating is
unavailable.

What is sent: each position's name, ticker, ISIN, currency, sector, weight in
percent and whether you marked it as leaving, the diagnosis computed from those,
and the amount to invest. Never quantities, values or the account total.

A run usually takes one to two minutes, is stopped after ten, and only one runs
at a time. Open the app at <http://localhost:3000>, or the request is refused.

## Phone inbox (optional)

Entries recorded away from the computer wait, encrypted, in a small Cloudflare
Worker that cannot read them: the key lives only in `backend/.env` and on the
paired device.

**1. Deploy the inbox** (once, from `mobile/worker`):

```bash
npm install
npx wrangler d1 create money-map-inbox      # put the id it prints in wrangler.toml
npx wrangler d1 execute money-map-inbox --remote --file=schema.sql
npx wrangler secret put DESKTOP_TOKEN       # any long random string
npx wrangler deploy
```

**2. Point the backend at it**, in `backend/.env`:

```env
INBOX_URL=https://money-map-inbox.<your-subdomain>.workers.dev
INBOX_DESKTOP_TOKEN=...   # the same string as DESKTOP_TOKEN
INBOX_KEY=...             # node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Leave any of them unset and the app works exactly as before. Changing `INBOX_KEY`
means pairing the device again; entries made with the old key stay in the inbox
and are reported on the dashboard, never silently dropped.

The backend checks the inbox on startup and every five minutes while it runs,
and the dashboard checks it again every time it opens.

## Tests

```bash
cd backend       && npm test
cd frontend      && npm test
cd mobile/worker && npm test
```

Type checking is the other gate — `npx tsc --noEmit` in any of the three. There is
no linter, on purpose.
