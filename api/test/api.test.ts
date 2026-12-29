import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { createDatabase } from "../../db/src/testing/d1.ts";
import app from "../src/index.ts";

const NOW = "2026-12-27T12:00:00+07:00"; // Sunday

let env: any;
beforeEach(() => {
  env = { DB: createDatabase(), API_TOKEN: "secret", TEST_MODE: "true", DEFAULT_CURRENCY: "VND" };
});

interface Options {
  body?: unknown;
  raw?: string;
  token?: string | null;
  headers?: Record<string, string>;
}

async function call(method: string, path: string, options: Options = {}) {
  const { body, raw, token = "secret", headers = {} } = options;
  const response = await app.request(
    path,
    {
      method,
      headers: {
        "Content-Type": "application/json",
        "X-Test-Now": NOW,
        ...(token === null ? {} : { Authorization: `Bearer ${token}` }),
        ...headers,
      },
      body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
    },
    env,
  );
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

const add = (body: unknown) => call("POST", "/api/expenses", { body });
const seed = (body: unknown) => call("POST", "/test/expenses", { body });

describe("REQ-API-001 access", () => {
  for (const [name, token] of [["no", null], ["a wrong", "nope"]] as const) {
    it(`rejects ${name} token`, async () => {
      const response = await call("GET", "/api/expenses", { token });
      assert.equal(response.status, 401);
      assert.equal(response.body.error.code, "unauthorized");
    });
  }

  it("rejects everything when no token is configured", async () => {
    env.API_TOKEN = undefined;
    assert.equal((await call("GET", "/api/expenses", { token: "" })).status, 401);
    assert.equal((await call("POST", "/test/reset")).status, 401);
  });

  it("leaves health and the OpenAPI document open", async () => {
    assert.equal((await call("GET", "/api/health", { token: null })).status, 200);
    const document = await call("GET", "/api/openapi.json", { token: null });
    assert.ok(document.body.paths["/api/expenses"]);
    assert.ok(document.body.paths["/api/reports/month"]);
    assert.equal(document.body.paths["/test/reset"], undefined);
  });
});

describe("REQ-API-002 errors", () => {
  it("reports broken JSON", async () => {
    const response = await call("POST", "/api/expenses", { raw: "{oops" });
    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, "bad_request");
  });

  it("reports an unknown address", async () => {
    const response = await call("GET", "/api/nothing");
    assert.equal(response.status, 404);
    assert.equal(response.body.error.code, "not_found");
  });
});

describe("REQ-API-003 adding", () => {
  it("adds from a text line", async () => {
    const response = await add({ text: "Coffee 50k morning" });
    assert.equal(response.status, 201);
    assert.deepEqual(response.body, {
      id: 1, day: "2026-12-27", amount: 50_000, currency: "VND", category: "drinks", note: "coffee morning",
    });
  });

  it("adds from fields", async () => {
    const response = await add({ category: "transport", note: "Grab", amount: 450, currency: "USD", day: "2026-12-19" });
    assert.equal(response.status, 201);
    assert.deepEqual(response.body, {
      id: 1, day: "2026-12-19", amount: 450, currency: "USD", category: "transport", note: "Grab",
    });
  });

  it("does not treat two API records as duplicates", async () => {
    await add({ text: "coffee 50k" });
    assert.equal((await add({ text: "coffee 50k" })).body.id, 2);
  });

  const invalid: [string, unknown, string][] = [
    ["a line without an amount", { text: "coffee" }, "invalid_format"],
    ["a shortened amount", { text: "coffee 50.000đ" }, "invalid_format"],
    ["a date that does not exist", { text: "coffee 50k 2026-02-30" }, "invalid_date"],
    ["a zero amount", { category: "drinks", amount: 0 }, "validation_error"],
    ["a fractional amount", { category: "drinks", amount: 1.5 }, "validation_error"],
    ["an amount as a string", { category: "drinks", amount: "100" }, "validation_error"],
    ["an empty category", { category: "  ", amount: 1 }, "validation_error"],
    ["no category by hand", { category: "other", amount: 1 }, "validation_error"],
    ["a category outside the list", { category: "taxi", amount: 1 }, "validation_error"],
    ["an unknown currency", { category: "drinks", amount: 1, currency: "GBP" }, "validation_error"],
    ["an unknown field", { category: "drinks", amount: 1, tag: "a" }, "validation_error"],
    ["a wrong day", { category: "drinks", amount: 1, day: "2026-02-30" }, "validation_error"],
    ["an empty body", {}, "validation_error"],
  ];
  for (const [name, body, code] of invalid) {
    it(`rejects ${name} and saves nothing`, async () => {
      const response = await add(body);
      assert.equal(response.status, 422);
      assert.equal(response.body.error.code, code);
      assert.deepEqual((await call("GET", "/api/expenses")).body.items, []);
    });
  }
});

