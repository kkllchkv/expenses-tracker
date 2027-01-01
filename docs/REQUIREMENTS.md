# Requirements of the expense tracker

The list to write automated tests from. It describes the application as of 2027-01-01, migration 0010.

- **Part 1, business requirements (`BR-...`)**: what a person can do and by which rules. No word about how it is built.
- **Part 2, technical requirements (`TR-...`)**: the API contract, limits of fields, security, storage, time, the test environment.
- **Part 3**: known mismatches between the requirements and the application, and what is out of scope.

One item is one thing to check. An id is never reused or renumbered: a removed requirement leaves a gap.
The `REQ-...` after a heading is the older document in `docs/requirements/` with the same subject, and the name used in the tests of this repository.

**Terms**

| Term | Meaning |
|---|---|
| Record | A saved expense |
| Scheduled payment | A payment known in advance, repeating or single |
| Planned payment | One day of a scheduled payment that is not paid yet |
| Own category | A category added by the person, not a built in one |
| Owner | The first account, the one everything belonged to before accounts |
| Limited account | Any account except the owner, until it uses an access token |
| Access token | A one-time code made by the owner that takes the limit off. Not the server token (`API_TOKEN`) |
| Today | The current day in Ho Chi Minh City (UTC+7), wherever the person is |

---

# Part 1. Business requirements

## 1.1 Accounts (REQ-ACCOUNT-001 to 004)

- **BR-ACC-01** A person signs up with an email and a password and is signed in at once.
- **BR-ACC-02** One email has one account. Letter case and spaces around the email do not matter.
- **BR-ACC-03** The password has 8 to 128 characters of any kind.
- **BR-ACC-04** A wrong password and an unknown email give the same message.
- **BR-ACC-05** After 5 failed sign-ins in a row the next one is refused for 15 minutes, even with the right password. A successful sign-in starts the count again.
- **BR-ACC-06** A person stays signed in for 30 days or until "Sign out". Signing out on one device does not sign out the others.
- **BR-ACC-07** A person sees and changes only their own records, categories, budgets, scheduled payments and reports.
- **BR-ACC-08** Two people may have own categories with the same name.
- **BR-ACC-09** The owner gets an email and a password once, by signing up with the server token. All old records are in that account.
- **BR-ACC-10** Signing up can be closed for everybody. People who have an account still sign in.

## 1.2 Limit and access tokens (REQ-ACCOUNT-006)

- **BR-LIM-01** A limited account has at most 10 records, 10 scheduled payments and 10 own categories at a time. Each kind is counted apart.
- **BR-LIM-02** All features work in a limited account.
- **BR-LIM-03** Deleting makes room again.
- **BR-LIM-04** What does not fit is refused as a whole: a list of expenses or a CSV file is never saved in part.
- **BR-LIM-05** Things an account already has over the limit stay, and can be changed and deleted.
- **BR-LIM-06** "Paid" needs room for one record. Without it the payment stays unpaid.
- **BR-LIM-07** Moving only one payment out of a repeating schedule needs room for one scheduled payment.
- **BR-LIM-08** The owner has no limit.
- **BR-LIM-09** Only the owner can make access tokens. A token is shown once.
- **BR-LIM-10** A token takes the limit off one account, works once and does not expire.
- **BR-LIM-11** A token can be used while signing up or later, on the Account page. It does not open the data of the owner.
- **BR-LIM-12** There are at most 5 limited accounts in the whole application. The owner and accounts with a token do not count.
- **BR-LIM-13** Giving a token to one of the 5 makes room for a new account.
- **BR-LIM-14** When all 5 places are taken or signing up is closed, a person can still sign up with an access token.

## 1.3 Adding an expense (REQ-ENTRY, REQ-UI-003, REQ-UI-004)

- **BR-ADD-01** An expense has an amount, a category, a currency, a day and an optional comment.
- **BR-ADD-02** Currencies: VND (default), RUB, USD, EUR, THB. A record keeps its own currency, nothing is converted when saving.
- **BR-ADD-03** The day is today by default. Past and future days are allowed.
- **BR-ADD-04** Amounts can be typed in different ways:

| Typed | Means |
|---|---|
| `500000`, `500 000`, `500_000`, `500.000`, `500,000`, `500k`, `500к` | 500 000 |
| `1млн` | 1 000 000 |
| `1,5 млн` | 1 500 000 |
| `1.500` | 1 500 in every currency |
| `4.50` or `4,5` in USD, RUB, EUR, THB | 4.50 |

