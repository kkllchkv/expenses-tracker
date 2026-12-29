import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getRates } from "../src/rates.ts";
import { buildReport, countDays, currenciesToConvert, exchangeExample, totalsByCurrency } from "../src/report.ts";

const rows = [
  { currency: "VND" as const, category: "такси", total: 75_000, spent: 75_000 },
  { currency: "VND" as const, category: "кофе", total: 25_000, spent: 25_000 },
  { currency: "RUB" as const, category: "кофе", total: 30_000, spent: 0 },
];

describe("totalsByCurrency", () => {
  it("adds up each currency separately", () => {
    const records = [{ currency: "USD", amount: 450 }, { currency: "VND", amount: 2 }, { currency: "VND", amount: 3 }] as const;
    assert.deepEqual(totalsByCurrency([...records]), [{ currency: "VND", total: 5 }, { currency: "USD", total: 450 }]);
  });
});

describe("buildReport", () => {
  it("counts totals, shares and averages per currency", () => {
    const [vnd, rub] = buildReport(rows, { days: 5 });
    assert.equal(vnd.total, 100_000);
    assert.equal(vnd.averagePerDay, 20_000);
    assert.deepEqual(vnd.categories.map((c) => c.share), [75, 25]);
    // a future expense is in the total but not in the average
    assert.equal(rub.total, 30_000);
    assert.equal(rub.averagePerDay, 0);
  });

  it("has no average for a single day report", () => {
    assert.equal(buildReport(rows, {})[0].averagePerDay, null);
  });

  it("merges categories after conversion", () => {
    // 1 ₫ = 0.003 ₽
    const [rub, ...rest] = buildReport(rows, { target: "RUB", rates: { VND: 0.003 } });
    assert.equal(rest.length, 0);
    assert.equal(rub.currency, "RUB");
    assert.deepEqual(rub.categories.map((c) => [c.category, c.total]), [
      ["кофе", 37_500],
      ["такси", 22_500],
    ]);
    assert.equal(rub.total, 60_000);
  });

  it("lists the currencies that need a rate", () => {
    assert.deepEqual(currenciesToConvert(rows, "RUB"), ["VND"]);
  });

  it("counts days including both ends", () => {
    assert.equal(countDays("2026-12-21", "2026-12-27"), 7);
  });

  it("picks a readable unit for the exchange example", () => {
    assert.deepEqual(exchangeExample("VND", "RUB", 0.00318), { from: 1000, to: 318 });
  });
});

describe("getRates", () => {
  it("inverts the primary source", async () => {
    const load = async () => [{ quote: "VND", rate: 250 }];
    assert.deepEqual(await getRates("RUB", ["VND"], load), { VND: 0.004 });
  });

  it("falls back to the second source", async () => {
    const load = async (url: string) => {
      if (url.includes("frankfurter")) throw new Error("down");
      return { rates: { VND: 200 } };
    };
    assert.deepEqual(await getRates("RUB", ["VND"], load), { VND: 0.005 });
  });

  it("returns null when both sources fail", async () => {
    const load = async () => {
      throw new Error("down");
    };
    assert.equal(await getRates("RUB", ["VND"], load), null);
  });
});
