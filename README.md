# Expenses tracker

An expense tracker: a web application with accounts and a JSON API.
Runs on Cloudflare Workers with D1.

```text
core/               pure logic: parsing, money, dates, reports, exchange rates
db/                 SQL queries
api/                JSON API (Hono), described by /api/openapi.json
web/                web application (React)
migrations/         database schema
docs/REQUIREMENTS.md  business and technical requirements in one file, for writing automated tests
docs/requirements/  expected behavior, referenced by tests as REQ-...
```

Money is stored as integers: dong as is, other currencies in hundredths. "Today" is the day in
Ho Chi Minh City.

## Tests

Node 22.18 or newer.

```bash
npm install
npm test
npm run typecheck
```

## Run the API locally

```bash
npm run api:dev
```

It starts a test environment on http://localhost:8787 with its own local database, the token
`local-test-token` and the helpers from REQ-API-006.

## Run the web application locally

Start the API, then in a second terminal:

```bash
npm run web:dev
```

Open http://localhost:5173 and create an account. To see the data of the owner, choose "I have an access
token" there and enter `local-test-token`.

## Deploy

The web application and the API are one worker, `expenses-api`.

First back up the database and apply new migrations:

```bash
cd api && npx wrangler d1 export expenses --remote --env="" --output=../backup.sql
```

```bash
cd api && npx wrangler d1 migrations apply expenses --remote --env=""
```

Migration `0003` turns categories into a fixed list and moves the old free text into the comment, so
deploy the application right after it.

Then deploy the application (from the project root). A change without new migrations needs only this step:

```bash
npm run app:deploy
```

Once, before the first deploy with accounts, set two secrets. Use long random values, `openssl rand -hex 32`
makes them. `PASSWORD_PEPPER` is mixed into password hashes: keep a copy, because without the same value
nobody can sign in with a password.

```bash
cd api && npx wrangler secret put API_TOKEN --env=""
```

```bash
cd api && npx wrangler secret put PASSWORD_PEPPER --env=""
```

Then open the application, choose "Create account", "I have an access token", and enter `API_TOKEN`: this
account gets everything saved before accounts and becomes the owner. Never give `API_TOKEN` to anybody.
There can be 5 other accounts, with 10 records each. In "Account" the owner makes one-time tokens that take the limit off
or let one more person in. `SIGN_UP = "closed"` in
`api/wrangler.toml` stops new accounts.

Exchange rates: [Frankfurter](https://frankfurter.dev), with
[ExchangeRate-API](https://www.exchangerate-api.com) as a backup.