- **BR-ADD-05** Rejected: zero, an empty amount, a fraction of a dong (`1.5` VND), digits followed by extra characters (`50.000đ`, `500_000x`). Such an amount is never cut to a shorter one.
- **BR-ADD-06** Without an amount, a category or a date nothing is saved. Each wrong field shows its own error, and the error goes away when that field is changed.
- **BR-ADD-07** While typing, the whole part of an amount is split into groups of three: `500 000 000`. The cursor stays at its digit, and removing a space removes the digit behind it. Works in every amount field.
- **BR-ADD-08** "Add expense" on Home and the `N` key on any page open a window with the form. `N` does nothing while a field or a window has focus.
- **BR-ADD-09** Transactions opens with its own form: 10 categories as buttons, the others under "More (N)". A chosen category is always visible.
- **BR-ADD-10** After saving on Transactions the fields return to their defaults and a message names the category and the amount. After an error the typed values stay.

## 1.4 Several expenses at once (REQ-UI-012)

- **BR-LST-01** "+ Add to list" checks the form and puts the expense into the list under it. Nothing is saved yet.
- **BR-LST-02** After that the amount, category and comment are empty, the date and currency stay, the amount has the focus.
- **BR-LST-03** The list shows "Not saved yet: N", the total per currency, and every expense. An empty list is not shown.
- **BR-LST-04** While the list is not empty the form has no "Save", and Enter adds to the list.
- **BR-LST-05** "Edit" takes an expense back to the form. A filled form goes to its place in the list. If the form has errors, they are shown and nothing moves.
- **BR-LST-06** "Remove" deletes an expense from the list.
- **BR-LST-07** "Save all N" ("Save 1 expense" for one) saves what is in the list, not what is in the form. Either everything is saved or nothing.
- **BR-LST-08** After saving the list disappears, and a message names the number and the total. After an error the list stays.
- **BR-LST-09** The list cannot be changed while it is being saved.
- **BR-LST-10** The list holds 100 expenses at most.
- **BR-LST-11** The list survives a reload and visiting other pages. It is gone after the tab is closed or the person signs out.

## 1.5 Categories (REQ-ENTRY-006, REQ-CATEGORY-001, REQ-UI-008)

- **BR-CAT-01** Built in, in this order: Drinks, Food delivery, Groceries, Transport, Eating out, Home & household, Entertainment, Health, sport & care, Gifts & dates, Subscriptions & education.
- **BR-CAT-02** A person adds own categories with a name of 1 to 40 characters, spaces around it are removed. They come first everywhere, the newest first.
- **BR-CAT-03** A name already in use is rejected in any letter case, built in names included, both English and Russian.
- **BR-CAT-04** An own category can be deleted only when no record and no scheduled payment uses it. Otherwise the reason is shown.
- **BR-CAT-05** Deleting an own category deletes its budgets in every month.
- **BR-CAT-06** Built in categories cannot be deleted.
- **BR-CAT-07** "Uncategorized" is for records whose category could not be found out. It cannot be chosen in a form. Such a record gets a category later, from the history.
- **BR-CAT-08** Without a given category (an empty one in a CSV file, a text line in the API) it is chosen in this order:
  1. the category of the latest record with the same comment (text line only);
  2. an own category whose whole name is in the text;
  3. a dictionary of Russian and English words (`core/src/categories.ts`), for example `coffee` is Drinks, `такси` is Transport;
  4. "Uncategorized".

## 1.6 History (REQ-UI-005, REQ-RECORD)

