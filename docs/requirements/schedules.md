# Scheduled payments

Status: DRAFT, waiting for approval.

A payment that is known in advance: a repeating one (rent, a subscription, a gym) or a single one (an exam, a trip).
Nothing is paid or saved by itself.

## REQ-SCHEDULE-001: Fields

- Name (1-100 characters), category, amount, currency (VND by default), how often (`once`, `week`,
  `month`, `year`) and the day of the next payment. Rules for values are the same as for an expense.
- The next payment may be in the past: it is overdue at once.
- An own category used by a scheduled payment cannot be removed.

## REQ-SCHEDULE-002: Days

- The day of the first payment sets the rhythm: the same weekday, day of the month or day of the year.
- A month without this day uses its last day, and the next months return to it:
  January 31, February 28, March 31. February 29 becomes February 28 in a common year.
- Changing the day of the next payment starts a new rhythm from it. Changing how often it repeats starts
  a new rhythm from the current next payment. Other changes, or sending the same values, keep the rhythm.

## REQ-SCHEDULE-003: Paying and skipping

- Only the next payment can be paid or skipped, and only once.
- "Paid" saves an expense dated today with the category, amount and currency, the name as the comment,
  and moves the schedule to the following payment.
- "Skip" moves the schedule and saves nothing.
- The day of the following payment does not depend on the day it was paid. Missed payments stay in the
  queue one by one: a payment overdue for three months has to be handled three times.
- A payment may be paid or skipped before its day.
- Removing a schedule keeps the saved expenses. Removing an expense does not move the schedule back.

- A single payment (`once`) is gone after "Paid" or "Skip".

## REQ-SCHEDULE-004: Status

| Status | The next payment is |
|---|---|
| `overdue` | Before today |
| `today` | Today |
| `soon` | In 1-3 days |
| `later` | In 4 days or more |

## REQ-SCHEDULE-005: Moving to another month

- Any payment that is not paid yet can be moved to the current month or to one of the 12 after it.
- The day of the month stays, a shorter month uses its last day. The last day of a month stays the last one. When that day of the current month has passed, the
  payment gets the last day of the month.
- For a repeating payment there are two ways:
  - **only this payment** becomes a single one in the chosen month, the others stay as they are;
  - **this and all following**: nothing is planned between the old and the new month, then it repeats as before.
- The second way also goes back, to a month where no earlier payment of the same schedule is left and the day has not
  passed. So a pause can be undone. It is not possible for a weekly payment backwards, and for a yearly one it works
  only with the next payment and changes its rhythm.

Example: rent of 9 000 000 on the 15th is paid for three months ahead. The January payment moved to March with all
following ones leaves January and February free, then March 15, April 15 and so on.

## REQ-SCHEDULE-006: Not reserving

- One payment can be switched off: it stays in the plan and takes no money from the budgets (REQ-BUDGET-005).
- The other payments of the schedule are not affected. Reminders and "Paid" work as before.
- A moved single payment keeps its switch.
