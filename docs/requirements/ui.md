# Web application

Status: DRAFT, waiting for approval.

English only. Data comes from the JSON API, business rules are REQ-ENTRY, REQ-REPORT and REQ-RECORD.
Visual style is inspired by Spendee; name, logo and icons are our own.

## REQ-UI-001: Sign in

- Without a saved token every address shows the sign-in screen with one field, "Access token".
- A wrong token shows an error and stays on the screen. A valid one opens the requested page.
- The token is kept in the browser until "Sign out". A 401 answer later returns to the sign-in screen.

## REQ-UI-002: Layout

- A sidebar with "Home", "Transactions" and "Sign out"; the current page is highlighted.
- "Add expense" is on every page, also opened by the `N` key when no field has focus.
- On narrow screens the sidebar becomes a bar at the bottom.

## REQ-UI-003: Add expense

- Fields: amount, category, currency (default VND), date (default today), note.
- Amount is typed in whole units (`4.50` USD, `50000` VND) and follows REQ-ENTRY-002.
- Amount and category are required. Errors appear next to the field and nothing is saved.
- After saving, the window closes and the page shows the new record.

## REQ-UI-004: Quick add

- On Transactions a row with "Category", "Amount", currency and "Date" adds an expense without opening a window.
- Date is today by default, a click opens the calendar. Currency is VND by default.
- Amount and category rules and errors are the same as in REQ-UI-003.
- On success the fields return to their defaults. On an error the values stay.

## REQ-UI-005: Transactions

- Records grouped by day, newest day first, with category, note and amount.
- Period filter: this week, this month (default), previous month, all time.
- Deleting a record asks for confirmation. "Delete today's records" asks too and names the number.
- A period without records shows "No transactions".

## REQ-UI-006: Home

- Totals for today, this week and this month; daily average for week and month.
- Spending by day of the current month (chart) and by category (chart with sums and percent).
- A currency switch: "Original" shows each currency separately, or everything converted into one,
  with the rates used.
- Without rates an error message is shown instead of converted numbers.
- A period without expenses shows zero, not an error.

## REQ-UI-007: Testability

Interactive elements have a role and an accessible name. Where that is not enough (rows, totals,
charts) there is a `data-testid`.

"Today" in the application comes from the browser clock, in Ho Chi Minh City. A test that fixes the
time sets both the browser clock and the `X-Test-Now` header of the API requests.
