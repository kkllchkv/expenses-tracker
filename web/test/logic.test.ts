import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkExpense, convert, formatAmount, groupByDay, periodRange, readAmount, sumByDay } from "../src/logic.ts";

const record = (id: number, day: string, amount: number, currency: any = "VND") => ({
  id, day, amount, currency, category: "a", note: "",
});

describe("money", () => {
  it("formats minor units in English", () => {
    assert.equal(formatAmount(50_000, "VND"), "₫50,000");
    assert.equal(formatAmount(450, "USD"), "$4.50");
  });

  it("reads a typed amount into minor units", () => {
    assert.equal(readAmount("50000", "VND"), 50_000);
    assert.equal(readAmount(" 50k ", "VND"), 50_000);
    assert.equal(readAmount("4.50", "USD"), 450);
  });

  for (const [text, currency] of [["", "VND"], ["0", "VND"], ["1.5", "VND"], ["50.000đ", "VND"], ["5$", "VND"], ["5 tea", "VND"]] as const) {
    it(`rejects "${text}"`, () => assert.equal(readAmount(text, currency), null));
  }

  it("converts with a report rate", () => {
    const rates = [{ from: "VND", to: "RUB", rate: 1 / 315 }] as const;
    assert.equal(convert(189_000, "VND", "RUB", [...rates]), 60_000);
    assert.equal(convert(500, "RUB", "RUB", [...rates]), 500);
    assert.equal(convert(500, "USD", "RUB", [...rates]), null);
  });
});

describe("periods", () => {
  it("builds the filter ranges", () => {
    assert.deepEqual(periodRange("week", "2026-12-27"), { from: "2026-12-21", to: "2026-12-27" });
    assert.deepEqual(periodRange("month", "2026-12-27"), { from: "2026-12-01", to: "2026-12-31" });
    assert.deepEqual(periodRange("previous", "2026-01-05"), { from: "2025-12-01", to: "2025-12-31" });
    assert.deepEqual(periodRange("previous", "2026-03-31"), { from: "2026-02-01", to: "2026-02-28" });
    assert.deepEqual(periodRange("all", "2026-12-27"), {});
  });
});

describe("grouping", () => {
  const records = [record(3, "2026-12-27", 2), record(2, "2026-12-27", 3), record(1, "2026-12-01", 5, "USD")];

  it("groups records by day keeping their order", () => {
    assert.deepEqual(
      groupByDay(records).map(([day, items]) => [day, items.map((item) => item.id)]),
      [["2026-12-27", [3, 2]], ["2026-12-01", [1]]],
    );
  });

  it("sums one currency for every day of the month", () => {
    const days = sumByDay(records, "2026-12", "VND", []);
    assert.equal(days.length, 31);
    assert.deepEqual(days[26], { day: "2026-12-27", total: 5 });
    assert.equal(days[0].total, 0);
  });
});

describe("expense form", () => {
  const form = { category: " Coffee ", amount: "50k", currency: "VND" as const, day: "2026-12-27", note: "" };

  it("turns valid fields into a request", () => {
    assert.deepEqual(checkExpense(form), { expense: { ...form, amount: 50_000 } });
  });

  it("names every wrong field", () => {
    const { errors } = checkExpense({ ...form, category: "  ", amount: "1.5", day: "" });
    assert.deepEqual(Object.keys(errors!).sort(), ["amount", "category", "day"]);
  });
});
