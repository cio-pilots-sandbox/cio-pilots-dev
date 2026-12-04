# CIO for United pilots

A phone app (PWA) for portfolio, tax and retirement planning, built by a United pilot for United pilots.
Each pilot keeps their own numbers in their own copy of the **CIO Sheet** (Google Sheets). The app has no
server and no account: it reads the pilot's sheet through the pilot's own Apps Script and keeps the copy on
the phone.

**Open it:** https://cio-pilots.github.io/cio-public/app/ (shows a sample pilot until you link a sheet)

For a short time the app was also at `cio-pilots.netlify.app`. The phone keeps the sheet link per address, so
anyone who set it up there links the sheet again at the address above and replaces the Home Screen icon.

| Page | What it does |
|---|---|
| `app/` | Home (with net worth: holdings, 529s and real estate less mortgages), Book, Mix (allocation, optimal policy, asset location), Tax (federal + state, every state compared), Plan (levers and year-by-year projection), Goals (can I afford it, each child's 529), Dividends, sheet link |
| `montecarlo/` | Correlated Monte Carlo through the whole plan; safe spending at 90% / 95% |
| `stay-or-go/` | Last year at United × days away a month: chance the money lasts, median wealth, safe spending, days away while the kids are home |
| `tax/` | The tax rules the engine uses: federal 2027 (and 2026 as published), all 50 states and DC, military retired pay, Social Security, 529, child credits, with sources |

## Setting up as a pilot

1. Open the CIO Sheet template and choose **File → Make a copy**.
2. Fill in the **Profile** tab (dropdowns), then Accounts, Portfolio, Income, Dependents, Goals, Real Estate and Div Rates.
3. **Extensions → Apps Script**: if the editor is empty, paste in [`apps-script/Code.gs`](apps-script/Code.gs) and save.
   The sheet's **Instructions** tab carries a read-only copy of the same file.
4. **Deploy → New deployment → Web app**, Execute as **Me**, Who has access **Anyone** → Deploy.
5. Reload the sheet, choose **CIO → Set up phone link**, and paste the URL and token into the app (More → Link my sheet).
6. Add the app to your home screen.

The web app answers only requests carrying your token. **CIO → New token** cuts off every phone that has the old one.

## Layout

```
shared/engine/   rules-federal.js   2027 federal law (Rev. Proc. 2026-35, OBBBA), plan limits, RMD table; FED_PRIOR keeps 2026
                 rules-states.js    all 50 states + DC: brackets, deductions, exemptions, military pay, SS, 529, credits
                 united-pay.js      United-ALPA hourly rates (CA/FO, four pay categories, 12 longevity years) and pay by year
                 tax.js             federal and state returns for one year
                 plan.js            sheet JSON → household, book, real estate and net worth, allocation, year-by-year projection, Monte Carlo inputs
                 monte-carlo.js     seeded correlated paths (pure; runs in a Web Worker), safe-spending solver
                 divcal.js          Dividends tab
                 sample.js          the fictional sample pilot
shared/ui/       base.css, common.js (storage, sheet pull, charts, levers), divcal.*
sites/           app/ montecarlo/ stay-or-go/ tax/   — each index.html has /*@@include …@@*/ markers
apps-script/     Code.gs — the sheet's web app (replaces the original Report.json script)
scripts/         build.mjs (→ dist/), check-secrets.mjs
tests/           engine tests, each checked against a hand calculation
```

`npm test` runs the secrets check and the engine tests; `npm run build` writes `dist/`. Node 20+, no dependencies.
GitHub Pages publishes `dist/` on every push to `main` (`.github/workflows/pages.yml`).

## Rules

- **No personal data in this repo, ever.** No balances, holdings, names, account numbers, sheet links,
  Apps Script URLs or tokens. `npm test` refuses them. Put your own private words (your name, your kids'
  names) one per line in `.private-terms` (git-ignored) and the check refuses those too.
- Tax rules carry their source and a `v` (verify) list. Update `FED` and `STATES` each January (the IRS publishes the next year's figures in October-November): move the old `FED` year into `FED_PRIOR`, and put enacted state changes for later years in a state's `sched`.
- Any change to tax or projection logic needs a test whose expected value is worked out by hand.

## Not advice

A planning model. Not tax, legal or investment advice. Pay rates, state rules and contract terms change;
check anything you'll act on.
