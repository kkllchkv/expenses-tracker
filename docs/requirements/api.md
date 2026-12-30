# JSON API

Status: DRAFT, waiting for approval.

Business rules are REQ-ENTRY, REQ-REPORT and REQ-RECORD. The exact request
and response shapes are in the OpenAPI document at `GET /api/openapi.json`.

Money is an integer in minor units: dong for VND, hundredths for other currencies.

## REQ-API-001: Access

- Every `/api/*` request except `/api/health`, `/api/openapi.json`, `/api/auth/register` and
  `/api/auth/login` needs `Authorization: Bearer <token>`: a session token, or the access token of the server.
- A missing, wrong or expired token gives 401.

## REQ-API-002: Errors

Every error is `{"error": {"code": "...", "message": "..."}}`.

| Status | Code | When |
|---|---|---|
| 400 | `bad_request` | The body is not valid JSON |
| 401 | `unauthorized` | No valid token |
| 401 | `wrong_credentials` | Wrong email, password or access token |
| 403 | `sign_up_closed` | Signing up is closed |
| 403 | `sign_up_full` | There are 5 accounts with the limit already (REQ-ACCOUNT-006) |
| 403 | `limit_reached` | No room for it in the account (REQ-ACCOUNT-006) |
| 403 | `owner_only` | Only the owner can do it |
| 404 | `not_found` | Unknown address or record |
| 409 | `duplicate_category` | The category name is already in use |
| 409 | `category_in_use` | Records or scheduled payments use the category to remove |
| 409 | `not_next_payment` | The payment is already paid or skipped, or its turn has not come |
| 409 | `email_taken` | The email already has an account |
| 409 | `owner_exists` | The owner already has an email |
| 422 | `wrong_access_token` | The access token is wrong or used |
| 422 | `validation_error` | Wrong or unknown field, wrong type, date that does not exist |
| 413 | `file_too_large` | More than 1 MB or 500 records to import |
| 422 | `invalid_file` | No columns `date` and `amount` in the first line |
| 422 | `invalid_format`, `invalid_date` | The text line cannot be read |
| 429 | `too_many_attempts` | See REQ-ACCOUNT-002 |
| 503 | `rates_unavailable` | No exchange rate source answers |

## REQ-API-003: Adding an expense

`POST /api/expenses` takes either a text line (`{"text": "coffee 50k"}`, rules of REQ-ENTRY) or fields
(`category`, `amount` in minor units, optional `currency`, `note`, `day`). It answers 201 with the record.

- With fields, `category` is required and is the id of a built in or own category, never `other`. `note` is the comment.
- With a text line the category is chosen by REQ-ENTRY-006.
- Amount is a positive integer.
- Without `day` the expense belongs to today; without `currency` the default currency is used.

## REQ-API-004: Records

- `GET /api/expenses` finds records. All parameters are optional and work together:

| Parameter | Meaning |
|---|---|
| `from`, `to` | Days, both included |
| `category` | An id, `other` included |
| `q` | Text inside the comment or the category name ("Uncategorized" included), 1-100 characters. Letter case is ignored for English and Russian |
| `currency` | Records in this currency only |
| `min`, `max` | Amount in minor units, both included. Need `currency`; `min` over `max` gives 422 |
| `sort` | `newest` (default), `oldest`, `largest`, `smallest` |
| `limit`, `page` | Page size (1-500, default 50) and number (from 1) |

- Records of the same day are ordered by id: the last added first for `newest`, the first added first for
  `oldest`. For `largest` and `smallest` records are grouped by currency (VND, RUB, USD, EUR, THB), because
  amounts in different currencies cannot be compared; equal amounts go newest first.
- The answer has `items`, `page`, `limit`, `total` (number of all matching records) and `sums` (their total
  per currency). `days` has the `sums` of every day on the page, records of the day on other pages included.
- A page after the last one has no `items`, the other numbers stay.
- `GET /api/expenses/{id}` returns one record, `DELETE /api/expenses/{id}` removes it (204).
- `PATCH /api/expenses/{id}` changes the given fields (REQ-RECORD-004) and returns the record. An empty
  body gives 422.
- `DELETE /api/expenses/today` removes all records of today and returns their number.

## REQ-API-005: Reports

- `GET /api/reports/day?date=` (default today), includes the records.
- `GET /api/reports/week`
- `GET /api/reports/month?month=YYYY-MM` (default current month)
- Each takes an optional `currency` to convert into. The answer then lists the rates used.
- A period without expenses is a 200 with an empty `groups` list. In a day report `averagePerDay` is null.

## REQ-API-006: Test environment

Exists only where test mode is switched on. Elsewhere these addresses give 404 and the headers
are ignored.

- `POST /test/reset` removes all data and accounts, only the owner without an email stays (204).
- `POST /test/users` with `email` and `password` makes an account without the limit of REQ-ACCOUNT-002 and
  answers like `/api/auth/register`.