describe("REQ-API-004 records", () => {
  beforeEach(async () => {
    await seed({ category: "other", note: "a", amount: 1, day: "2026-12-19" });
    await seed({ category: "other", note: "b", amount: 2, day: "2026-12-27" });
    await seed({ category: "other", note: "c", amount: 3, day: "2026-12-20" });
  });

  const notes = async (query = "") =>
    (await call("GET", `/api/expenses${query}`)).body.items.map((item: any) => item.note);

  it("lists newest first with filters", async () => {
    assert.deepEqual(await notes(), ["b", "c", "a"]);
    assert.deepEqual(await notes("?from=2026-12-20&to=2026-12-27"), ["b", "c"]);
    assert.deepEqual(await notes("?limit=1"), ["b"]);
  });

  it("filters by category together with dates", async () => {
    await seed({ category: "drinks", note: "d", amount: 4, day: "2026-12-20" });
    assert.deepEqual(await notes("?category=drinks"), ["d"]);
    assert.deepEqual(await notes("?category=other&from=2026-12-20"), ["b", "c"]);
    assert.deepEqual(await notes("?category=nope"), []);
  });

  it("rejects a wrong limit", async () => {
    for (const limit of ["0", "501", "abc"]) {
      assert.equal((await call("GET", `/api/expenses?limit=${limit}`)).status, 422);
    }
  });

  describe("search", () => {
    const find = async (query: string) => (await call("GET", `/api/expenses?${query}`)).body;
    beforeEach(async () => {
      await seed({ category: "transport", note: "Такси до ДОМА", amount: 120_000, day: "2026-12-20" });
      await seed({ category: "transport", note: "Taxi 100% off_peak", amount: 100_000, day: "2026-12-21" });
      await seed({ category: "gifts", note: "taxi", amount: 1_500, currency: "USD", day: "2026-12-21" });
    });

    for (const [q, expected] of [
      ["такси", ["Такси до ДОМА"]],
      ["ТАКСИ ДО дома", ["Такси до ДОМА"]],
      ["TAXI", ["taxi", "Taxi 100% off_peak"]],
      ["0% o", ["Taxi 100% off_peak"]],
      ["%", ["Taxi 100% off_peak"]],
      ["_", ["Taxi 100% off_peak"]],
      ["'", []],
    ] as [string, string[]][]) {
      it(`finds "${q}" in comments`, async () => {
        assert.deepEqual(await notes(`?q=${encodeURIComponent(q)}`), expected);
      });
    }

    it("finds by the category name too, own and missing ones included", async () => {
      await call("POST", "/api/categories", { body: { name: "Кот Барсик" } });
      await seed({ category: "custom-1", note: "food", amount: 5, day: "2026-12-22" });
      assert.deepEqual(await notes("?q=TRANSP"), ["Taxi 100% off_peak", "Такси до ДОМА"]);
      assert.deepEqual(await notes(`?q=${encodeURIComponent("барсик")}`), ["food"]);
      assert.deepEqual(await notes("?q=uncateg"), ["b", "c", "a"]);
      assert.deepEqual(await notes("?q=transport&currency=VND&min=110000"), ["Такси до ДОМА"]);
      assert.equal((await find("q=transport")).total, 2);
    });

    it("filters by amount inside one currency, borders included", async () => {
      const amounts = async (query: string) => (await find(query)).items.map((item: any) => item.amount);
      assert.deepEqual(await amounts("currency=VND&min=100000"), [100_000, 120_000]);
      assert.deepEqual(await amounts("currency=VND&min=3&max=100000"), [100_000, 3]);
      assert.deepEqual(await amounts("currency=USD"), [1_500]);
      assert.deepEqual(await amounts("currency=VND&min=100001&q=taxi"), []);
    });

    it("sorts", async () => {
      const ids = async (sort: string) => (await find(`sort=${sort}`)).items.map((item: any) => item.id);
      await seed({ category: "gifts", amount: 100_000, day: "2026-12-01" }); // id 7, equal to id 5
      assert.deepEqual(await ids("newest"), [2, 6, 5, 4, 3, 1, 7]);
      assert.deepEqual(await ids("oldest"), [7, 1, 3, 4, 5, 6, 2]);
      assert.deepEqual(await ids("largest"), [4, 5, 7, 3, 2, 1, 6]);
      assert.deepEqual(await ids("smallest"), [1, 2, 3, 5, 7, 4, 6]);
    });

    it("gives pages with totals of everything found", async () => {
      const first = await find("limit=4");
      assert.deepEqual(first.items.map((item: any) => item.id), [2, 6, 5, 4]);
      const sums = [{ currency: "VND", total: 220_006 }, { currency: "USD", total: 1_500 }];
      assert.deepEqual([first.page, first.limit, first.total, first.sums], [1, 4, 6, sums]);
      const second = await find("limit=4&page=2");
      assert.deepEqual(second.items.map((item: any) => item.id), [3, 1]);
      // December 20 is on both pages, its total is the same.
      const cut = { day: "2026-12-20", sums: [{ currency: "VND", total: 120_003 }] };
      assert.deepEqual(first.days.at(-1), cut);
      assert.deepEqual(second.days, [cut, { day: "2026-12-19", sums: [{ currency: "VND", total: 1 }] }]);
      const beyond = await find("limit=4&page=3");
      assert.deepEqual([beyond.items, beyond.days, beyond.total, beyond.sums], [[], [], 6, sums]);
    });

    it("counts only what the filters let through", async () => {
      const { total, sums, days } = await find("q=такси");
      assert.deepEqual([total, sums], [1, [{ currency: "VND", total: 120_000 }]]);
      assert.deepEqual(days, [{ day: "2026-12-20", sums }]);
    });

    for (const query of [
      "min=5", "max=5", "currency=VND&min=5&max=4", "currency=VND&min=1.5", "currency=GBP", "sort=price", "page=0", "q=", "q=%20",
    ]) {
      it(`rejects ?${query}`, async () => {
        assert.equal((await call("GET", `/api/expenses?${query}`)).status, 422);
      });
    }
  });

  it("reads and deletes one record", async () => {
    assert.equal((await call("GET", "/api/expenses/1")).body.note, "a");
    assert.equal((await call("DELETE", "/api/expenses/1")).status, 204);
    assert.equal((await call("GET", "/api/expenses/1")).status, 404);
    assert.equal((await call("DELETE", "/api/expenses/1")).status, 404);
  });

  const edit = (body: unknown, id = 1) => call("PATCH", `/api/expenses/${id}`, { body });

  it("REQ-RECORD-004 changes only the given fields", async () => {
    const before = (await call("GET", "/api/expenses/1")).body;
    const changed = await edit({ category: "drinks" });
    assert.equal(changed.status, 200);
    assert.deepEqual(changed.body, { ...before, category: "drinks" });
    const all = { category: "home", amount: 450, currency: "USD", note: "", day: "2026-12-01" };
    assert.deepEqual((await edit(all)).body, { id: 1, ...all });
    assert.deepEqual((await call("GET", "/api/expenses/1")).body, { id: 1, ...all });
    assert.equal((await call("GET", "/api/expenses/2")).body.note, "b");
  });

  for (const [name, body] of [
    ["an empty body", {}],
    ["no category by hand", { category: "other" }],
    ["an unknown category", { category: "nope" }],
    ["a zero amount", { amount: 0 }],
    ["a currency without an amount", { currency: "USD" }],
    ["a wrong day", { day: "2026-02-30" }],
    ["an unknown field", { id: 5 }],
  ] as [string, object][]) {
    it(`REQ-RECORD-004 rejects ${name}`, async () => {
      const response = await edit(body);
      assert.equal(response.status, 422);
      assert.equal(response.body.error.code, "validation_error");
      assert.deepEqual((await call("GET", "/api/expenses/1")).body.note, "a");
    });
  }

  it("REQ-RECORD-004 answers 404 for a missing record", async () => {
    assert.equal((await edit({ amount: 5 }, 99)).status, 404);
  });

  it("clears today only", async () => {
    assert.deepEqual((await call("DELETE", "/api/expenses/today")).body, { deleted: 1 });
    assert.deepEqual(await notes(), ["c", "a"]);
  });
});

