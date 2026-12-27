# Expenses tracker

A personal expense tracker. Today it is a Telegram bot on Cloudflare Workers with D1; a web
application with a JSON API is next.

```text
core/               pure logic: parsing, money, dates, reports, exchange rates
db/                 SQL queries shared by the bot and the API
api/                JSON API (Hono), described by /api/openapi.json
web/                web application (React), inspired by Spendee
bot/                Telegram bot: commands and message formatting
migrations/         database schema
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

Open http://localhost:5173 and sign in with `local-test-token`.

## Deploy

Apply new migrations to the production database first (back it up before that):

```bash
cd api && npx wrangler d1 export expenses --remote --output=../backup.sql
```

```bash
cd api && npx wrangler d1 migrations apply expenses --remote
```

Then deploy. The API also needs a secret, set once with `npx wrangler secret put API_TOKEN`.

```bash
cd bot && npx wrangler deploy
```

```bash
cd api && npx wrangler deploy --env=""
```

Exchange rates: [Frankfurter](https://frankfurter.dev), with
[ExchangeRate-API](https://www.exchangerate-api.com) as a backup.
