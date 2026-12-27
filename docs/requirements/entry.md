# Adding an expense

Status: DRAFT, waiting for approval.

## REQ-ENTRY-001: Line format

`<category> <amount> [currency] [note] [date]`

- The category is every word before the first one that starts like a number. It is stored in lower case.
- Without a category or an amount nothing is saved and the help text is returned.

Example: `Coconut Water 76k` saves 76 000 in category `coconut water`.

## REQ-ENTRY-002: Amounts

- `500000`, `500_000`, `500 000`, `500.000`, `500,000` and `500k` / `500к` all mean 500 000.
- `1млн` means 1 000 000, `1,5 млн` means 1 500 000.
- `1.500` is one thousand five hundred. Dong have no fractions, so `1.5` in dong is rejected.
- Zero is rejected.
- An amount followed directly by letters or more digits is rejected and never shortened:
  `50.000đ`, `500_000x`, `1.5x`.

## REQ-ENTRY-003: Currency

- Supported: VND (default), RUB, USD, EUR, THB.
- Written after the amount as a word (`300 руб`, `10 евро`) or as a symbol (`5$`, `$5`).
- No conversion on entry: the record keeps its own currency.
- Changing the default currency does not change existing records.

## REQ-ENTRY-004: Date

- Without a date the expense belongs to today in Ho Chi Minh City.
- A date `YYYY-MM-DD` anywhere after the amount sets the day. Past and future days are allowed.
- A date that does not exist (`2026-02-30`, `2026-1-5`) saves nothing and returns an error.

## REQ-ENTRY-005: No duplicates

The same Telegram update delivered twice creates one record.