describe("REQ-API-005 reports", () => {
  beforeEach(async () => {
    await seed({ category: "transport", amount: 189_000, day: "2026-12-27" });
    await seed({ category: "drinks", amount: 63_000, day: "2026-12-21" });
    await seed({ category: "gifts", amount: 18_000, day: "2026-12-20" });
    await seed({ category: "home", amount: 7_000, day: "2026-12-30" });
  });

  it("reports a day with its records", async () => {
    const { body } = await call("GET", "/api/reports/day");
    assert.equal(body.from, "2026-12-27");
    assert.equal(body.records.length, 1);
    assert.deepEqual(body.groups, [
      { currency: "VND", total: 189_000, averagePerDay: null, categories: [{ category: "transport", total: 189_000, share: 100 }] },
    ]);
  });

  it("reports the week from Monday", async () => {
    const { body } = await call("GET", "/api/reports/week");
    assert.equal(body.from, "2026-12-21");
    assert.equal(body.to, "2026-12-27");
    assert.equal(body.groups[0].total, 252_000);
    assert.equal(body.groups[0].averagePerDay, 36_000);
  });

  it("counts future expenses in the total but not in the average", async () => {
    const { body } = await call("GET", "/api/reports/month");
    assert.equal(body.groups[0].total, 277_000);
    assert.equal(body.groups[0].averagePerDay, 10_000); // 270 000 / 27
  });

  it("converts with the fixed test rates", async () => {
    const { body } = await call("GET", "/api/reports/day?currency=RUB");
    assert.equal(body.groups[0].currency, "RUB");
    assert.equal(body.groups[0].total, 60_000); // 189 000 / 315 = 600 RUB
    assert.equal(body.rates[0].from, "VND");
    assert.equal(body.rates[0].to, "RUB");
  });

  it("answers 503 without rates", async () => {
    const response = await call("GET", "/api/reports/day?currency=RUB", { headers: { "X-Test-Rates": "down" } });
    assert.equal(response.status, 503);
    assert.equal(response.body.error.code, "rates_unavailable");
  });

  it("gives an empty report for an empty period", async () => {
    const { status, body } = await call("GET", "/api/reports/month?month=2026-10");
    assert.equal(status, 200);
    assert.deepEqual(body.groups, []);
  });

  for (const path of ["day?date=2026-02-30", "month?month=2026-13", "week?currency=GBP"]) {
    it(`rejects ${path}`, async () => {
      assert.equal((await call("GET", `/api/reports/${path}`)).status, 422);
    });
  }
});

