# Personal Tracker (Google Sheets backend)

A React + Vite + TypeScript app that uses a Google Sheet as its database. Each tab is a table. Users sign in with Google, so each person's data lives in their own spreadsheet.

## 1. Google Cloud setup

1. Create a project at <https://console.cloud.google.com>.
2. Enable the **Google Sheets API** (APIs & Services → Library).
3. Configure the OAuth consent screen (External, and add yourself as a test user).
4. Create credentials → **OAuth client ID** → type **Web application**.
5. Add authorized JavaScript origins:
   - `http://localhost:5173` (development)
   - your deployed origin, for example `https://your-app.vercel.app`
6. Copy the client ID.

## 2. Spreadsheet setup

Create a Google Sheet with six tabs. Use the `finance-tracker-template.xlsx` template as a starting point (upload it to Google Drive and open it with Google Sheets). The header row (row 1) of each tab must match these column names exactly, in this order:

| Tab          | Columns (in order)                                                                                  |
| ------------ | --------------------------------------------------------------------------------------------------- |
| Accounts     | `id, name, type, openingBalance, goal, currency`                                                    |
| Categories   | `id, name, type, monthlyBudget`                                                                     |
| Transactions | `id, date, type, amount, accountId, categoryId, note, month, toAccountId, recurringId, currency, rate, toAmount` |
| Recurring    | `id, name, type, amount, accountId, categoryId, note, dayOfMonth`                                   |
| Todos        | `id, title, dueDate, done, note`                                                                    |
| GoldPrices   | `karat, pricePerGram`                                                                               |
| FamilyMembers | `id, name, note`                                                                                   |
| GoldHoldings | `id, karat, weightGrams, purchasePricePerGram, ownerId, note`                                       |
| Rates        | `currency, rateToEGP`                                                                               |
| Settings     | `key, value`                                                                                        |

Notes:
- `type` values: Accounts use `cash`, `bank`, `savings`, or `credit`. Categories and Recurring use `income` or `expense`. Transactions use `income`, `expense`, or `transfer`.
- `currency` (Accounts) is the account's currency code: `EGP`, `USD`, `SAR`, or any code in `Rates`. Blank means `EGP`.
- `Rates` holds the value of one unit of each currency in EGP (`rateToEGP`). `EGP` is always 1, so you do not need to list it (the app ignores an EGP row). Edit rates on the Rates page of the app or in the sheet.
- Each transaction takes its account's currency and stores the `rate` in effect when it was logged, so past totals do not change when rates change. `toAmount` is only used by cross-currency transfers: the amount received in the destination account's currency. Blank `rate` means 1.
- Budgets, category totals, and dashboard charts are in EGP. Account balances are in their own currency. Net worth converts each account at the current rate in `Rates`.
- A `transfer` moves money from `accountId` to `toAccountId`. It has no category and is excluded from income and expense totals.
- `month` is the `YYYY-MM` month a transaction is logged under. It can differ from the date's month.
- A `transfer` moves money from `accountId` to `toAccountId`. It has no category and is excluded from income and expense totals.
- Format the `date` column as **Plain text** so Sheets does not reformat `YYYY-MM-DD`.
- `id` can be any unique string. The app generates IDs for rows it creates.
- Copy the spreadsheet ID from its URL: `https://docs.google.com/spreadsheets/d/<SPREADSHEET_ID>/edit`.
- `Settings` stores app preferences. The app keeps the active month there as an `activeMonth` row (`YYYY-MM`), so it is the same on every device you sign in on. The row is created when you first change the month.
- If you already have a sheet from an earlier version, add the new Transactions headers in columns H–J, create the `Recurring` tab, and create the `Settings` tab with headers `key, value`. Existing rows still work: their `month` is taken from their date. The app does not create tabs, so a missing `Settings` tab shows an error next to the month picker.
- Multi-currency upgrade: add `currency` as column F in `Accounts` (set existing rows to `EGP`). Add `currency, rate, toAmount` as columns K–M in `Transactions` (set existing rows to `EGP` and `1`). Create a `Rates` tab with headers `currency, rateToEGP`. Existing rows without these values are treated as EGP at rate 1, but the headers must exist and match, or the app will show an error. The template already includes these changes.