- **BR-HIS-01** The history is hidden until "Show history".
- **BR-HIS-02** One folded row per day, the newest first, with the total per currency. A click shows the records of the day.
- **BR-HIS-03** Periods: this week, this month (default), previous month, all time. A week starts on Monday.
- **BR-HIS-04** Filters by category ("Uncategorized" included), by text, and by amount in one currency with both borders included. They work together.
- **BR-HIS-05** The text is looked for in comments and category names, in any letter case, Russian included.
- **BR-HIS-06** A wrong amount in the filter, or "From" greater than "To", shows an error and is not applied.
- **BR-HIS-07** With a filter the days are unfolded, totals count only the found records, and a line shows their number and sum. "Clear filters" resets the filters and keeps the period and the sorting.
- **BR-HIS-08** Sorting: newest, oldest, largest, smallest first. By amount it is one list with the date in each row, grouped by currency.
- **BR-HIS-09** 50 records per page. A changed filter returns to the first page. The total of a day is complete even when the day continues on the next page.
- **BR-HIS-10** Any field of a record can be changed. A record without a category needs one to be saved in the window.
- **BR-HIS-11** Deleting a record asks for confirmation.
- **BR-HIS-12** "Delete today's records" asks for confirmation and names the number. It is hidden when there are none today or a filter is on. Records of other days stay.
- **BR-HIS-13** An empty period says "No transactions". With filters it says "Nothing found" and, unless the period is all time, offers "Search all time".

## 1.7 Home and reports (REQ-REPORT, REQ-UI-006)

- **BR-REP-01** Periods: Today (default), Week (from Monday through today), Month (the whole current month).
- **BR-REP-02** A report shows the total and the sum of each category with its share in whole percent.
- **BR-REP-03** Different currencies are never added together: each has its own block.
- **BR-REP-04** With a chosen currency everything is converted into it with today's rate, and the rates are shown. Saved records do not change.
- **BR-REP-05** If rates are not available, a message is shown instead of converted numbers. Without conversion the report works.
- **BR-REP-06** Week and Month show the average per day. The current period is divided by the days that have passed, today included; a past month by all its days.
- **BR-REP-07** Future expenses of the month are in the total and not in the average.
- **BR-REP-08** Categories go from the largest sum. Six are listed, "N more" shows the rest.
- **BR-REP-09** The chart shows the last 7 days for Today and Week, and every day of the month for Month. Every record of the period is counted, however many there are.
- **BR-REP-10** A click on a day of the chart opens its expenses, the largest first, with the total equal to the bar. A second click or "✕" closes it, another day replaces it.
- **BR-REP-11** The same works with the keyboard: arrows choose a day, Enter opens and closes it.
- **BR-REP-12** In a converted chart the original amount is shown under the converted one.
- **BR-REP-13** A period without expenses shows zero and "No expenses", not an error.
- **BR-REP-14** A notice lists budgets of the current month that need attention: near the limit, over it, or with planned payments that do not fit. It leads to Budgets.
- **BR-REP-15** A notice lists scheduled payments that are overdue, due today or in 1 to 3 days. It leads to Scheduled.

## 1.8 Budgets (REQ-BUDGET, REQ-UI-009)

- **BR-BUD-01** A budget is a monthly limit for one category or for all expenses together, in any supported currency.
- **BR-BUD-02** In a month there is at most one budget per category and one for all expenses. Saving again replaces it.
- **BR-BUD-03** "Uncategorized" cannot have a budget. Its records count in the budget for all expenses.
- **BR-BUD-04** All records of the month count, future days included.
- **BR-BUD-05** Records in other currencies are converted into the currency of the budget with today's rate.
- **BR-BUD-06** A budget can be set for the current month and each of the 12 after it, not for past months.
- **BR-BUD-07** A budget works from its month until the next month with a limit of its own. Earlier months keep theirs.
- **BR-BUD-08** Deleting works from the chosen month on, later limits included. Earlier months keep theirs. It asks for confirmation.
- **BR-BUD-09** Planned payments take their part of the budget in advance and are shown apart from the spent money.
- **BR-BUD-10** A planned payment counts in the budget of its category and in the one for all expenses, whatever its currency is.
- **BR-BUD-11** A payment belongs to the month of its day, each repetition apart. Overdue ones belong to the current month.
- **BR-BUD-12** "Paid" turns a planned payment into spent money, "Skip" frees the money.
- **BR-BUD-13** Used money is the spent and the planned together. The status depends on it:

| Status | Words on the screen | When |
|---|---|---|
| ok | none | Less than 80% is used |
| warning | Near the limit | From 80% to 100%, both included |
| short | Planned payments do not fit | Used is over the limit, spent is not |
| exceeded | Over budget | Spent is over the limit |

**Examples**

- Limit by months: 13 000 000 in December, 15 000 000 set for January, 12 000 000 for March. February has 15 000 000, April and later 12 000 000.
- Planned: the limit is 13 000 000 VND, 5 000 000 is spent, rent 7 000 000 VND and a subscription 1 000 RUB are not paid. With 1 RUB = 300 VND, 7 300 000 is planned, 700 000 is left, the status is `warning`.

