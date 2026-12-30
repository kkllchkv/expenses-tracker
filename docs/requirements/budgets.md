# Budgets

Status: DRAFT, waiting for approval.

## REQ-BUDGET-001: Limits

- A budget is a monthly limit for one category or for all expenses together (`total`).
- One budget per category and one `total` at most in a month: saving again for the same month replaces the limit
  and the currency.
- The limit is a positive integer in minor units, in any supported currency, VND by default.
- It repeats every calendar month until the next change (REQ-BUDGET-004) or until removed. "Uncategorized" cannot have a budget; its records count
  in `total` only.
- Removing an own category removes its budget in every month.

## REQ-BUDGET-002: Spending

- All records dated in the month of the budget count, days that have not come yet included.
- Records in other currencies are converted into the currency of the budget with today's rate. The sum is
  rounded once, after adding up.
- If a needed rate is not available, an error is returned instead of numbers.

## REQ-BUDGET-003: Status

| Status | When |
|---|---|
| `ok` | Less than 80% of the limit is used |
| `warning` | From 80% to 100%, both included |
| `short` | More than the limit is used, but not spent yet: the planned payments do not fit |
| `exceeded` | More than the limit is spent |

- Used is the spending together with the planned payments (REQ-BUDGET-005).
- `remaining` is the limit minus what is used, negative when it does not fit.
- `percent` is the used part of the limit, rounded down, so 79.9% is shown as 79. It can be over 100.

## REQ-BUDGET-004: Limits of the following months

- A limit can be set for the current month and for each of the 12 months after it. Past months cannot be changed.
- It works from its month until the next month with a limit of its own. The months before it keep theirs.
- Removing a budget works from the chosen month on, the limits set for later months included. The months before
  it keep theirs.

Example: the limit is 13 000 000 in December, 15 000 000 is set for January and 12 000 000 for March. February has
15 000 000, April and later months 12 000 000.

## REQ-BUDGET-005: Planned payments

- Scheduled payments that are not paid yet take their part of the budget in advance (`planned`), apart from `spent`.
- They count by the rules of records: in `total` and in the budget of their category, converted into the currency of
  each budget with today's rate. The currency of a payment never decides whether it counts.
- A payment belongs to the month of its day, every repetition apart: a weekly one counts 4 or 5 times. Overdue
  payments of earlier months belong to the current month, because that is where they will be paid.
- "Paid" turns a planned payment into spending, "Skip" removes it from the budget. A payment that is switched off
  (REQ-SCHEDULE-006) does not count.

Example: the limit is 13 000 000 VND, 5 000 000 is spent, rent 7 000 000 VND and a subscription 1 000 RUB are not
paid. With 1 RUB = 300 VND 7 300 000 is planned, 700 000 is left, the status is `warning`.
