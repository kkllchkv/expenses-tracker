import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readAmount, typedAmount } from "../../core/src/index.ts";
import { chartRange, checkAmountRange, dueText, checkExpense, convert, formatAmount, groupByDay, periodRange, sumByDay } from "../src/logic.ts";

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

  it("turns saved money into text that reads back the same", () => {
    assert.equal(typedAmount(50_000, "VND"), "50000");
    assert.equal(typedAmount(450, "USD"), "4.50");
    for (const [amount, currency] of [[1_500, "VND"], [5, "USD"], [123_456_789, "RUB"]] as const) {
      assert.equal(readAmount(typedAmount(amount, currency), currency), amount);
    }
  });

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

  it("sums one currency for every day of a range", () => {
    const month = sumByDay(records, "2026-12-01", "2026-12-31", "VND", []);
    assert.equal(month.length, 31);
    assert.deepEqual(month[26], { day: "2026-12-27", total: 5 });
    assert.equal(month[0].total, 0);
  });

  it("crosses a month border", () => {
    const days = sumByDay(records, "2026-11-30", "2026-12-01", "USD", []);
    assert.deepEqual(days, [{ day: "2026-11-30", total: 0 }, { day: "2026-12-01", total: 5 }]);
  });
});

describe("REQ-UI-005 day totals", () => {
});

describe("REQ-UI-010 day of a payment", () => {
  for (const [day, text] of [
    ["2026-12-01", "Overdue"], ["2026-12-28", "Overdue"], ["2026-12-29", "Today"],
    ["2026-12-30", "Tomorrow"], ["2026-12-31", "In 2 days"], ["2027-01-29", "In 31 days"],
  ] as const) {
    it(`${day} is "${text}"`, () => assert.equal(dueText(day, "2026-12-29"), text));
  }
});

describe("REQ-UI-005 amount filter", () => {
  it("is off while the fields are empty", () => {
    assert.deepEqual(checkAmountRange("", " ", "VND"), { errors: {}, range: {} });
  });

  it("reads one or both borders", () => {
    assert.deepEqual(checkAmountRange("100k", "", "VND"), { errors: {}, range: { currency: "VND", min: 100_000 } });
    assert.deepEqual(checkAmountRange("1.50", "20", "USD"), { errors: {}, range: { currency: "USD", min: 150, max: 2_000 } });
    assert.deepEqual(checkAmountRange("5", "5", "VND"), { errors: {}, range: { currency: "VND", min: 5, max: 5 } });
  });

  it("applies nothing when a border is wrong", () => {
    assert.deepEqual(checkAmountRange("abc", "5", "VND"), { errors: { from: "Enter an amount, for example 50k" }, range: {} });
    assert.deepEqual(checkAmountRange("5", "x", "VND"), { errors: { to: "Enter an amount, for example 50k" }, range: {} });
    assert.deepEqual(checkAmountRange("6", "5", "VND"), { errors: { to: "Less than \"From\"" }, range: {} });
  });
});

describe("REQ-UI-006 chart range", () => {
  it("shows the last 7 days for today and week", () => {
    for (const period of ["day", "week"] as const) {
      assert.deepEqual(chartRange(period, "2026-03-03"), { from: "2026-02-25", to: "2026-03-03" });
    }
  });

  it("shows the whole month for month", () => {
    assert.deepEqual(chartRange("month", "2026-02-10"), { from: "2026-02-01", to: "2026-02-28" });
  });
});

describe("expense form", () => {
  const form = { category: "drinks", amount: "50k", currency: "VND" as const, day: "2026-12-27", note: "" };

  it("turns valid fields into a request", () => {
    assert.deepEqual(checkExpense(form), { expense: { ...form, amount: 50_000 } });
  });

  it("rejects a date that does not exist or has a long year", () => {
    for (const day of ["", "2026-02-30", "20266-12-29"]) {
      assert.deepEqual(Object.keys(checkExpense({ ...form, day }).errors!), ["day"]);
    }
  });

  it("names every wrong field", () => {
    const { errors } = checkExpense({ ...form, category: "", amount: "1.5", day: "" });
    assert.deepEqual(Object.keys(errors!).sort(), ["amount", "category", "day"]);
  });
});
