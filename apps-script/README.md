# CIO Sheet Apps Script

`Code.gs` turns a CIO Sheet into a private JSON feed for the app.

1. In the sheet: **Extensions → Apps Script**, replace everything with `Code.gs`, save.
2. **Deploy → New deployment → Web app**: Execute as **Me**, Who has access **Anyone**. Authorize.
3. Back in the sheet: **CIO → Set up phone link** shows the URL and token. The first time, it asks for the Web app URL
   from **Deploy → Manage deployments** (it ends in `/exec`; the editor's `/dev` test URL only works signed in).
   After a new deployment, **CIO → Change web app URL**.
4. After pasting a newer `Code.gs`: **Deploy → Manage deployments → Edit → Version: New version**, so the URL stays the same.

What it sends: `profile` (Profile tab, column E keys), `accounts`, `portfolio`, `income`, `dependents`, `goals`
(read by header name, from row 3), `unitedPay` (United Pay tab B4:K17), and `divCalendar` (Div Rates + Portfolio,
receipts from Div Received). **CIO → Preview what the app receives** shows the exact JSON.
