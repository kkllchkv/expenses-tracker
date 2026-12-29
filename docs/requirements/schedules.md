# Scheduled payments

Status: DRAFT, waiting for approval.

A reminder about a payment that repeats: rent, a subscription, a gym. Nothing is paid or saved by itself.

## REQ-SCHEDULE-001: Fields

- Name (1-100 characters), category, amount, currency (VND by default), how often (`week`, `month`,
  `year`) and the day of the next payment. Rules for values are the same as for an expense.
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

## REQ-SCHEDULE-004: Status

| Status | The next payment is |
|---|---|
| `overdue` | Before today |
| `today` | Today |
| `soon` | In 1-3 days |
| `later` | In 4 days or more |