## 1.9 Scheduled payments (REQ-SCHEDULE-001 to 004, REQ-UI-010)

- **BR-SCH-01** A payment has a name, category, amount, currency, the day of the next payment, and repeats once, every week, month or year. Everything is required.
- **BR-SCH-02** Nothing is paid or saved by itself.
- **BR-SCH-03** The list goes from the nearest payment. Each one shows "Overdue", "Today", "Tomorrow" or "In N days".
- **BR-SCH-04** "Paid" saves a record dated today, with the name of the payment as the comment, and moves on to the following payment.
- **BR-SCH-05** "Skip" moves on and saves nothing.
- **BR-SCH-06** A single payment is gone after "Paid" or "Skip".
- **BR-SCH-07** Only the next payment can be paid or skipped, and only once. It can be done before its day.
- **BR-SCH-08** Missed payments stay one by one: three missed months have to be handled three times.
- **BR-SCH-09** Paying late or early does not change the days of the following payments.
- **BR-SCH-10** A month without the day uses its last day, and the next months return to it: January 31, February 28, March 31. February 29 is February 28 in a common year.
- **BR-SCH-11** A new day, or a new way to repeat, starts a new rhythm. Other changes keep it.
- **BR-SCH-12** Deleting a payment asks for confirmation and keeps the saved records. Deleting a record does not bring the payment back.

## 1.10 Planning board (REQ-SCHEDULE-005, 006, REQ-UI-009)

- **BR-PLN-01** Budgets has two views, "Month" and "Board". The choice is remembered.
- **BR-PLN-02** The board shows three months with their planned payments and what is left of the limit for all expenses. The arrows turn three months at once. Every month that can be planned is on one page, so the last page has one month.
- **BR-PLN-03** A month without that limit says "No limit" and lets set it.
- **BR-PLN-04** "+ Add plan" adds a payment to its month: single and dated the last day of the month by default.
- **BR-PLN-05** A payment can be moved to the current month or any of the 12 after it, by dragging or with "Move". The result is the same.
- **BR-PLN-06** The day of the month stays. A shorter month uses its last day, and the last day of a month stays the last one. If that day of the current month has passed, it is the last day of the month.
- **BR-PLN-07** For a repeating payment the person chooses:
  - "Only this payment": it becomes a single one in the chosen month, the others stay;
  - "This and all following": nothing is planned in between, then it repeats as before.
- **BR-PLN-08** If only the first is possible, the payment is moved without a question.
- **BR-PLN-09** "This and all following" also goes back, so a pause can be undone, but not over an earlier payment of the same schedule and not to a day that has passed. A weekly payment cannot go back this way.
- **BR-PLN-10** A yearly payment moves with all following ones only from the next one, and gets a new rhythm.
- **BR-PLN-11** A switch makes one payment take no money from the budgets. It stays in the plan, the other payments of the schedule do not change, and a moved single payment keeps its switch.
- **BR-PLN-12** "Paid" is offered for the next payment of a schedule in the current month.
- **BR-PLN-13** While a single payment is dragged over a month, the numbers already show the result. Escape cancels dragging.

**Example.** Rent of 9 000 000 on the 15th is paid for three months ahead. The January payment is moved to March with all following ones: January and February are free, then March 15, April 15 and so on.

## 1.11 CSV (REQ-CSV, REQ-UI-011)

- **BR-CSV-01** "Export CSV" downloads all records of the account, the oldest first: date, amount, currency, category, comment.
- **BR-CSV-02** The file opens in Excel and Google Sheets with Russian letters intact.
- **BR-CSV-03** An exported file imported into an empty account with the same own categories gives the same records.
- **BR-CSV-04** A file to import needs the columns `date` and `amount`. `currency`, `category` and `comment` (or `note`) are optional, other columns are ignored. Order and letter case do not matter.
- **BR-CSV-05** Dates: `2026-12-31` or `31.12.2026`. Amounts as in BR-ADD-04. Without a currency it is VND.
- **BR-CSV-06** Nothing is saved before the person sees the preview: how many are new, already saved, with errors (the first 10 by line number), and unknown categories.
- **BR-CSV-07** Lines with errors are skipped, the others are added.
- **BR-CSV-08** A record with the same date, amount, currency and comment is a duplicate and is not added. The category does not matter.
- **BR-CSV-09** Equal lines are counted: a file with three, one of which is already saved, adds two.
- **BR-CSV-10** A category is found by its English or Russian name or the name of an own one. An unknown name becomes "Uncategorized" and is reported.

