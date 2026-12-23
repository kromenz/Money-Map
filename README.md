# MoneyMap

My personal finance app. It sits on top of the budget spreadsheet I already
keep, shows me where the money goes, and follows my Trading 212 account
alongside it.

I built it because I wanted the answers a finance app gives — how is this month
going, how much is left to spend, is the portfolio growing — without giving up
the spreadsheet or handing my numbers to someone else's service. Everything runs
on my own computer. The one exception is the Ideas page, which, only when I ask,
sends what I hold, its weights in percent and the amount to invest to Claude
(Anthropic) through Claude Code, never quantities, values or the account total.

![The month at a glance: what is left to spend, where it went, and the portfolio](docs/screenshots/this-month.jpg)

Every screenshot here was taken in demo mode. The numbers are made up.

## The idea

**The spreadsheet stays the source of truth.** MoneyMap is a front end for it,
not a replacement. It reads the yearly workbook, draws it, and writes new
entries back into the right cell. The formulas and charts in the file survive
untouched, and if the app disappeared tomorrow the spreadsheet would still be a
complete, working budget.

**Investments live next to the budget.** With a Trading 212 API key, the app
keeps a copy of the account — positions, orders, dividends, deposits — and the
dividends and interest it finds flow into the budget as income, so they are
never typed in by hand.

## What you can do with it

### Budget

**See the month at a glance.** What is left to spend, what came in, what was
spent and saved, and how that compares with a normal month. It is the first
screenshot on this page.

**Record an entry without opening Excel.** Income, savings or an expense, with
a date and an optional note saying what it was. It is written into the right
cell of the spreadsheet.

![The entry form: amount, category, a note and the date](docs/screenshots/add-entry.jpg)

**Look inside any number.** Each category opens into the individual purchases
that add up to it, grouped by their note.

![What was bought this month, by category, with the purchases inside one of them](docs/screenshots/purchases.jpg)

**Read the whole year.** Cashflow month by month, how much was saved, and where
the money went by group.

![The year: saved so far, month by month, and where the money went](docs/screenshots/year.jpg)

**See every cell, as in the spreadsheet.** The full table has the same rows and
months as the workbook, with the totals.

![The full table: every category by month, with section totals](docs/screenshots/full-table.jpg)

**Compare years** side by side, and start the workbook for a new year from the
previous one.

### Investments

**Portfolio over time.** Account value against what was deposited, so growth
and new money are never confused. Dividends sit next to it, month by month.

![Investments: the account total, the portfolio over time and the dividends](docs/screenshots/investments.jpg)

**Holdings, orders, dividends and cash movements**, each in its own view.

![Holdings with price, value, gain and weight, next to the cash movements](docs/screenshots/holdings.jpg)

**Projection and risk checks.** Three scenarios for where the account could be
in 5 to 30 years, at rates you choose and with what you put in every month: a
scenario, not a forecast. The risk checks flag when one position, the three
largest, or a single foreign currency take up too much of the portfolio, and
show how much of the account is sitting in cash.

![The projection with its three scenarios, and the risk checks](docs/screenshots/projection-risk.jpg)

**Ideas.** Shows how the portfolio leans by currency, sector and position, and
on request has Claude Code research a few long-term buys, with sources, for an
amount you type. That request sends what you hold and its weights, never
quantities or values. Ideas to study, not advice.

![Ideas: how the portfolio leans, the sector of each position, and a report with sources](docs/screenshots/ideas.jpg)

### Everywhere

**Hide the amounts** and leave only the percentages, for when someone is
looking over your shoulder.

![The month with the amounts hidden: only percentages are left](docs/screenshots/hidden-amounts.jpg)

**Demo mode.** One button swaps every page to a made-up budget and portfolio,
so you can show the app to someone without showing your money. While it is on,
no data request leaves the browser and nothing is written to the spreadsheet; a
banner says the numbers are not real.

**Nothing is lost if Excel has the file open.** The entry waits and is written
the next time the file is free.

## What it is not

- Not a bank connection. Nothing is pulled from bank accounts; the budget is
  what you record.
- Not investment advice. The projection uses your own assumptions, and the
  risk checks are fixed lines, not recommendations. The app never places
  orders.
- Not a hosted service. There is no MoneyMap server; it runs locally.

## Not there yet

- Editing or deleting an entry already written to the sheet — that is still a
  trip to Excel.
- Recording expenses from the phone. The encrypted inbox that will hold them
  already exists; the phone app does not.

## Running it

MoneyMap is three pieces: a web app, an API and a database. The last two start
with Docker; the web app runs directly on your machine so it can reach the
budget folder.

```bash
docker compose up -d
cd frontend && npm install && npm run dev
```

It needs a few environment files first. Those, the Trading 212 settings and the
phone inbox are all covered in [docs/setup.md](docs/setup.md), together with how
the spreadsheet is read and written.

## Contributing

This is a personal project, built around my own spreadsheet layout, but issues
and pull requests are welcome.

## License

MIT.
