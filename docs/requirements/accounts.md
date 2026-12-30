# Accounts

Status: DRAFT, waiting for approval.

## REQ-ACCOUNT-001: Sign up

- An account is an email and a password. Letter case and spaces around the email are ignored.
- The password has 8-128 characters, any of them allowed.
- One account per email. After signing up the person is signed in.
- Signing up can be closed for everybody in the settings of the server.
- Emails are not verified and there is no password recovery yet.

## REQ-ACCOUNT-002: Sign in

- A wrong password and an unknown email give the same answer.
- After 5 failed attempts for one email from one address, signing in is refused for 15 minutes from the
  first of them, with the right password too. A successful sign-in clears the counter.
- A session lives for 30 days. Every sign-in makes its own session; signing out ends only this one.
- From one address an account can be asked for 10 times an hour, refused requests included.

## REQ-ACCOUNT-003: Own data only

- Records, categories, budgets, scheduled payments and reports belong to one account. Others can neither
  see nor change them, and get the same answer as for data that does not exist.
- Two accounts may use the same name for an own category.

## REQ-ACCOUNT-004: The owner

- Records made before accounts belong to the owner.
- The access token of the server (`API_TOKEN`) gives access as the owner.
- The owner gets an email and a password by signing up once with the access token. It works while the owner
  has no email, even when signing up is closed.

## REQ-ACCOUNT-005: Storage

- Passwords are stored as salted hashes mixed with a secret that is not in the database.
- Session tokens are stored as hashes.
- Access tokens (REQ-ACCOUNT-006) are stored as hashes, so a token is shown only once.

## REQ-ACCOUNT-006: Limit and access tokens

- An account can have at most 10 records, 10 scheduled payments and 10 own categories at a time. Everything else
  works without limits. Deleting makes room again.
- Adding more is refused as a whole: neither a list nor a CSV file is saved in part. What an account had before the
  limit stays and can be changed and deleted.
- "Paid" saves a record, so it needs room for one. Moving one payment out of a
  repeating schedule makes a new scheduled payment, which needs room too.
- The owner has no limit. Another account loses its limit with an access token.
- Only the owner can make access tokens. A token works once, for one account, and does not expire. It gives no access
  to the data of the owner: it is not the access token of the server.
- It can be entered while signing up, even when signing up is closed or full, or later.
- There can be at most 5 accounts with the limit. The owner and accounts with a token do not count, so giving a token
  to one of the 5 makes room for another. When there is no room, signing up needs a token.