---

# Part 2. Technical requirements

## 2.1 API in general (REQ-API-001, 002)

- **TR-API-01** Requests and answers are JSON, except CSV files. The exact shapes are in `GET /api/openapi.json`.
- **TR-API-02** Open without a token: `/api/health`, `/api/openapi.json`, `/api/auth/register`, `/api/auth/login`.
- **TR-API-03** Every other `/api/*` and `/test/*` address needs `Authorization: Bearer <token>`, with a session token or the server token. Without a valid one the answer is 401, also for an unknown address.
- **TR-API-04** Every error is `{"error": {"code": "...", "message": "..."}}`. Tests should rely on the status and the code, not on the message.
- **TR-API-05** Unknown fields in a JSON body give 422. Unknown query parameters are ignored.
- **TR-API-06** A refused request changes nothing.
- **TR-API-07** Data of another account gives the same answer as data that does not exist.

**TR-API-08** Errors:

| Status | Code | When |
|---|---|---|
| 400 | `bad_request` | The body is not valid JSON |
| 401 | `unauthorized` | No token, or a wrong or expired one |
| 401 | `wrong_credentials` | Wrong email or password, or a wrong access token while signing up |
| 403 | `sign_up_closed` | Signing up is closed |
| 403 | `sign_up_full` | There are 5 limited accounts already |
| 403 | `limit_reached` | No room in the account |
| 403 | `owner_only` | Somebody else tries to make an access token |
| 404 | `not_found` | Unknown address, record, category, budget or payment |
| 409 | `email_taken` | The email has an account |
| 409 | `owner_exists` | The owner already has an email |
| 409 | `duplicate_category` | The category name is in use |
| 409 | `category_in_use` | Records or scheduled payments use the category |
| 409 | `not_next_payment` | The payment to pay or skip is not the next one |
| 409 | `not_planned` | The payment to move or switch is not planned any more |
| 413 | `file_too_large` | The import is over 1 MB or 500 lines |
| 422 | `validation_error` | A wrong, missing or unknown field, a wrong month |
| 422 | `invalid_format`, `invalid_date` | The text line cannot be read |
| 422 | `invalid_file` | No `date` and `amount` columns |
| 422 | `wrong_access_token` | The token on the Account page is wrong or used |
| 429 | `too_many_attempts` | See TR-SEC-06 to 08 |
| 500 | `internal_error` | Never expected |
| 503 | `rates_unavailable` | No source of rates answers |

## 2.2 Addresses (REQ-API-003 to 012)

**TR-END-01** Every address answers with the given status when the request is right.

| Method and address | Success | Notes |
|---|---|---|
| `GET /api/health` | 200 | `{"status":"ok"}` |
| `POST /api/auth/register` | 201 | `email`, `password`, optional `ownerToken` (the server token or an access token) |
| `POST /api/auth/login` | 200 | `token`, `email` |
| `POST /api/auth/logout` | 204 | Ends this session only. Changes nothing for the server token |
| `GET /api/auth/me` | 200 | `email`, `owner`, `limit` (10 or null), `used` |
| `POST /api/auth/access-tokens` | 201 | Owner only |
| `POST /api/auth/access` | 204 | Without a limit the token is not spent |
| `POST /api/expenses` | 201 | Either `{"text": "..."}` or fields, never both |
| `POST /api/expenses/batch` | 201 | 1 to 100 `items`, answered in the same order |
| `GET /api/expenses` | 200 | See 2.3 |
| `GET`, `PATCH`, `DELETE /api/expenses/{id}` | 200, 200, 204 | |
| `DELETE /api/expenses/today` | 200 | `{"deleted": N}` |
| `GET /api/expenses/export` | 200 | `text/csv` |
| `POST /api/expenses/import?dryRun=true` | 200 | `added`, `duplicates`, `unknownCategories`, `errors` |
| `GET`, `POST /api/categories` | 200, 201 | `other` is not in the list |
| `DELETE /api/categories/{id}` | 204 | |
| `GET /api/budgets?month=` | 200 | |
| `PUT`, `DELETE /api/budgets/{category}?month=` | 200, 204 | `total` is the budget for all expenses |
| `GET`, `POST /api/schedules` | 200, 201 | Ordered by `next`, then by id |
| `PATCH`, `DELETE /api/schedules/{id}` | 200, 204 | |
| `POST /api/schedules/{id}/pay` | 201 | `schedule` is null after a single payment |
| `POST /api/schedules/{id}/skip` | 200 | 204 after a single payment |
| `POST /api/schedules/{id}/move` | 204 | `due`, `month`, `following` (false by default) |
| `PUT /api/schedules/{id}/reserved` | 204 | `due`, `reserved` |
| `GET /api/reports/day?date=` | 200 | With `records`, `averagePerDay` is null |
| `GET /api/reports/week` | 200 | |
| `GET /api/reports/month?month=` | 200 | |