describe("REQ-API-007 categories", () => {
  const create = (name: unknown) => call("POST", "/api/categories", { body: { name } });
  const list = async () => (await call("GET", "/api/categories")).body.items;

  it("adds a category that expenses can use", async () => {
    const response = await create("  Cat ");
    assert.equal(response.status, 201);
    assert.deepEqual(response.body, { id: "custom-1", name: "Cat", custom: true });
    assert.deepEqual((await list())[0], response.body);
    assert.equal((await list()).length, 11);
    assert.equal((await add({ category: "custom-1", amount: 1 })).status, 201);
  });

  it("rejects a used, empty or long name", async () => {
    const used = await create("drinks");
    assert.equal(used.status, 409);
    assert.equal(used.body.error.code, "duplicate_category");
    for (const name of ["  ", "x".repeat(41), 5]) assert.equal((await create(name)).status, 422);
  });

  it("removes an unused own category only", async () => {
    await create("Cat");
    await add({ category: "custom-1", amount: 1 });
    const used = await call("DELETE", "/api/categories/custom-1");
    assert.equal(used.status, 409);
    assert.equal(used.body.error.code, "category_in_use");
    await call("DELETE", "/api/expenses/1");
    assert.equal((await call("DELETE", "/api/categories/custom-1")).status, 204);
    assert.equal((await call("DELETE", "/api/categories/drinks")).status, 404);
  });

  it("is cleared by the test reset", async () => {
    await create("Cat");
    await call("POST", "/test/reset");
    assert.equal((await list()).length, 10);
  });
});

