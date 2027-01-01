# Web application

Status: DRAFT, waiting for approval.

English only. Data comes from the JSON API, business rules are REQ-ENTRY, REQ-REPORT and REQ-RECORD.
The visual style is our own: a dark theme with a light blue accent. Name, logo and icons are our own too.

## REQ-UI-001: Sign in

- Without a session every address shows the sign-in screen: email, password and "Sign in".
- "Create account" switches to the sign-up form. There "I have an access token" opens a field for the
  token of the owner (REQ-ACCOUNT-004).
- An error is shown under the fields and the typed values stay. On success the requested page opens.
- The session is kept in the browser until "Sign out". A 401 answer later returns to the sign-in screen.
  Data of the previous account is never shown to the next one.

## REQ-UI-002: Layout

- A sidebar with "Home", "Transactions", "Scheduled", "Budgets", "Categories" and "Account", each with an
  icon; the current page is highlighted.
- "Add expense" is on Home; Transactions has its own form. The `N` key opens the
  window on every page when no field has focus.
- On narrow screens the sidebar becomes a bar at the bottom, icons above the names, and "Account" moves to
  the top. From 320 px wide nothing scrolls sideways.
- In a window the date field is above the category, so that the calendar of the browser, which opens downwards,
  fits on the screen: at least 200 px stay below the field when the page is 660 px high.
- Text stays readable in every state of a control: chosen, hovered, disabled, with an error.

## REQ-UI-003: Add expense

- Fields: amount, category (a list, nothing chosen at first), comment, currency (default VND), date (default today).
- Amount is typed in whole units (`4.50` USD, `50000` VND) and follows REQ-ENTRY-002.
- Everything except the comment is required. Errors appear next to the field and nothing is saved. An error
  disappears when its field is changed.
- After saving, the window closes and the page shows the new record.

## REQ-UI-004: Form on Transactions

- Amount with the symbol of the chosen currency, category, comment, date, currency, "Add to list"
  (REQ-UI-012) and "Save". The page opens with this form and no records.
- The amount follows REQ-UI-013. Every typed character is fully visible, next to the currency symbol.
- Categories are buttons in the order of REQ-CATEGORY-001, 10 at most. "More" unfolds the rest.
- Date is today by default, a click opens the calendar. Currency is VND by default.
- Rules and errors are the same as in REQ-UI-003.
- On success the fields return to their defaults and a message names the saved category and amount.
  On an error the values stay.

## REQ-UI-005: History

- Hidden until "Show history" is pressed; "Hide history" closes it.
- One folded row per day, newest first, with the date and the total per currency. A click shows the
  records of the day with category, comment and amount.
- "Edit" opens a window with the fields of the record, rules of REQ-UI-003. A record without a category
  needs one to be saved.
- A record without a category also has a list to choose one at once.
- Period filter: this week, this month (default), previous month, all time.
- Category filter: all (default), any category or "Uncategorized".
- "Search" looks in comments and category names while typing, inside the chosen period. "Amount" opens the fields "From", "To" and the currency; a wrong
  amount shows an error and is not applied.
- With any of these filters the days are unfolded, totals count only matching records, and a line shows
  their number and sum. "Clear filters" resets them. "Delete today's records" is hidden, because it
  ignores the filters.
- Sorting: newest first (default), oldest, largest, smallest. By amount the records are one list with the
  date in every row, not grouped by day.
- 50 records per page with "Previous" and "Next". A changed filter returns to the first page. The total of
  a day is complete even when the day continues on another page.
- Deleting a record asks for confirmation. "Delete today's records" asks too and names the number.
- A period without records shows "No transactions", with filters "Nothing found" and,
  unless the period is all time, a button "Search all time".

## REQ-UI-006: Home

- A switch "Today", "Week", "Month"; "Today" is chosen when the page opens.
- The total of the chosen period; the daily average for week and month.
- A strip with one segment per category, its length proportional to the sum, and under it the list of
  categories with sum and percent. Six are listed, a button shows the rest.
- Spending by day: the last 7 days (today included) for "Today" and "Week", the whole month for "Month".
  For "Today" and "Week" the date under a bar is day/month (`28/12`), pointing at a day shows its day of the
  week and the sum. For "Month" the title names the month, the days 1, 5, 10, 15, 20, 25 and 30 are marked,
  and pointing at a day shows `Thursday, 24/12` and the sum.
- A click on a day of the chart, not only on its bar, opens the expenses of the day under the chart: category,
  comment and amount, the largest first, and the total equal to the bar. The other bars are dimmed. Another day
  replaces it; a second click on the same day or "✕" closes it. A day without expenses says "No expenses".
  With the keyboard: arrows choose a day, Enter opens and closes it. In a converted chart the original amount
  is under the converted one. Another period or currency closes the day.
- Budgets with the status `warning` or `exceeded` are listed as a notice that leads to Budgets.
- Scheduled payments that are overdue, due today or in 1-3 days are listed as a notice that leads to
  Scheduled.
- A currency switch: "Original" shows each currency separately, or everything converted into one,
  with the rates used.
