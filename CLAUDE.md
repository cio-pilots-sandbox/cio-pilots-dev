# Working in this repo

PWA for United pilots. Read README.md for the layout.

- This repo is private (cio-pilots org, GitHub Team), but the app it publishes on GitHub Pages is open to anyone.
  Never commit anyone's real financial data, names, sheet IDs, Apps Script URLs or tokens.
  The sample pilot in `shared/engine/sample.js` is fictional; keep it that way.
- Tax, pay, projection and Monte Carlo logic goes in `shared/engine/`; every page includes it via `/*@@include@@*/`.
- Run `npm test` before every commit. Any change to tax or projection logic gets a test in `tests/engine.test.mjs`
  checked against an independent hand calculation, not the engine's own output. Confirm a new test can fail.
- Keep `apps-script/Code.gs` and the JSON contract in `shared/engine/plan.js` (buildHousehold/buildBook) in step:
  the script reads tabs by header name and the Profile tab by its key column (E).
- Bump `VER` in `sites/app/sw.js` when a change must reach installed phones right away.
- When `apps-script/Code.gs` changes, also update the read-only copy on the CIO Sheet's Instructions tab.
- Work on a branch and open a pull request; `main` publishes to GitHub Pages (https://cio-pilots.github.io/cio-public/).