## 2.3 List of records (REQ-API-004)

- **TR-LST-01** Parameters, all optional and working together: `from`, `to`, `category`, `q`, `currency`, `min`, `max`, `sort`, `limit`, `page`.
- **TR-LST-02** `sort` is `newest` (default), `oldest`, `largest` or `smallest`. Records of one day go by id.
- **TR-LST-03** `largest` and `smallest` group by currency in the order VND, RUB, USD, EUR, THB. Equal amounts go newest first.
- **TR-LST-04** `min` and `max` need `currency`, otherwise 422. `min` over `max` gives 422. Equal ones are allowed.
- **TR-LST-05** `total` and `sums` count everything found, not only the page. `days` has complete sums of each day on the page.
- **TR-LST-06** A page after the last one is a 200 with no `items` and the same `total` and `sums`.
- **TR-LST-07** An unknown `category`, or `from` after `to`, is a 200 with nothing found.
- **TR-LST-08** `%` and `_` in `q` are ordinary characters.

## 2.4 Values and borders

**TR-VAL-01** Borders of every field. Outside of them the answer is 422.

| Field | Allowed |
|---|---|
| `amount`, `min`, `max` | Whole number from 1 to 9007199254740991. In a body a string is rejected |
| `currency` | `VND`, `RUB`, `USD`, `EUR`, `THB`, upper case only |
| `day`, `date`, `next`, `due`, `from`, `to` | `YYYY-MM-DD` that exists. `2026-02-30` and `2026-1-5` are rejected |
| `month` | `YYYY-MM`, 01 to 12 |
| `month` of budgets and moves | From the current month to 12 months after it |
| `note` | 0 to 500 characters, spaces are kept |
| `text` | 1 to 500 characters |
| `q` | 1 to 100 characters after trimming |
| `limit` / `page` | 1 to 500, default 50 / from 1, default 1 |
| Category name | 1 to 40 characters after trimming |
| Name of a payment | 1 to 100 characters after trimming |
| `email` | A correct address, at most 254 characters |
| `password` | 8 to 128 characters |
| `every` | `once`, `week`, `month`, `year` |
| Record and payment ids in an address | Whole number from 1. `abc` and `0` give 422, a missing id 404 |

- **TR-VAL-02** `category` of a new or changed record or payment is an id from `GET /api/categories`. An unknown one and `other` give 422.
- **TR-VAL-03** In the address of a budget an unknown category and `other` give 404.
- **TR-VAL-04** `PATCH` with an empty body gives 422. A new `currency` without `amount` gives 422. Fields that are not sent keep their values.
- **TR-VAL-05** In a batch one wrong item refuses all. The message names its place from 0: `items.1.category: No such category`.
- **TR-VAL-06** Moving a payment to the month it is already in, or in a way BR-PLN-09 and BR-PLN-10 do not allow, gives 422.

## 2.5 Money and calculations

