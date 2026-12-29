# Reports

Status: DRAFT, waiting for approval.

## REQ-REPORT-001: Contents

- A report shows the sum per category with its share in percent, and the total.
- Different currencies are never added together: each has its own block and total.
- A period without expenses says that there are no expenses.
- A single day report also lists the records.

## REQ-REPORT-002: Periods

- Today, or a chosen day.
- Week: from Monday through today.
- Month: the current month, or a chosen one.

## REQ-REPORT-003: Daily average

- Shown for week and month, per currency.
- A current period is divided by the days elapsed, a past month by all of its days.
- Expenses dated in the future are in the total but not in the average.

Example: 2026-12-27, month report, 270 000 VND spent this month: average 10 000 VND (27 days).

## REQ-REPORT-004: Conversion

- A report can be asked in another supported currency. Today's rate is used for display only.
- The rates used are shown.
- If no rate source answers, an error is returned instead of numbers.

# Records

## REQ-RECORD-001: List

The last 20 records, ordered by day.

## REQ-RECORD-002: Deletion

- One record of any day can be deleted by its number.
- All records can be deleted for today only, and only after a confirmation.

## REQ-RECORD-003: Records made before categories

The migration keeps every record. The old free-text category moves to the comment (before the old
note, if any) and the category becomes `other`.

## REQ-RECORD-004: Editing

- Category, amount, currency, comment and day of any record can be changed, one or several at a time.
  Everything else keeps its value.
- The rules for values are the same as for a new record.
- A new currency needs a new amount in the same change: minor units differ between currencies.
