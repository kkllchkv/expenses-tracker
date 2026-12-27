# Expenses tracker

A personal expense tracker. Today it is a Telegram bot on Cloudflare Workers with D1; a web
application with a JSON API is next.

```text
core/               pure logic: parsing, money, dates, reports, exchange rates
bot/                Telegram bot: commands, SQL, message formatting
docs/requirements/  expected behavior, referenced by tests as REQ-...
```

Money is stored as integers: dong as is, other currencies in hundredths. "Today" is the day in
Ho Chi Minh City.

## Tests

Node 22.18 or newer, no dependencies to install.

```bash
npm test
```

## Deploy

```bash
cd bot && npx wrangler deploy
```

Exchange rates: [Frankfurter](https://frankfurter.dev), with
[ExchangeRate-API](https://www.exchangerate-api.com) as a backup.
