import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { createDatabase } from "../../db/src/testing/d1.ts";
import app from "../src/index.ts";

const NOW = "2026-12-27T12:00:00+07:00"; // Sunday

let env: any;
beforeEach(() => {
  env = { DB: createDatabase(), API_TOKEN: "secret", PASSWORD_PEPPER: "pepper", SIGN_UP: "open", TEST_MODE: "true", DEFAULT_CURRENCY: "VND" };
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

  it("ends a month on its last day", async () => {
    await seed({ category: "drinks", amount: 100, day: "2026-02-28" });
    const { body } = await call("GET", "/api/reports/month?month=2026-02");
    assert.deepEqual([body.from, body.to, body.groups[0].total], ["2026-02-01", "2026-02-28", 100]);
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
        { category: "total", amount: 900, currency: "VND", spent: 950, planned: 0, remaining: -50, percent: 105, status: "exceeded", payments: [] },
        { category: "drinks", amount: 1000, currency: "VND", spent: 900, planned: 0, remaining: 100, percent: 90, status: "warning", payments: [] },
      ],
      payments: [],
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

  describe("REQ-BUDGET-004 following months", () => {
    const JANUARY = { "X-Test-Now": "2027-01-10T12:00:00+07:00" };
    const put = (month: string, amount: number, category = "total") => save(`${category}?month=${month}`, { amount });
    const drop = async (month: string, category = "total") => (await call("DELETE", `/api/budgets/${category}?month=${month}`)).status;
    const limit = async (month: string, headers = {}) =>
      (await call("GET", `/api/budgets?month=${month}`, { headers })).body.items.map((item: any) => item.amount)[0] ?? null;
    const limits = async (...months: string[]) => Promise.all(months.map((month) => limit(month)));

    it("holds from its month until the next change", async () => {
      await save("total", { amount: 13 });
      assert.equal((await put("2027-01", 15)).status, 200);
      await put("2027-03", 12);
      assert.deepEqual(await limits("2026-12", "2027-01", "2027-02", "2027-03", "2027-12"), [13, 15, 15, 12, 12]);
      assert.equal((await list()).items[0].amount, 13);
      assert.equal((await list(JANUARY)).items[0].amount, 15);
      // A change of the current month does not touch the plans.
      await save("total", { amount: 14 });
      await put("2027-01", 16);
      assert.deepEqual(await limits("2026-12", "2027-01", "2027-02", "2027-03"), [14, 16, 16, 12]);
    });

    it("counts the spending of its own month", async () => {
      await seed({ category: "drinks", amount: 40, day: "2026-12-05" });
      await seed({ category: "drinks", amount: 7, day: "2027-01-05" });
      await put("2027-01", 100, "drinks");
      assert.deepEqual((await list()).items, []);
      const january = (await call("GET", "/api/budgets?month=2027-01")).body;
      assert.equal(january.month, "2027-01");
      assert.deepEqual(january.items.map((item: any) => [item.category, item.spent]), [["drinks", 7]]);
    });

    it("removes from a month on, later plans included", async () => {
      await save("total", { amount: 13 });
      await put("2027-03", 12);
      assert.equal(await drop("2027-02"), 204);
      assert.deepEqual(await limits("2026-12", "2027-01", "2027-02", "2027-03"), [13, 13, null, null]);
      assert.equal(await drop("2027-02"), 404);
      await put("2027-03", 9);
      assert.deepEqual(await limits("2027-01", "2027-02", "2027-03"), [13, null, 9]);
      assert.equal(await drop("2026-12"), 204);
      assert.deepEqual(await limits("2026-12", "2027-01", "2027-03"), [null, null, null]);
    });

    it("rejects past, too distant and wrong months", async () => {
      await save("total", { amount: 13 });
      for (const month of ["2026-11", "2028-01", "2026-13", "x"]) {
        assert.equal((await put(month, 1)).status, 422, month);
        assert.equal(await drop(month), 422, month);
        assert.equal((await call("GET", `/api/budgets?month=${month}`)).status, 422, month);
      }
    });

    it("keeps the plans of accounts and categories apart", async () => {
      await put("2027-01", 5, "drinks");
      await put("2027-01", 6, "home");
      assert.equal(await drop("2027-01", "drinks"), 204);
      assert.equal(await limit("2027-01"), 6);
      await call("POST", "/api/auth/register", { token: null, body: { email: "z@example.com", password: "long password" } });
      const { token } = (await call("POST", "/api/auth/login", { token: null, body: { email: "z@example.com", password: "long password" } })).body;
      assert.equal((await call("DELETE", "/api/budgets/home?month=2027-01", { token })).status, 404);
      await call("PUT", "/api/budgets/home?month=2027-01", { token, body: { amount: 1 } });
      assert.equal(await limit("2027-01"), 6);
    });
  });

  describe("REQ-BUDGET-005 planned payments", () => {
    const plan = (body: object) =>
      call("POST", "/api/schedules", { body: { name: "Rent", category: "home", amount: 1000, every: "month", next: "2026-12-31", ...body } });
    const planned = async (month = "2026-12", headers = {}) =>
      (await call("GET", `/api/budgets?month=${month}`, { headers })).body.items.map((item: any) => [item.category, item.spent, item.planned]);

    it("counts in the total and in its category, in the currency of each", async () => {
      await save("total", { amount: 1_000_000 });
      await save("home", { amount: 100_000, currency: "RUB" });
      await save("drinks", { amount: 100 });
      await plan({ amount: 31_500 }); // 100 RUB
      await plan({ name: "Hosting", amount: 5_000, currency: "RUB" }); // 50 RUB, 15 750 VND
      const { items } = await list();
      assert.deepEqual(items.map((item: any) => [item.category, item.planned]), [["total", 47_250], ["drinks", 0], ["home", 15_000]]);
      assert.equal(items[0].remaining, 952_750);
      assert.deepEqual(items[0].payments, [
        { name: "Rent", due: "2026-12-31", amount: 31_500, currency: "VND" },
        { name: "Hosting", due: "2026-12-31", amount: 5_000, currency: "RUB" },
      ]);
      assert.equal((await call("GET", "/api/budgets", { headers: { "X-Test-Rates": "down" } })).status, 503);
    });

    it("needs no rates for a payment that no budget counts", async () => {
      await save("drinks", { amount: 100 });
      await plan({ currency: "USD" });
      assert.deepEqual(await planned("2026-12", { "X-Test-Rates": "down" }), [["drinks", 0, 0]]);
    });

    it("moves into the spending when paid and leaves when skipped", async () => {
      await save("total", { amount: 5000 });
      await plan({});
      await plan({ name: "Gym", amount: 200 });
      assert.deepEqual(await planned(), [["total", 0, 1200]]);
      await call("POST", "/api/schedules/1/pay", { body: { due: "2026-12-31" } });
      assert.deepEqual(await planned(), [["total", 1000, 200]]);
      await call("POST", "/api/schedules/2/skip", { body: { due: "2026-12-31" } });
      assert.deepEqual(await planned(), [["total", 1000, 0]]);
      assert.deepEqual(await planned("2027-01"), [["total", 0, 1200]]);
    });

    it("puts overdue payments into the current month only", async () => {
      await save("total", { amount: 5000 });
      await plan({ next: "2026-10-31" });
      assert.deepEqual(await planned(), [["total", 0, 3000]]);
      assert.deepEqual(await planned("2027-01"), [["total", 0, 1000]]);
    });

    it("counts every repetition in its month", async () => {
      await save("total", { amount: 5000 });
      await plan({ every: "week", next: "2026-12-29", amount: 10 });
      await plan({ every: "year", next: "2027-02-01", amount: 500 });
      assert.deepEqual(await Promise.all(["2026-12", "2027-01", "2027-02"].map((month) => planned(month))),
        [[["total", 0, 10]], [["total", 0, 40]], [["total", 0, 540]]]);
    });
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

  // [name, day, how often, reserved] of the planned payments of a month.
  const plans = async (month: string) =>
    (await call("GET", `/api/budgets?month=${month}`)).body.payments.map((p: any) => [p.name, p.due, p.every, p.reserved]);
  const move = (body: object, id = 1) => call("POST", `/api/schedules/${id}/move`, { body });
  const reserve = (due: string, reserved: boolean, id = 1) => call("PUT", `/api/schedules/${id}/reserved`, { body: { due, reserved } });

  it("REQ-SCHEDULE-003 a single payment is gone when paid or skipped", async () => {
    await create({ ...rent, every: "once" });
    const paid = await act("pay", "2026-12-31");
    assert.equal(paid.status, 201);
    assert.equal(paid.body.schedule, null);
    assert.equal(paid.body.expense.note, "Rent");
    assert.deepEqual(await list(), []);
    assert.equal((await act("pay", "2026-12-31")).status, 404);
    await create({ ...rent, every: "once" });
    assert.equal((await act("skip", "2026-12-31", 2)).status, 204);
    assert.deepEqual(await list(), []);
    assert.equal((await expenses()).length, 1);
  });

  it("REQ-API-008 lists all payments of a month without any budget", async () => {
    await create({ ...rent, next: "2027-01-15", currency: "RUB" });
    const { body } = await call("GET", "/api/budgets?month=2027-02", { headers: { "X-Test-Rates": "down" } });
    assert.deepEqual(body, {
      month: "2027-02",
      items: [],
      rates: [],
      payments: [{
        id: 1, name: "Rent", category: "home", due: "2027-02-15", amount: 9_000_000, currency: "RUB", every: "month",
        reserved: true, isNext: false, earliest: "2027-02",
      }],
    });
    assert.equal((await call("GET", "/api/budgets?month=2027-01")).body.payments[0].isNext, true);
  });

  it("REQ-SCHEDULE-005 moves a single payment", async () => {
    await create({ ...rent, every: "once", next: "2027-01-31" });
    await reserve("2027-01-31", false);
    assert.equal((await move({ due: "2027-01-31", month: "2027-02" })).status, 204);
    assert.deepEqual(await plans("2027-01"), []);
    assert.deepEqual(await plans("2027-02"), [["Rent", "2027-02-28", "once", false]]);
    assert.equal((await list()).length, 1);
  });

  it("REQ-SCHEDULE-005 moves one payment of a series", async () => {
    await create({ ...rent, next: "2027-01-15" });
    await reserve("2027-02-15", false);
    assert.equal((await move({ due: "2027-02-15", month: "2027-03" })).status, 204);
    assert.deepEqual(await plans("2027-02"), []);
    assert.deepEqual(await plans("2027-03"), [["Rent", "2027-03-15", "month", true], ["Rent", "2027-03-15", "once", false]]);
    await move({ due: "2027-01-15", month: "2027-04" });
    assert.deepEqual((await list()).map((item: any) => [item.next, item.every]), [["2027-03-15", "month"], ["2027-03-15", "once"], ["2027-04-15", "once"]]);
  });

  it("REQ-SCHEDULE-005 moves a payment with all following", async () => {
    await create({ ...rent, next: "2027-01-15" });
    assert.equal((await move({ due: "2027-01-15", month: "2027-03", following: true })).status, 204);
    assert.deepEqual(await plans("2027-02"), []);
    assert.equal((await plans("2027-04")).length, 1);
    assert.equal((await list())[0].next, "2027-03-15");
    await move({ due: "2027-04-15", month: "2027-06", following: true });
    assert.deepEqual([(await plans("2027-04")).length, (await plans("2027-05")).length, (await plans("2027-06")).length], [0, 0, 1]);
    assert.equal((await act("skip", "2027-03-15")).body.next, "2027-06-15");
  });

  it("REQ-SCHEDULE-006 a switched off payment takes no money", async () => {
    await call("PUT", "/api/budgets/total", { body: { amount: 10_000_000 } });
    await create({ ...rent, next: "2027-01-15" });
    const total = async (month: string) => (await call("GET", `/api/budgets?month=${month}`)).body.items[0];
    assert.equal((await reserve("2027-01-15", false)).status, 204);
    await reserve("2027-01-15", false);
    assert.deepEqual([(await total("2027-01")).planned, (await total("2027-01")).payments], [0, []]);
    assert.equal((await total("2027-02")).planned, 9_000_000);
    assert.deepEqual(await plans("2027-01"), [["Rent", "2027-01-15", "month", false]]);
    await reserve("2027-01-15", true);
    assert.equal((await total("2027-01")).planned, 9_000_000);
  });

  it("refuses to move or switch what is not planned", async () => {
    await create({ ...rent, next: "2027-01-15" });
    await move({ due: "2027-02-15", month: "2027-03" });
    for (const due of ["2026-12-15", "2027-01-16", "2027-02-15"]) {
      const answers = [await move({ due, month: "2027-04" }), await reserve(due, false)];
      for (const { status, body } of answers) assert.deepEqual([status, body.error.code], [409, "not_planned"]);
    }
    assert.equal((await move({ due: "2027-01-15", month: "2027-04" }, 9)).status, 404);
    assert.equal((await reserve("2027-01-15", false, 9)).status, 404);
    for (const body of [{ month: "2026-11" }, { month: "2028-01" }, { month: "2027-01" }, { month: "2026-12", following: true }, {}]) {
      assert.equal((await move({ due: "2027-01-15", ...body })).status, 422, JSON.stringify(body));
    }
  });

  it("an edited day brings a payment moved away back", async () => {
    await create({ ...rent, next: "2027-01-15" });
    await move({ due: "2027-02-15", month: "2027-05" });
    await change({ next: "2027-02-15" });
    assert.equal((await plans("2027-02")).length, 1);
    await reserve("2027-02-15", false);
    await change({ every: "once", next: "2027-02-20" });
    assert.deepEqual(await plans("2027-02"), [["Rent", "2027-02-20", "once", false]]);
  });

  it("two requests together do not move a payment twice", async () => {
    await create({ ...rent, next: "2027-01-15" });
    const body = { due: "2027-01-15", month: "2027-03" };
    const answers = await Promise.all([move(body), move(body)]);
    assert.deepEqual(answers.map(({ status }) => status).sort(), [204, 409]);
    assert.equal((await list()).length, 2);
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

describe("REQ-ACCOUNT accounts", () => {
  const ann = { email: "ann@example.com", password: "correct horse" };
  const register = (body: unknown = ann, headers = {}) => call("POST", "/api/auth/register", { body, token: null, headers });
  const login = (body: unknown = ann, headers = {}) => call("POST", "/api/auth/login", { body, token: null, headers });
  const me = (token: string, headers = {}) => call("GET", "/api/auth/me", { token, headers });
  const at = (time: string) => ({ "X-Test-Now": `2026-12-27T${time}+07:00` });

  it("REQ-ACCOUNT-001 signs up and in, ignoring the case of the email", async () => {
    const created = await register({ ...ann, email: " Ann@Example.com " });
    assert.equal(created.status, 201);
    assert.equal(created.body.email, "ann@example.com");
    assert.equal((await me(created.body.token)).body.email, "ann@example.com");
    const again = await login({ ...ann, email: "ANN@example.com" });
    assert.equal(again.status, 200);
    assert.notEqual(again.body.token, created.body.token);
    const taken = await register({ ...ann, email: "ANN@EXAMPLE.COM" });
    assert.deepEqual([taken.status, taken.body.error.code], [409, "email_taken"]);
  });

  for (const [name, body] of [
    ["a wrong email", { ...ann, email: "ann" }],
    ["a short password", { ...ann, password: "1234567" }],
    ["a long password", { ...ann, password: "x".repeat(129) }],
    ["no password", { email: ann.email }],
    ["an unknown field", { ...ann, admin: true }],
  ] as [string, object][]) {
    it(`REQ-ACCOUNT-001 rejects ${name}`, async () => assert.equal((await register(body)).status, 422));
  }

  it("REQ-ACCOUNT-001 can be closed, the owner still gets in", async () => {
    env.SIGN_UP = "closed";
    const closed = await register();
    assert.deepEqual([closed.status, closed.body.error.code], [403, "sign_up_closed"]);
    assert.equal((await register({ ...ann, ownerToken: "secret" })).status, 201);
  });

  it("REQ-ACCOUNT-002 answers the same for a wrong password and an unknown email", async () => {
    await register();
    const wrong = await login({ ...ann, password: "wrong horse" });
    assert.deepEqual([wrong.status, wrong.body.error.code], [401, "wrong_credentials"]);
    assert.deepEqual(await login({ ...ann, email: "bob@example.com" }), wrong);
  });

  it("REQ-ACCOUNT-002 stops after 5 failures for 15 minutes", async () => {
    await register();
    const from = (ip: string, time: string) => ({ ...at(time), "CF-Connecting-IP": ip });
    for (let i = 0; i < 5; i++) {
      assert.equal((await login({ ...ann, password: "wrong horse" }, from("1.1.1.1", `12:0${i}:00`))).status, 401);
    }
    const stopped = await login(ann, from("1.1.1.1", "12:14:59"));
    assert.deepEqual([stopped.status, stopped.body.error.code], [429, "too_many_attempts"]);
    assert.equal((await login(ann, from("2.2.2.2", "12:14:59"))).status, 200);
    assert.equal((await login(ann, from("1.1.1.1", "12:15:01"))).status, 200);
  });

  it("REQ-ACCOUNT-002 clears the counter after a success", async () => {
    await register();
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < 4; i++) assert.equal((await login({ ...ann, password: "wrong horse" })).status, 401);
      assert.equal((await login()).status, 200);
    }
  });

  it("REQ-ACCOUNT-002 allows 10 new accounts an hour from one address", async () => {
    // Refused requests count too: only 5 accounts fit.
    for (let i = 0; i < 10; i++) assert.equal((await register({ ...ann, email: `a${i}@example.com` })).status, i < 5 ? 201 : 403);
    assert.equal((await register()).status, 429);
    assert.equal((await call("POST", "/test/users", { body: ann })).status, 201);
    assert.equal((await register({ ...ann, email: "z@example.com" }, at("13:00:01"))).status, 403);
  });

  it("REQ-ACCOUNT-002 ends a session by sign out or after 30 days", async () => {
    const first = (await register()).body.token;
    const second = (await login()).body.token;
    assert.equal((await call("POST", "/api/auth/logout", { token: first })).status, 204);
    assert.equal((await me(first)).status, 401);
    assert.equal((await me(second, { "X-Test-Now": "2027-01-26T11:59:59+07:00" })).status, 200);
    assert.equal((await me(second, { "X-Test-Now": "2027-01-26T12:00:00+07:00" })).status, 401);
    assert.equal((await call("POST", "/api/auth/logout")).status, 204);
    assert.equal((await me("secret")).status, 200);
  });

  it("REQ-ACCOUNT-003 keeps the data of two accounts apart", async () => {
    const annToken = (await register()).body.token;
    const bobToken = (await register({ ...ann, email: "bob@example.com" })).body.token;
    const as = (token: string) => (method: string, path: string, body?: unknown) => call(method, path, { token, body });
    const a = as(annToken);
    const b = as(bobToken);
    const rent = { name: "Rent", category: "custom-1", amount: 5, every: "month", next: "2026-12-27" };
    assert.equal((await a("POST", "/api/categories", { name: "Cat" })).body.id, "custom-1");
    await a("POST", "/api/expenses", { category: "custom-1", amount: 100, note: "vet" });
    await a("PUT", "/api/budgets/total", { amount: 1000 });
    await a("POST", "/api/schedules", rent);

    // Bob and the owner see nothing.
    for (const other of [b, as("secret")]) {
      const list = (await other("GET", "/api/expenses")).body;
      assert.deepEqual([list.items, list.total, list.sums], [[], 0, []]);
      assert.deepEqual((await other("GET", "/api/budgets")).body.items, []);
      assert.deepEqual((await other("GET", "/api/schedules")).body.items, []);
      for (const period of ["day", "week", "month"]) {
        assert.deepEqual((await other("GET", `/api/reports/${period}`)).body.groups, []);
      }
      assert.ok((await other("GET", "/api/categories")).body.items.every((item: any) => !item.custom));
    }
    // Bob cannot touch it.
    for (const [method, path, body, status] of [
      ["GET", "/api/expenses/1", undefined, 404],
      ["PATCH", "/api/expenses/1", { amount: 1 }, 404],
      ["DELETE", "/api/expenses/1", undefined, 404],
      ["DELETE", "/api/categories/custom-1", undefined, 404],
      ["DELETE", "/api/budgets/total", undefined, 404],
      ["PATCH", "/api/schedules/1", { amount: 1 }, 404],
      ["DELETE", "/api/schedules/1", undefined, 404],
      ["POST", "/api/schedules/1/pay", { due: "2026-12-27" }, 404],
      ["POST", "/api/schedules/1/skip", { due: "2026-12-27" }, 404],
      ["POST", "/api/schedules/1/move", { due: "2026-12-27", month: "2027-01" }, 404],
      ["PUT", "/api/schedules/1/reserved", { due: "2026-12-27", reserved: false }, 404],
      ["POST", "/api/expenses", { category: "custom-1", amount: 1 }, 422],
      ["POST", "/api/schedules", rent, 422],
      ["PUT", "/api/budgets/custom-1", { amount: 1 }, 404],
    ] as [string, string, unknown, number][]) {
      assert.equal((await b(method, path, body)).status, status, `${method} ${path}`);
    }
    assert.deepEqual((await b("DELETE", "/api/expenses/today")).body, { deleted: 0 });
    // The same names and scopes are free for Bob.
    assert.equal((await b("POST", "/api/categories", { name: "Cat" })).status, 201);
    assert.equal((await b("PUT", "/api/budgets/total", { amount: 7 })).status, 200);
    // A comment of Ann does not teach Bob's text lines.
    assert.equal((await b("POST", "/api/expenses", { text: "vet 5k" })).body.category, "other");

    const mine = (await a("GET", "/api/expenses")).body;
    assert.deepEqual([mine.total, mine.items[0].amount], [1, 100]);
    assert.equal((await a("GET", "/api/budgets")).body.items[0].amount, 1000);
    assert.equal((await a("GET", "/api/schedules")).body.items[0].next, "2026-12-27");
  });

  it("REQ-ACCOUNT-004 gives the old records to the owner once", async () => {
    await seed({ category: "drinks", amount: 5 });
    const wrong = await register({ ...ann, ownerToken: "nope" });
    assert.deepEqual([wrong.status, wrong.body.error.code], [401, "wrong_credentials"]);
    const owner = await register({ ...ann, ownerToken: "secret" });
    assert.equal(owner.status, 201);
    assert.equal((await call("GET", "/api/expenses", { token: owner.body.token })).body.total, 1);
    assert.equal((await me("secret")).body.email, ann.email);
    const again = await register({ email: "eve@example.com", password: "12345678", ownerToken: "secret" });
    assert.deepEqual([again.status, again.body.error.code], [409, "owner_exists"]);
  });

  it("REQ-ACCOUNT-005 stores neither passwords nor tokens", async () => {
    const { token } = (await register()).body;
    const stored = JSON.stringify([
      (await env.DB.prepare("SELECT * FROM users").all()).results,
      (await env.DB.prepare("SELECT * FROM sessions").all()).results,
    ]);
    assert.ok(!stored.includes(ann.password) && !stored.includes(token));
    env.PASSWORD_PEPPER = "another";
    assert.equal((await login()).status, 401);
  });

  it("does not work without the pepper", async () => {
    env.PASSWORD_PEPPER = undefined;
    assert.equal((await register()).status, 500);
  });

  it("starts from the owner after a test reset", async () => {
    const { token } = (await register({ ...ann, ownerToken: "secret" })).body;
    await call("POST", "/test/reset");
    assert.equal((await me(token)).status, 401);
    assert.equal((await me("secret")).body.email, null);
    assert.equal((await add({ category: "drinks", amount: 1 })).status, 201);
  });
});

describe("REQ-ACCOUNT-006 limit and access tokens", () => {
  const expense = { category: "home", amount: 5 };
  const rent = { name: "Rent", category: "home", amount: 5, every: "month", next: "2027-01-15" };
  const times = (n: number, body: object = expense) => Array.from({ length: n }, () => body);
  let ann = "";
  beforeEach(async () => {
    ann = (await call("POST", "/test/users", { body: { email: "ann@example.com", password: "correct horse" } })).body.token;
  });
  const as = (token: string) => (method: string, path: string, body?: unknown) => call(method, path, { token, body });
  const batch = (n: number, token = ann) => as(token)("POST", "/api/expenses/batch", { items: times(n) });
  const total = async (token = ann) => (await as(token)("GET", "/api/expenses")).body.total;
  const newToken = async (): Promise<string> => (await call("POST", "/api/auth/access-tokens")).body.token;
  const refused = ({ status, body }: any) => assert.deepEqual([status, body.error.code], [403, "limit_reached"]);

  it("saves 10 records and refuses the next one until something is deleted", async () => {
    assert.equal((await batch(9)).status, 201);
    refused(await batch(2));
    assert.equal((await as(ann)("POST", "/api/expenses", expense)).status, 201);
    refused(await as(ann)("POST", "/api/expenses", expense));
    refused(await as(ann)("POST", "/api/expenses", { text: "coffee 50k" }));
    assert.equal(await total(), 10);
    assert.equal((await as(ann)("PATCH", "/api/expenses/1", { amount: 7 })).status, 200);
    assert.equal((await as(ann)("DELETE", "/api/expenses/1")).status, 204);
    assert.equal((await as(ann)("POST", "/api/expenses", expense)).status, 201);
  });

  it("takes a list of exactly 10 and keeps parallel requests inside the limit", async () => {
    refused(await batch(11));
    assert.equal(await total(), 0);
    const answers = await Promise.all(times(14).map((body) => as(ann)("POST", "/api/expenses", body)));
    assert.equal(answers.filter(({ status }) => status === 201).length, 10);
    await as(ann)("DELETE", "/api/expenses/today");
    assert.equal((await batch(10)).status, 201);
  });

  it("refuses a CSV file as a whole, the preview says it already", async () => {
    await batch(8);
    const file = (n: number) => ["date,amount", ...Array.from({ length: n }, (_, i) => `2026-12-0${i + 1},5`)].join("\n");
    const send = (raw: string, dryRun: boolean) => call("POST", `/api/expenses/import?dryRun=${dryRun}`, { token: ann, raw });
    refused(await send(file(3), true));
    refused(await send(file(3), false));
    assert.equal(await total(), 8);
    assert.equal((await send(file(2), false)).body.added, 2);
    assert.equal((await send(file(2), false)).body.duplicates, 2);
  });

  it("limits scheduled payments and own categories too", async () => {
    for (let i = 0; i < 10; i++) {
      assert.equal((await as(ann)("POST", "/api/schedules", rent)).status, 201);
      assert.equal((await as(ann)("POST", "/api/categories", { name: `Cat ${i}` })).status, 201);
    }
    refused(await as(ann)("POST", "/api/schedules", rent));
    refused(await as(ann)("POST", "/api/categories", { name: "Cat 10" }));
    assert.equal((await as(ann)("POST", "/api/categories", { name: "Cat 1" })).body.error.code, "duplicate_category");
    const move = (following: boolean) => as(ann)("POST", "/api/schedules/1/move", { due: "2027-01-15", month: "2027-03", following });
    refused(await move(false));
    const january = (await as(ann)("GET", "/api/budgets?month=2027-01")).body.payments;
    assert.equal(january.length, 10);
    assert.equal((await move(true)).status, 204);
  });

  it("does not pay a scheduled payment without room for its record", async () => {
    await as(ann)("POST", "/api/schedules", { ...rent, every: "once" });
    await batch(10);
    const act = (action: string) => as(ann)("POST", `/api/schedules/1/${action}`, { due: "2027-01-15" });
    refused(await act("pay"));
    assert.equal((await as(ann)("GET", "/api/schedules")).body.items.length, 1);
    await as(ann)("DELETE", "/api/expenses/1");
    assert.equal((await act("pay")).status, 201);
    assert.equal(await total(), 10);
  });

  it("does not limit the owner or count the data of others", async () => {
    assert.equal((await batch(11, "secret")).status, 201);
    assert.equal((await batch(10)).status, 201);
    const { body } = await call("GET", "/api/auth/me");
    assert.deepEqual(body, { email: null, owner: true, limit: null, used: { records: 11, payments: 0, categories: 0 } });
    assert.deepEqual((await as(ann)("GET", "/api/auth/me")).body, {
      email: "ann@example.com", owner: false, limit: 10, used: { records: 10, payments: 0, categories: 0 },
    });
  });

  it("a token takes the limit off one account, once", async () => {
    const token = await newToken();
    assert.equal((await as(ann)("POST", "/api/auth/access", { token })).status, 204);
    assert.equal((await as(ann)("GET", "/api/auth/me")).body.limit, null);
    assert.equal((await batch(11)).status, 201);
    const bob = (await call("POST", "/test/users", { body: { email: "bob@example.com", password: "correct horse" } })).body.token;
    const again = await as(bob)("POST", "/api/auth/access", { token });
    assert.deepEqual([again.status, again.body.error.code], [422, "wrong_access_token"]);
    refused(await batch(11, bob));
    const spare = await newToken();
    assert.equal((await as(ann)("POST", "/api/auth/access", { token: spare })).status, 204);
    assert.equal((await as(bob)("POST", "/api/auth/access", { token: spare })).status, 204);
  });

  it("only the owner makes tokens, and they open nothing by themselves", async () => {
    for (const [token, status] of [[ann, 403], [null, 401]] as const) {
      assert.equal((await call("POST", "/api/auth/access-tokens", { token })).status, status);
    }
    assert.equal((await as(await newToken())("GET", "/api/expenses")).status, 401);
    const stored = await env.DB.prepare("SELECT * FROM access_tokens").first();
    assert.equal(JSON.stringify(stored).includes(await newToken()), false);
    assert.equal(stored.token_hash.length, 64);
  });

  it("works while signing up, also when it is closed", async () => {
    env.SIGN_UP = "closed";
    const token = await newToken();
    const join = (email: string, ownerToken: string) =>
      call("POST", "/api/auth/register", { token: null, body: { email, password: "correct horse", ownerToken } });
    assert.equal((await join("ann@example.com", token)).status, 409);
    const joined = await join("bob@example.com", token);
    assert.equal(joined.status, 201);
    const { limit, owner } = (await as(joined.body.token)("GET", "/api/auth/me")).body;
    assert.deepEqual([limit, owner], [null, false]);
    assert.equal((await join("eve@example.com", token)).status, 401);
    assert.equal((await join("eve@example.com", "nope")).status, 401);
  });

  describe("at most 5 accounts with the limit", () => {
    // Every request from its own address.
    let address = 0;
    const join = (name: string, ownerToken?: string) =>
      call("POST", "/api/auth/register", {
        token: null,
        headers: { "CF-Connecting-IP": `1.1.1.${++address}` },
        body: { email: `${name}@example.com`, password: "correct horse", ...(ownerToken && { ownerToken }) },
      });
    const statuses = async (names: string[]) => (await Promise.all(names.map((name) => join(name)))).map(({ status }) => status);

    it("refuses the sixth, also with parallel requests", async () => {
      // Ann is the first one.
      assert.deepEqual((await statuses(["a", "b", "c", "d", "e", "f"])).sort(), [201, 201, 201, 201, 403, 403]);
      const full = await join("g");
      assert.deepEqual([full.status, full.body.error.code], [403, "sign_up_full"]);
      assert.equal((await join("ann")).body.error.code, "email_taken");
      const login = await call("POST", "/api/auth/login", { token: null, body: { email: "ann@example.com", password: "correct horse" } });
      assert.equal(login.status, 200);
    });

    it("lets in with a token and as the owner, and a token makes room", async () => {
      await statuses(["a", "b", "c", "d"]);
      assert.equal((await join("friend", await newToken())).status, 201);
      assert.equal((await join("me", "secret")).status, 201);
      assert.equal((await join("e")).status, 403);
      await as(ann)("POST", "/api/auth/access", { token: await newToken() });
      assert.equal((await join("e")).status, 201);
      assert.equal((await join("f")).status, 403);
    });
  });

  it("allows 10 guesses an hour", async () => {
    for (let i = 0; i < 10; i++) assert.equal((await as(ann)("POST", "/api/auth/access", { token: "x" })).status, 422);
    assert.equal((await as(ann)("POST", "/api/auth/access", { token: await newToken() })).status, 429);
  });
});

describe("REQ-API-011 CSV", () => {
  const load = (raw: string, query = "", token = "secret") => call("POST", `/api/expenses/import${query}`, { raw, token, headers: { "Content-Type": "text/csv" } });
  const all = async (token = "secret") => (await call("GET", "/api/expenses?sort=oldest", { token })).body.items;
  const file = async () => {
    const response = await app.request("/api/expenses/export", { headers: { Authorization: "Bearer secret", "X-Test-Now": NOW } }, env);
    // text() drops the byte order mark
    return { response, text: new TextDecoder("utf-8", { ignoreBOM: true }).decode(await response.arrayBuffer()) };
  };
  const nothing = { added: 0, duplicates: 0, unknownCategories: [], errors: [] };

  it("exports, and importing the same file again adds nothing", async () => {
    await call("POST", "/api/categories", { body: { name: "Cat" } });
    await seed({ category: "custom-1", amount: 450, currency: "USD", note: "vet, \"big\"", day: "2026-12-26" });
    await seed({ category: "other", amount: 5, day: "2026-12-01" });
    await seed({ category: "other", amount: 5, day: "2026-12-01" });
    const { response, text } = await file();
    assert.match(response.headers.get("Content-Type")!, /^text\/csv/);
    assert.equal(response.headers.get("Content-Disposition"), 'attachment; filename="expenses-2026-12-27.csv"');
    assert.equal(
      text,
      '\uFEFFdate,amount,currency,category,comment\r\n2026-12-01,5,VND,Uncategorized,\r\n2026-12-01,5,VND,Uncategorized,\r\n2026-12-26,4.50,USD,Cat,"vet, ""big"""\r\n',
    );
    assert.deepEqual((await load(text)).body, { ...nothing, duplicates: 3 });

    const before = await all();
    await call("DELETE", "/api/expenses/2");
    assert.deepEqual((await load(text)).body, { ...nothing, added: 1, duplicates: 2 });
    for (const { id } of await all()) await call("DELETE", `/api/expenses/${id}`);
    assert.equal((await load(text)).body.added, 3);
    const withoutIds = (items: any[]) => items.map(({ id: _, ...rest }) => rest);
    assert.deepEqual(withoutIds(await all()), withoutIds(before));
  });

  it("checks without saving, then adds the good lines", async () => {
    const text = "date,amount,category,comment\n2026-12-27,10,Taxi,a\n2026-12-27,20,напитки,b\n2026-12-27,30,,coffee\n2026-12-27,40,taxi,c\nbad,1,,\n2026-12-27,10,Taxi,a";
    const expected = { added: 5, duplicates: 0, unknownCategories: ["Taxi"], errors: [{ line: 6, message: "Wrong date" }] };
    const checked = await load(text, "?dryRun=true");
    assert.deepEqual([checked.status, checked.body], [200, expected]);
    assert.deepEqual(await all(), []);
    assert.deepEqual((await load(text)).body, expected);
    assert.deepEqual((await all()).map((item: any) => [item.category, item.note]), [
      ["other", "a"], ["drinks", "b"], ["drinks", "coffee"], ["other", "c"], ["other", "a"],
    ]);
  });

  it("recognizes a record whose category was changed", async () => {
    const text = "date,amount,category,comment\n2026-12-27,10,Taxi,a";
    await load(text);
    await call("PATCH", "/api/expenses/1", { body: { category: "transport" } });
    assert.deepEqual((await load(text)).body, { ...nothing, duplicates: 1, unknownCategories: ["Taxi"] });
  });

  it("rejects a wrong or too large file and saves nothing", async () => {
    for (const text of ["", "hello", "date,sum\n2026-12-27,1"]) {
      const response = await load(text);
      assert.deepEqual([response.status, response.body.error.code], [422, "invalid_file"]);
    }
    const lines = (count: number) => "date,amount\n" + "2026-12-27,1\n".repeat(count);
    for (const text of [lines(501), `date,amount,comment\n2026-12-27,1,${"x".repeat(1024 * 1024)}`]) {
      const response = await load(text);
      assert.deepEqual([response.status, response.body.error.code], [413, "file_too_large"]);
    }
    assert.deepEqual(await all(), []);
    assert.equal((await load(lines(500))).body.added, 500);
  });

  it("REQ-ACCOUNT-003 works inside one account", async () => {
    await seed({ category: "drinks", amount: 5, note: "mine" });
    const { token } = (await call("POST", "/test/users", { body: { email: "a@example.com", password: "12345678" } })).body;
    const { text } = await file();
    assert.equal((await load(text, "", token)).body.added, 1);
    assert.equal((await all(token)).length, 1);
    assert.equal((await all()).length, 1);
  });
});

describe("REQ-API-012 adding several", () => {
  const batch = (body: unknown, token?: string) => call("POST", "/api/expenses/batch", { body, token });
  const saved = async (token?: string) => (await call("GET", "/api/expenses?sort=oldest", { token })).body.items;
  const tea = { category: "drinks", amount: 50_000 };

  it("saves all in the given order, with defaults", async () => {
    await call("POST", "/api/categories", { body: { name: "Visa" } });
    const response = await batch({
      items: [{ ...tea, note: "чай 'x\"" }, { category: "custom-1", amount: 450, currency: "USD", day: "2026-12-19" }, tea, tea],
    });
    assert.equal(response.status, 201);
    const today = { day: "2026-12-27", amount: 50_000, currency: "VND", category: "drinks" };
    assert.deepEqual(response.body, {
      items: [
        { id: 1, ...today, note: "чай 'x\"" },
        { id: 2, day: "2026-12-19", amount: 450, currency: "USD", category: "custom-1", note: "" },
        { id: 3, ...today, note: "" },
        { id: 4, ...today, note: "" },
      ],
    });
    assert.deepEqual((await saved()).map((item: any) => item.id), [2, 1, 3, 4]);
  });

  it("takes 100 and keeps the order", async () => {
    const items = Array.from({ length: 100 }, (_, i) => ({ ...tea, amount: i + 1 }));
    const response = await batch({ items });
    assert.equal(response.status, 201);
    assert.deepEqual(response.body.items.map((item: any) => item.amount), items.map((item) => item.amount));
  });

  it("saves to the signed in account only", async () => {
    const { token } = (await call("POST", "/test/users", { body: { email: "ann@example.com", password: "password1" } })).body;
    assert.equal((await batch({ items: [tea] }, token)).status, 201);
    assert.equal((await saved(token)).length, 1);
    assert.equal((await saved()).length, 0);
  });

  it("needs a token", async () => {
    assert.equal((await call("POST", "/api/expenses/batch", { body: { items: [tea] }, token: null })).status, 401);
  });

  const invalid: [string, unknown, RegExp][] = [
    ["no items", { items: [] }, /^items/],
    ["no list", {}, /^items/],
    ["101 items", { items: Array(101).fill(tea) }, /^items/],
    ["a text line", { items: [tea, { text: "coffee 50k" }] }, /^items\.1/],
    ["a wrong amount", { items: [tea, { ...tea, amount: 0 }] }, /^items\.1\.amount/],
    ["a wrong day", { items: [tea, { ...tea, day: "2026-02-30" }] }, /^items\.1\.day/],
    ["an unknown category", { items: [tea, { ...tea, category: "taxi" }] }, /^items\.1\.category: No such category$/],
    ["no category by hand", { items: [tea, { ...tea, category: "other" }] }, /^items\.1\.category/],
  ];
  for (const [name, body, message] of invalid) {
    it(`rejects ${name} and saves nothing`, async () => {
      const response = await batch(body);
      assert.equal(response.status, 422);
      assert.equal(response.body.error.code, "validation_error");
      assert.match(response.body.error.message, message);
      assert.deepEqual(await saved(), []);
    });
  }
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