- Without rates an error message is shown instead of converted numbers.
- A period without expenses shows zero and "No expenses", not an error.

## REQ-UI-008: Categories

- A field "New category" with "Add", the list of own categories and the list of built in ones.
- A new category appears in every form at once.
- An empty or used name shows an error. An own category in use is not removed, the reason is shown.

## REQ-UI-009: Budgets

- One card per budget: name, spent, planned (when there is any) and limit, percent, a bar with the planned part in
  a paler color, and what is left or how much is over. The statuses are also named in words: "Near the limit",
  "Planned payments do not fit", "Over budget".
- "Planned payments: N" of a category unfolds their list: name, day and amount in the currency of the budget. A payment in
  another currency also shows its own amount.
- "Set budget" opens a window: what it is for (only what has no budget yet), monthly limit, currency.
- "Edit" opens the same window for one budget. Deleting asks for confirmation.
- Buttons "Previous month" and "Next month" around the name of the month open the following 12 months
  (REQ-BUDGET-004). The page opens with the current month. "Set budget", "Edit" and "Delete" work for the month on
  the screen; both windows name it and say that the change holds for later months too.
- Without budgets the page says "No budgets yet".
- "Month" and "Board" switch the view, the choice is remembered in the browser. The month on the screen is kept.
- Under the budgets of the month there is a block for every planned payment: color of the category, name, amount in
  the currency of the total limit and its own one, how often.
- "Board" shows three months side by side, under one another on a narrow screen, with what is left of the total limit.
  The arrows turn three months at once, without repeating any. The last page has only the 12th month after the current one. A month without a total limit says so and lets set it.
- "+ Add plan" adds a single payment to its month. The name of a block opens the window of the payment, where it can
  also be deleted. "Paid" is there for the next payment of a schedule in the current month.
- A switch makes a payment take no money (REQ-SCHEDULE-006).
- A block is dragged to another month with a mouse, or with a finger after a short hold. Over an arrow the board turns.
  Escape cancels. "Move" does the same without dragging. While a single payment is over a month, the numbers already
  show the result.
- A repeating payment asks what to move: "This and all following" or "Only this payment". When only the second is
  possible, it is done without a question.

## REQ-UI-010: Scheduled

- One card per payment, the nearest first: name, category, amount, how often, the day of the next payment
  and "Overdue", "Today", "Tomorrow" or "In N days".
- "Paid" saves the expense and "Skip" does not; both show the following payment and a message.
- "Add payment" and "Edit" open a window with the fields of REQ-SCHEDULE-001. Everything is required.
- "Repeats" also has "Once". Such a payment disappears after "Paid" or "Skip".
- Deleting asks for confirmation. Without payments the page says "No scheduled payments".

## REQ-UI-011: Account

- The email of the account and "Sign out".
- With a limit: how much of it is used, a field for an access token and "Remove the limit".
- For the owner: "Create access token" shows a new token once, with "Copy".
- "Export CSV" downloads all records.
- "Import CSV" opens a file and first shows what will happen: how many records are new, how many are already
  saved, unknown categories and lines with errors (10 at most, then their number). "Add N records" saves
  them, "Cancel" does not. With nothing to add there is only "Close".

## REQ-UI-012: Several expenses at once

- On Transactions "Add to list" checks the form by the rules of REQ-UI-003 and puts the expense into the list
  under the form. Nothing is saved yet. Amount, category and comment are cleared, date and currency stay, the
  amount gets the focus.
- The list is shown only when it is not empty: "Not saved yet: N", the total per currency, and for every
  expense the category, comment, date (the year only when it is not the current one) and amount.
- While the list is not empty the form has no "Save", and Enter adds to the list.
- "Edit" moves an expense back to the form. If the form is not empty, its expense takes the free place in the
  list; if that one has errors, they are shown and nothing moves. "Remove" deletes from the list.
- "Save all N" ("Save 1 expense" for one) saves exactly what is in the list (REQ-API-012), not what is in the form.
  On success the list disappears and a message names the number and the total. On an error the message is
  shown and the list stays.
- While saving, the list cannot be changed.
- The list holds 100 expenses at most.
- The list survives a reload and other pages until the tab is closed. It ends with the session: after
  signing in again it is empty.

## REQ-UI-013: Typing an amount

- In every field for an amount (Transactions, the windows of an expense, a payment and a budget, the filter of the
  history) the whole part is split into groups of three by a space while typing: `500 000 000`. A saved
  amount opened for editing looks the same.
- The cursor stays at its digit. Backspace and Delete next to a space remove the digit behind it.
- The spaces are on the screen only and change nothing in REQ-ENTRY-002: `1 234.50` and `1 500k` are read.

## REQ-UI-007: Testability

Interactive elements have a role and an accessible name. Where that is not enough (rows, totals,
charts) there is a `data-testid`.

"Today" in the application comes from the browser clock, in Ho Chi Minh City. A test that fixes the
time sets both the browser clock and the `X-Test-Now` header of the API requests.