describe("REQ-API-008 budgets", () => {
  const save = (category: string, body: unknown) => call("PUT", `/api/budgets/${category}`, { body });
  const list = async (headers = {}) => (await call("GET", "/api/budgets", { headers })).body;

  it("counts the current month only", async () => {
    await seed({ category: "drinks", amount: 800, day: "2026-12-01" });
    await seed({ category: "drinks", amount: 100, day: "2026-12-31" });
    await seed({ category: "drinks", amount: 5_000, day: "2026-11-30" });
    await seed({ category: "other", amount: 50, day: "2026-12-05" });
    assert.deepEqual((await save("drinks", { amount: 1000 })).body, { category: "drinks", amount: 1000, currency: "VND" });
    await save("total", { amount: 900 });
    assert.deepEqual(await list(), {
      month: "2026-12",
      items: [
        { category: "total", amount: 900, currency: "VND", spent: 950, remaining: -50, percent: 105, status: "exceeded" },
        { category: "drinks", amount: 1000, currency: "VND", spent: 900, remaining: 100, percent: 90, status: "warning" },
      ],
      rates: [],
    });
    const january = await list({ "X-Test-Now": "2027-01-01T00:00:00+07:00" });
    assert.equal(january.month, "2027-01");
    assert.deepEqual(january.items.map((item: any) => [item.spent, item.status]), [[0, "ok"], [0, "ok"]]);
  });

  it("converts other currencies with the rates it shows", async () => {
    await seed({ category: "drinks", amount: 31_500 }); // 100 RUB
    await seed({ category: "drinks", amount: 5_000, currency: "RUB" }); // 50 RUB
    await save("drinks", { amount: 20_000, currency: "RUB" });
    const { items, rates } = await list();
    assert.equal(items[0].spent, 15_000);
    assert.deepEqual(rates.map((rate: any) => [rate.from, rate.to]), [["VND", "RUB"]]);
    const down = await call("GET", "/api/budgets", { headers: { "X-Test-Rates": "down" } });
    assert.equal(down.status, 503);
    assert.equal(down.body.error.code, "rates_unavailable");
  });

  it("does not need rates when everything is in one currency", async () => {
    await seed({ category: "drinks", amount: 10 });
    await seed({ category: "home", amount: 10, currency: "USD" });
    await save("drinks", { amount: 100 });
    assert.equal((await list({ "X-Test-Rates": "down" })).items[0].spent, 10);
  });

  it("replaces and removes a budget", async () => {
    await save("drinks", { amount: 1000 });
    await save("drinks", { amount: 500, currency: "USD" });
    const { items } = await list();
    assert.equal(items.length, 1);
    assert.deepEqual([items[0].amount, items[0].currency], [500, "USD"]);
    assert.equal((await call("DELETE", "/api/budgets/drinks")).status, 204);
    assert.equal((await call("DELETE", "/api/budgets/drinks")).status, 404);
    assert.deepEqual((await list()).items, []);
  });

  it("rejects wrong budgets", async () => {
    for (const body of [{}, { amount: 0 }, { amount: 1.5 }, { amount: 1, currency: "GBP" }, { amount: 1, x: 1 }]) {
      assert.equal((await save("drinks", body)).status, 422);
    }
    for (const category of ["other", "nope"]) assert.equal((await save(category, { amount: 1 })).status, 404);
  });

  it("goes away with its own category and with the test reset", async () => {
    await call("POST", "/api/categories", { body: { name: "Cat" } });
    await save("custom-1", { amount: 5 });
    assert.equal((await list()).items.length, 1);
    await call("DELETE", "/api/categories/custom-1");
    assert.equal((await call("DELETE", "/api/budgets/custom-1")).status, 404);
    await save("total", { amount: 5 });
    await call("POST", "/test/reset");
    assert.deepEqual((await list()).items, []);
  });
});