- **TR-CAL-01** Money is a whole number in minor units: dong for VND, hundredths for the others. `450` USD is $4.50.
- **TR-CAL-02** Converted sums are rounded once, after adding up, to the nearest minor unit.
- **TR-CAL-03** `share` of a category is rounded to a whole percent, so the shares may not add up to 100.
- **TR-CAL-04** `averagePerDay` is rounded to a minor unit. It is null for a day.
- **TR-CAL-05** `percent` of a budget is rounded down: 79.9% is 79. It can be over 100.
- **TR-CAL-06** The status of a budget is compared by exact numbers, not by the rounded percent.
- **TR-CAL-07** `remaining` is the limit minus spent minus planned. It can be negative.
- **TR-CAL-08** Budgets go with `total` first, then in the order of categories.
- **TR-CAL-09** Currencies go in the order VND, RUB, USD, EUR, THB in `sums` of records, and VND, USD, THB, RUB, EUR in `groups` of reports.
- **TR-CAL-10** `from` and `to` of a month report are its first and last day: `2026-02-01` and `2026-02-28`.

## 2.6 Text line of the API (REQ-ENTRY-001 to 004)

- **TR-TXT-01** The format is `<words> <amount> [currency] [note] [YYYY-MM-DD]`.
- **TR-TXT-02** The words before the amount, in lower case, and the note together become the comment.

| Line | Result |
|---|---|
| `coffee 50k` | 50 000 VND, `drinks`, comment `coffee` |
| `coffee $5 latte` | 500 (USD), `drinks`, comment `coffee latte` |
| `Taxi 1,5 млн home 2026-12-01` | 1 500 000 VND, `transport`, comment `taxi home`, that day |
| `xyz 10` | 10 VND, `other` |
| `coffee`, `50k`, `coffee 0`, `coffee 1.5`, `coffee 50.000đ` | 422 `invalid_format` |
| `coffee 50k 2026-02-30` | 422 `invalid_date` |

- **TR-TXT-03** A currency is a symbol before or after the amount, or a word after it: `$5`, `5$`, `300 руб`, `10 евро`.

## 2.7 Data integrity

- **TR-INT-01** Two requests at once to pay, skip or move the same payment: one succeeds, the other gives 409. There is one record.
- **TR-INT-02** Parallel requests cannot get over 10 records, payments or categories, nor over 5 limited accounts.
- **TR-INT-03** A batch and an import are saved completely or not at all.
- **TR-INT-04** Paying saves the record and moves the payment together. A payment never moves on without its record.
- **TR-INT-05** The same `POST /api/expenses` sent twice makes two records.
- **TR-INT-06** `dryRun=true` gives the same answer as the import, a 403 `limit_reached` included, and saves nothing.
- **TR-INT-07** The id of a deleted own category is not given to a new one.

## 2.8 CSV format (REQ-CSV-001, 002)

- **TR-CSV-01** An exported file is UTF-8 with a byte order mark, separated by commas, with CRLF line ends. The first line is `date,amount,currency,category,comment`.
- **TR-CSV-02** Amounts are in whole units: `50000` for VND, `4.50` for the others. The category is its English name or the name of an own one.
- **TR-CSV-03** The name of the file is `expenses-YYYY-MM-DD.csv`.
- **TR-CSV-04** A comment or category that starts with `=`, `+`, `-` or `@` gets a leading apostrophe, which the import takes away.
- **TR-CSV-05** Import reads commas, semicolons and tabs, values in quotes, line breaks inside quotes, and skips empty lines.
- **TR-CSV-06** At most 1 MB and 500 lines, lines with errors included. Over it 413.
- **TR-CSV-07** An error has the number of its line in the file, the header being line 1.
- **TR-CSV-08** The application also reads files saved in Windows-1251. The API expects UTF-8.

## 2.9 Security (REQ-ACCOUNT-002, 005)

- **TR-SEC-01** Passwords are stored as salted hashes mixed with a secret that is not in the database (`PASSWORD_PEPPER`).
- **TR-SEC-02** Session and access tokens are stored only as hashes.
- **TR-SEC-03** No answer contains a password or a hash.
- **TR-SEC-04** A session ends 30 days after signing in. After that and after signing out its token gives 401.
- **TR-SEC-05** The server token works as the owner. An access token does not work as a bearer token.
- **TR-SEC-06** Sign-in: 5 attempts in 15 minutes for one email from one address, then 429. Success clears the count.
- **TR-SEC-07** Sign-up: 10 attempts an hour from one address, then 429. Refused ones count, except when the fields are wrong or signing up is closed.
- **TR-SEC-08** Entering an access token: 10 attempts an hour for one account, then 429.
- **TR-SEC-09** Pages of the application are sent with `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer`.

## 2.10 Time and exchange rates