- `POST /test/expenses` saves a record of the signed in account from exact fields, `day` and `currency` included (201).
  Here the category may be `other`.
- Header `X-Test-Now: 2026-12-27T12:00:00+07:00` sets the current time of the request.
- Exchange rates are fixed, never live. Per 1 RUB: VND 315, USD 0.012, EUR 0.011, THB 0.39.
- Header `X-Test-Rates: down` makes the rate sources unavailable.
- Test mode uses its own database and needs the same token check.

## REQ-API-007: Categories

- `GET /api/categories` lists `id`, `name` and `custom`, in the order of REQ-CATEGORY-001, without `other`.
- `POST /api/categories` with `{"name": "..."}` adds one (201).
- `DELETE /api/categories/{id}` removes an own one (204). A built in or unknown id gives 404.

## REQ-API-008: Budgets

- `GET /api/budgets?month=YYYY-MM` (default current month) returns the `month`, `items` with `category`, `amount`, `currency`, `spent`,
  `planned`, `remaining`, `percent`, `status`, `payments`, and the `rates` used. `payments` of an item are the ones behind
  its `planned`, by day: `name`, `due`, `amount` and `currency` as they are saved. `total` comes first, then the order of
  REQ-CATEGORY-001.
- `payments` of the whole answer are all planned payments of the month, also without any budget and with the switched off
  ones: `id` of the schedule, `name`, `category`, `due`, `amount`, `currency`, `every`, `reserved`, `isNext` (it can be
  paid now) and `earliest`, the first month it can be moved to together with the following ones.
- `PUT /api/budgets/{category}` with `amount` and optional `currency` creates or replaces a budget (200).
  An unknown category, `other` included, gives 404.
- `DELETE /api/budgets/{category}?month=YYYY-MM` removes it from the month on (204), 404 if the month has none.
- `PUT` takes the same `month` in the address. In all three it is the current month by default, and a month outside of
  REQ-BUDGET-004 gives 422.

## REQ-API-009: Scheduled payments

- `GET /api/schedules` lists `id`, `name`, `category`, `amount`, `currency`, `every`, `next`, `status`:
  the nearest payment first, then by id.
- `POST /api/schedules` with `name`, `category`, `amount`, `every`, `next` and optional `currency` adds one (201).
- `PATCH /api/schedules/{id}` changes the given fields. A new currency needs a new amount.
- `DELETE /api/schedules/{id}` removes it (204).
- `POST /api/schedules/{id}/pay` with `{"due": "YYYY-MM-DD"}` returns the saved `expense` and the moved
  `schedule` (201). `POST /api/schedules/{id}/skip` with the same body returns the moved schedule (200).
  `due` is the payment the user sees. When it is not the next one, the answer is 409 `not_next_payment` and
  nothing changes, so a repeated request does not pay twice.
  After a single payment `schedule` is `null`, and `skip` answers 204.
- `POST /api/schedules/{id}/move` with `due`, `month` (`YYYY-MM`) and `following` (`false` by default) moves a payment
  (REQ-SCHEDULE-005). `PUT /api/schedules/{id}/reserved` with `due` and `reserved` switches it (REQ-SCHEDULE-006).
  Both answer 204. A payment that is not planned any more gives 409 `not_planned`, a month that is not possible 422.
- An unknown id gives 404.

## REQ-API-010: Accounts

- `POST /api/auth/register` with `email` and `password` answers 201 with `token` and `email`. With the
  optional `ownerToken` it gives the email and the password to the owner (REQ-ACCOUNT-004). With an access token
  of REQ-ACCOUNT-006 in the same field it makes an account without the limit.
- `POST /api/auth/login` with `email` and `password` answers 200 with `token` and `email`.
- `POST /api/auth/logout` ends the current session (204). With the access token it changes nothing.
- `GET /api/auth/me` returns the `email`, null for an owner without one, `owner`, the `limit`, null without one, and how
  much is `used`: `records`, `payments`, `categories`.
- `POST /api/auth/access-tokens` makes an access token (201, `token`), for the owner only.
- `POST /api/auth/access` with `token` takes the limit off the account (204). A wrong or used one gives 422
  `wrong_access_token`, more than 10 attempts an hour 429. An account without the limit keeps the token unused.

## REQ-API-011: CSV

- `GET /api/expenses/export` returns the file of REQ-CSV-001 as `text/csv`.
- `POST /api/expenses/import` takes the text of the file as the body and answers 200 with `added`,
  `duplicates`, `unknownCategories` (names) and `errors` (`line`, `message`).
- With `?dryRun=true` nothing is saved and `added` is the number of records that would be.

## REQ-API-012: Adding several expenses

`POST /api/expenses/batch` takes `{"items": [...]}` with 1 to 100 expenses given as fields (REQ-API-003, no text
lines) and answers 201 with `items`: the saved records in the same order.

- Either all of them are saved or none. One wrong item gives 422, the message names its place from 0
  (`items.1.category: No such category`).
- Equal items are separate records.
