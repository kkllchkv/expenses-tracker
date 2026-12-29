# Budgets

Status: DRAFT, waiting for approval.

## REQ-BUDGET-001: Limits

- A budget is a monthly limit for one category or for all expenses together (`total`).
- One budget per category and one `total` at most: saving again replaces the limit and the currency.
- The limit is a positive integer in minor units, in any supported currency, VND by default.
- It repeats every calendar month until removed. "Uncategorized" cannot have a budget; its records count
  in `total` only.
- Removing an own category removes its budget.

## REQ-BUDGET-002: Spending

- All records dated in the current month count, days that have not come yet included.
- Records in other currencies are converted into the currency of the budget with today's rate. The sum is
  rounded once, after adding up.
- If a needed rate is not available, an error is returned instead of numbers.

## REQ-BUDGET-003: Status

| Status | When |
|---|---|
| `ok` | Less than 80% of the limit is spent |
| `warning` | From 80% to 100%, both included |
| `exceeded` | More than the limit is spent |

- `remaining` is the limit minus the spending, negative when exceeded.
- `percent` is rounded down, so 79.9% is shown as 79. It can be over 100.
