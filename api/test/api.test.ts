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

  it("reads and deletes one record", async () => {
    assert.equal((await call("GET", "/api/expenses/1")).body.note, "a");
    assert.equal((await call("DELETE", "/api/expenses/1")).status, 204);
    assert.equal((await call("GET", "/api/expenses/1")).status, 404);
    assert.equal((await call("DELETE", "/api/expenses/1")).status, 404);
  });

  it("changes the category", async () => {
    const response = await call("PATCH", "/api/expenses/1", { body: { category: "drinks" } });
    assert.equal(response.status, 200);
    assert.equal(response.body.category, "drinks");
    assert.equal(response.body.note, "a");
    assert.equal((await call("PATCH", "/api/expenses/99", { body: { category: "drinks" } })).status, 404);
    for (const category of ["other", "nope"]) {
      assert.equal((await call("PATCH", "/api/expenses/1", { body: { category } })).status, 422);
    }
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