describe("REQ-API-009 scheduled payments", () => {
  const rent = { name: "Rent", category: "home", amount: 9_000_000, every: "month", next: "2026-12-31" };
  const create = (body: unknown = rent) => call("POST", "/api/schedules", { body });
  const change = (body: unknown, id = 1) => call("PATCH", `/api/schedules/${id}`, { body });
  const act = (action: "pay" | "skip", due: string, id = 1) =>
    call("POST", `/api/schedules/${id}/${action}`, { body: { due } });
  const list = async () => (await call("GET", "/api/schedules")).body.items;
  const expenses = async () => (await call("GET", "/api/expenses")).body.items;

  it("adds and lists the nearest first", async () => {
    const added = await create();
    assert.equal(added.status, 201);
    assert.deepEqual(added.body, { id: 1, ...rent, currency: "VND", status: "later" });
    await create({ ...rent, name: "Gym", next: "2026-12-28" });
    await create({ ...rent, name: "Phone", next: "2026-12-28", currency: "USD", every: "week" });
    await create({ ...rent, name: "Domain", next: "2026-11-30", every: "year" });
    assert.deepEqual(
      (await list()).map((item: any) => [item.name, item.status]),
      [["Domain", "overdue"], ["Gym", "soon"], ["Phone", "soon"], ["Rent", "later"]],
    );
  });

  it("pays once: saves an expense of today and moves to the following payment", async () => {
    await create();
    const paid = await act("pay", "2026-12-31");
    assert.equal(paid.status, 201);
    const expense = { id: 1, day: "2026-12-27", amount: 9_000_000, currency: "VND", category: "home", note: "Rent" };
    assert.deepEqual(paid.body.expense, expense);
    assert.equal(paid.body.schedule.next, "2027-01-31");
    const again = await act("pay", "2026-12-31");
    assert.equal(again.status, 409);
    assert.equal(again.body.error.code, "not_next_payment");
    assert.deepEqual(await expenses(), [expense]);
    assert.equal((await list())[0].next, "2027-01-31");
  });

  it("pays once when two requests come together", async () => {
    await create();
    const answers = await Promise.all([act("pay", "2026-12-31"), act("pay", "2026-12-31"), act("skip", "2026-12-31")]);
    assert.deepEqual(answers.map((answer) => answer.status).sort().slice(1), [409, 409]);
    assert.equal((await list())[0].next, "2027-01-31");
    assert.ok((await expenses()).length <= 1);
  });

  it("skips without an expense and keeps the 31st", async () => {
    await create();
    for (const [due, next] of [["2026-12-31", "2027-01-31"], ["2027-01-31", "2027-02-28"], ["2027-02-28", "2027-03-31"]]) {
      const skipped = await act("skip", due!);
      assert.equal(skipped.status, 200);
      assert.equal(skipped.body.next, next);
    }
    assert.deepEqual(await expenses(), []);
  });

  it("keeps missed payments one by one", async () => {
    await create({ ...rent, next: "2026-10-31" });
    assert.equal((await act("pay", "2026-10-31")).body.schedule.next, "2026-11-30");
    assert.equal((await act("pay", "2026-11-30")).body.schedule.status, "later");
    assert.equal((await act("pay", "2027-01-31")).status, 409);
  });

  it("REQ-SCHEDULE-002 changes fields and keeps the rhythm until the day changes", async () => {
    await create();
    await act("skip", "2026-12-31");
    await act("skip", "2027-01-31");
    const same = await change({ name: "Flat", amount: 5, next: "2027-02-28", every: "month" });
    assert.equal(same.status, 200);
    assert.deepEqual([same.body.name, same.body.amount, same.body.next], ["Flat", 5, "2027-02-28"]);
    assert.equal((await act("skip", "2027-02-28")).body.next, "2027-03-31");
    await change({ next: "2027-04-10" });
    assert.equal((await act("skip", "2027-04-10")).body.next, "2027-05-10");
    await change({ every: "week" });
    assert.equal((await act("skip", "2027-05-10")).body.next, "2027-05-17");
  });

  for (const [name, body] of [
    ["an empty name", { name: " " }],
    ["no category by hand", { category: "other" }],
    ["an unknown category", { category: "nope" }],
    ["a zero amount", { amount: 0 }],
    ["an unknown period", { every: "day" }],
    ["a wrong day", { next: "2027-02-29" }],
    ["an unknown field", { status: "today" }],
  ] as [string, object][]) {
    it(`rejects ${name}`, async () => {
      assert.equal((await create({ ...rent, ...body })).status, 422);
      await create();
      assert.equal((await change(body)).status, 422);
      assert.equal((await list()).length, 1);
    });
  }

  it("rejects an empty change, a currency without an amount and a missing field", async () => {
    await create();
    assert.equal((await change({})).status, 422);
    assert.equal((await change({ currency: "USD" })).status, 422);
    const { next: _, ...rest } = rent;
    assert.equal((await create(rest)).status, 422);
    assert.equal((await call("POST", "/api/schedules/1/pay", { body: {} })).status, 422);
  });

  it("removes a payment and keeps its expenses", async () => {
    await create();
    await act("pay", "2026-12-31");
    assert.equal((await call("DELETE", "/api/schedules/1")).status, 204);
    assert.equal((await expenses()).length, 1);
    assert.equal((await call("DELETE", "/api/schedules/1")).status, 404);
    assert.equal((await change({ amount: 5 })).status, 404);
    assert.equal((await act("pay", "2027-01-31")).status, 404);
    assert.equal((await act("skip", "2027-01-31")).status, 404);
  });

  it("protects its own category and goes away with the test reset", async () => {
    await call("POST", "/api/categories", { body: { name: "Cat" } });
    await create({ ...rent, category: "custom-1" });
    const removed = await call("DELETE", "/api/categories/custom-1");
    assert.equal(removed.status, 409);
    assert.equal(removed.body.error.code, "category_in_use");
    await call("POST", "/test/reset");
    assert.deepEqual(await list(), []);
  });
});

describe("REQ-API-006 test environment", () => {
  it("resets the data", async () => {
    await add({ text: "coffee 1k" });
    assert.equal((await call("POST", "/test/reset")).status, 204);
    assert.deepEqual((await call("GET", "/api/expenses")).body.items, []);
  });

  for (const value of [undefined, "false", "1"]) {
    it(`is closed when TEST_MODE is ${value}`, async () => {
      env.TEST_MODE = value;
      assert.equal((await call("POST", "/test/reset")).status, 404);
      assert.equal((await seed({ category: "other", amount: 1 })).status, 404);
      // the time header is ignored: the record gets the real date
      const ancient = await call("POST", "/api/expenses", { body: { text: "tea 1k" }, headers: { "X-Test-Now": "2000-01-01T00:00:00Z" } });
      assert.notEqual(ancient.body.day, "2000-01-01");
    });
  }
});