## 3. Local configuration

Copy `.env.example` to `.env.local` and fill in:

```
VITE_GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
VITE_SPREADSHEET_ID=your-spreadsheet-id
```

## 4. Run

```bash
npm install
npm run dev
```

Open <http://localhost:5173> and sign in with the Google account that owns the spreadsheet.

## Features

- Active month: the month picker in the top bar sets the month you are working in. New transactions are logged under it (even if their date is in another month), and the dashboard and Transactions list show it. The choice is saved in the `Settings` tab, so every device that signs in to the same sheet shows the same month.
- Dashboard: net worth, monthly income and expenses, account balances, savings-goal progress, budget progress, and charts.
- Multi-currency: EGP, USD, and SAR (or any code you add to `Rates`). Each account has a currency. A transaction is logged in its account's currency with the current rate saved on it. Cross-currency transfers record the amount received in the destination currency (leave it blank to use the converted amount).
- Rates: the Rates page edits the `Rates` tab. Deleting a rate makes that currency count as 1 EGP in totals.
- Gold: `GoldPrices` holds the current EGP price per gram for each karat (rows `24`, `21`, `22`, `18`, set on the Gold prices page). `FamilyMembers` lists owners. `GoldHoldings` lists each piece by karat, weight in grams, optional paid price per gram, and owner (`ownerId` is a `FamilyMembers` id). The current value is calculated in the app as `weightGrams × pricePerGram` for its karat, and it is not stored in the sheet.
- Transactions: add, edit, delete, income/expense/transfer types, a month filter with "Show all months", CSV import and export (CSV includes `currency, rate, toAmount`).
- Recurring: templates for monthly income or expenses (name, type, amount, account, category, day of month). Templates are managed here. The "Pending payments" tab lists every template for the active month. For each one you choose the account and date, then mark it paid, which logs a transaction for that month. A template counts as paid once a transaction with its `recurringId` exists for that month. Days past the end of a short month use its last day. Templates have no pause flag, so every template appears each month.
- Accounts: cash, bank, savings, and credit accounts with live balances (transfers included) and optional savings goals.
- Categories: income and expense categories with monthly budgets.
- Light and dark themes, following the system setting by default.
- Import / Export: export all data to one `.xlsx` file (a tab per table), download a blank template with the same tabs and headers, or import a filled-in `.xlsx`. Import replaces the data of each tab present in the file, and tabs missing from the file are left unchanged. Any invalid row blocks the import. Reset deletes every row in every tab, including settings, and requires typing `RESET`.

### CSV import

Required columns: `date, type, amount, account`. Optional: `category, note, month, toAccount`.
- `type` is `income`, `expense`, or `transfer`. Transfers need `toAccount`.
- `month` defaults to the active month when it is empty.
- Accounts and categories are matched by **name** (case-insensitive). Unknown accounts and categories are created automatically (accounts as `bank` with a 0 opening balance, categories with a 0 budget).
- The file is validated before anything is written. Any invalid row stops the whole import.

Export writes the same columns, so an export can be re-imported.


## Deployment

Build with `npm run build`. The output in `dist/` is static, so it can be hosted on Vercel, Netlify, or GitHub Pages. Set `VITE_GOOGLE_CLIENT_ID` and `VITE_SPREADSHEET_ID` as build-time environment variables, and add the hosted origin to the OAuth client's authorized JavaScript origins.

## Limitations

- Google Sheets has no transactions, so a failed multi-row import can leave partial data.
- Sheets API quotas apply. The app retries on rate-limit errors, but heavy use can still hit them.
- Access tokens last about one hour. Sign in again when the session expires.
