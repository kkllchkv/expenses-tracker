# CSV export and import

Status: DRAFT, waiting for approval.

## REQ-CSV-001: Export

- All records of the account, the oldest first: `date`, `amount`, `currency`, `category`, `comment`.
- UTF-8 with a byte order mark, so Excel shows Russian letters. The separator is a comma.
- The amount is in whole units: `50000` for VND, `4.50` for USD. The category is its name.
- A comment that starts with `=`, `+`, `-` or `@` gets a leading apostrophe, so a spreadsheet does not run it
  as a formula. Import takes the apostrophe away.
- Importing an exported file into an empty account with the same own categories gives the same records.

## REQ-CSV-002: File to import

- The first line names the columns, in any order and letter case. `date` and `amount` are required;
  `currency`, `category` and `comment` (or `note`) are optional. Other columns are ignored.
- The separator is a comma, a semicolon or a tab. Values may be in quotes. Empty lines are skipped.
- Dates: `2026-12-31` or `31.12.2026`. Amounts follow REQ-ENTRY-002. Without a currency it is VND.
- A category is found by its English or Russian name in any letter case, own ones included. An unknown name
  becomes "Uncategorized" and is reported. An empty one is chosen by the comment, as in REQ-ENTRY-006.
- At most 1 MB and 500 lines with records at a time.

## REQ-CSV-003: Import

- Lines with errors are reported with their number and skipped, the others are added.
- A line is a duplicate when the account already has a record with the same date, amount, currency and
  comment. The category does not matter, so a record whose category was changed later is still recognized.
- Equal lines are counted: a file with three equal lines, one of which is already saved, adds two.
- The file can be checked first: the same answer, nothing is saved.
