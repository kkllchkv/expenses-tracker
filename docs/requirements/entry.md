# Adding an expense

Status: DRAFT, waiting for approval.

## REQ-ENTRY-001: Line format

`<category> <amount> [currency] [note] [date]`

- The words before the first one that starts like a number name the expense. In lower case, together with
  the note, they become the comment. The category follows REQ-ENTRY-006.
- Without those words or an amount nothing is saved and the help text is returned.

Example: `Coconut Water 76k` saves 76 000 in category `drinks` with the comment `coconut water`.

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

## REQ-ENTRY-006: Categories

Built in: `gifts`, `home`, `entertainment`, `groceries`, `health`, `subscriptions`, `delivery`,
`eating-out`, `transport`, `drinks`. The owner adds own categories to them (REQ-CATEGORY-001).

For a text line the category is chosen in this order:

1. The category of the latest record with the same comment, unless it had none.
2. An own category whose whole name is in the text, in any letter case.
3. A dictionary of keywords, Russian and English (`core/src/categories.ts`). Delivery wins over food.
4. Nothing fits: the record is saved without a category. It is stored as `other` and shown as
   "Uncategorized". Nobody can choose it by hand; a real category can be set later.

The bot names the chosen category in its answer.

## REQ-CATEGORY-001: Own categories

- A name is 1 to 40 characters, trimmed. A name already in use, built in ones included, is rejected in
  any letter case.
- An own category can be removed only while no record or scheduled payment uses it. Built in ones cannot be removed.
- Order everywhere: own categories first, newest first, then the built in ones.