- **TR-TIM-01** The day changes at 00:00 in Ho Chi Minh City, 17:00 UTC, on the server and in the application, whatever the time zone of the browser is.
- **TR-TIM-02** Rates come from Frankfurter. If it fails, from ExchangeRate-API. If both fail, 503.
- **TR-TIM-03** Rates are asked for only when there is something to convert. With one currency everything works without them.
- **TR-TIM-04** The rates used are in the answer (`rates`) as the price of one unit of `from` in `to`.

## 2.11 Web application (REQ-UI-001, 002, 007)

- **TR-WEB-01** Addresses: `/`, `/transactions`, `/scheduled`, `/budgets`, `/categories`, `/account`. An unknown one leads to `/`.
- **TR-WEB-02** Without a session every address shows the sign-in screen. After signing in the requested page opens.
- **TR-WEB-03** Any 401 to a signed in person returns to the sign-in screen. Data of the previous account is never shown to the next one.
- **TR-WEB-04** Kept in the browser:

| Key | Storage | What |
|---|---|---|
| `expenses-token` | localStorage | The session |
| `expenses-budgets-view` | localStorage | `month` or `board` |
| `expenses-unsaved` | sessionStorage | The list of BR-LST, tied to the session |

- **TR-WEB-05** From 320 px wide no page scrolls sideways. Below 768 px the sidebar is a bar at the bottom and "Account" is at the top.
- **TR-WEB-06** The interface is in English. Amounts look like `₫50,000` and `$4.50`.
- **TR-WEB-07** Every control has a role and an accessible name. Errors have `role="alert"`, messages `role="status"`.
- **TR-WEB-08** Where that is not enough there is a `data-testid`:

| Page | `data-testid` |
|---|---|
| Home | `summary-{currency}`, `total`, `category-row`, `category-strip`, `chart-days-{currency}`, `day-details-{currency}`, `day-details-row`, `day-details-total`, `rates`, `budget-notice`, `schedule-notice` |
| Transactions | `amount-symbol`, `more-categories`, `unsaved-row`, `unsaved-total` |
| History | `day-{date}`, `day-total`, `records`, `expense-{id}`, `expense-category`, `expense-note`, `expense-day`, `expense-amount`, `filter-total`, `page` |
| Scheduled | `schedule-{id}`, `schedule-amount`, `schedule-status`, `schedule-next` |
| Budgets | `budget-month`, `budget-{category}`, `budget-spent`, `budget-planned`, `budget-percent`, `budget-status`, `budget-payment`, `plans-{month}`, `plans-left`, `plan-{id}-{date}`, `dragged`, `rates` |
| Categories | `category-{id}` |
| Account | `account-email`, `limit`, `access-tokens`, `import-preview` |

## 2.12 Test environment (REQ-API-006)

- **TR-TST-01** Works only when `TEST_MODE` is `true`. Elsewhere `/test/*` gives 404 and the headers below are ignored. Never run tests that change data against production.
- **TR-TST-02** `POST /test/reset` (204) deletes all data, accounts, sessions, tokens and attempts. The owner stays, without an email.
- **TR-TST-03** `POST /test/users` with `email` and `password` (201) makes an account past the limits of TR-SEC-07 and BR-LIM-12. The account itself is a limited one.
- **TR-TST-04** `POST /test/expenses` (201) saves a record of the signed in account. Here the category may be `other`. The limit of 10 records works.
- **TR-TST-05** The header `X-Test-Now: 2026-12-27T12:00:00+07:00` sets the time of one request. A UI test sets the browser clock too.
- **TR-TST-06** Rates are fixed, per 1 RUB: 315 VND, 0.012 USD, 0.011 EUR, 0.39 THB.
- **TR-TST-07** The header `X-Test-Rates: down` makes rates unavailable.
- **TR-TST-08** All `/test/*` addresses need a token too.

Start it locally with `npm run api:dev`, then open `http://localhost:8787`. The owner token is in `README.md`.

---

# Part 3. Mismatches and scope

## 3.1 Known mismatches

None. MIS-01 to MIS-04 were found while writing this document and are fixed, each has a test in this repository.

## 3.2 Not verified

Safari, a real phone, and the "Copy" button of an access token have not been checked by hand.

## 3.3 Out of scope

There is no password recovery or change, email verification, deleting of an account, taking an access token back, limit on the number of requests, other interface language, or time zone of the person. Their absence is not a defect.
