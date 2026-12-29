# JSON API

Status: DRAFT, waiting for approval.

Business rules are the same as for the bot (REQ-ENTRY, REQ-REPORT, REQ-RECORD). The exact request
and response shapes are in the OpenAPI document at `GET /api/openapi.json`.

Money is an integer in minor units: dong for VND, hundredths for other currencies.

## REQ-API-001: Access

- Every `/api/*` request except `/api/health` and `/api/openapi.json` needs `Authorization: Bearer <token>`.
- A missing or wrong token gives 401. If the server has no token configured, everything gives 401.

## REQ-API-002: Errors

Every error is `{"error": {"code": "...", "message": "..."}}`.

| Status | Code | When |
|---|---|---|
| 400 | `bad_request` | The body is not valid JSON |
| 401 | `unauthorized` | No valid token |
| 404 | `not_found` | Unknown address or record |
| 422 | `validation_error` | Wrong or unknown field, wrong type, date that does not exist |
| 422 | `invalid_format`, `invalid_date` | The text line cannot be read |
| 503 | `rates_unavailable` | No exchange rate source answers |

## REQ-API-003: Adding an expense

`POST /api/expenses` takes either a text line (`{"text": "coffee 50k"}`, rules of REQ-ENTRY) or fields
(`category`, `amount` in minor units, optional `currency`, `note`, `day`). It answers 201 with the record.

- With fields, `category` is required and is one of the ids of REQ-ENTRY-006. `note` is the comment.
- With a text line the category is chosen by REQ-ENTRY-006.
- Amount is a positive integer.
- Without `day` the expense belongs to today; without `currency` the default currency is used.

## REQ-API-004: Records

- `GET /api/expenses` lists newest first. Optional `from`, `to` (inclusive) and `limit` (1-500, default 50).
- `GET /api/expenses/{id}` returns one record, `DELETE /api/expenses/{id}` removes it (204).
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

- `POST /test/reset` removes all records (204).
- `POST /test/expenses` saves a record from exact fields, `day` and `currency` included (201).
- Header `X-Test-Now: 2026-12-27T12:00:00+07:00` sets the current time of the request.
- Exchange rates are fixed, never live. Per 1 RUB: VND 315, USD 0.012, EUR 0.011, THB 0.39.
- Header `X-Test-Rates: down` makes the rate sources unavailable.
- Test mode uses its own database and needs the same token check.
