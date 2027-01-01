import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readAmount, typedAmount } from "../../core/src/index.ts";
import { axisDay, boardPages, chartRange, checkAmountRange, dueText, checkExpense, convert, dayAt, dayDetails, formatAmount, groupAmount, groupByDay, monthName, monthTicks, moveToForm, periodRange, previewMove, readAll, readStoredList, shortDayNear, storeList, sumByDay, sumText, typeAmount, weekday } from "../src/logic.ts";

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

describe("REQ-UI-012 list of unsaved expenses", () => {
  const item = (note: string, amount = 1, currency: any = "VND") => ({ category: "drinks", amount, currency, day: "2026-12-27", note });
  const [a, b, c] = [item("a"), item("b"), item("c")];

  it("moves an expense to the form and leaves the rest", () => {
    assert.deepEqual(moveToForm([a, b, c], 1), { list: [a, c], form: { ...b, amount: "1" } });
  });

  it("puts the expense of the form into the free place", () => {
    assert.deepEqual(moveToForm([a, b], 0, c), { list: [c, b], form: { ...a, amount: "1" } });
  });

  it("gives the form an amount as it is typed", () => {
    assert.equal(moveToForm([item("", 450, "USD")], 0).form.amount, "4.50");
  });

  it("adds up every currency separately", () => {
    assert.equal(sumText([item("", 450, "USD"), item("", 100_000), item("", 20_000)]), "₫120,000 + $4.50");
  });

  it("comes back for the same session only", () => {
    const text = storeList([a, b], "token-1");
    assert.deepEqual(readStoredList(text, "token-1"), [a, b]);
    assert.deepEqual(readStoredList(text, "token-2"), []);
    assert.deepEqual(readStoredList(text, null), []);
  });

  for (const text of [null, "", "{oops", "null", "[]", '{"session":"t","items":5}']) {
    it(`is empty when the storage has ${text}`, () => assert.deepEqual(readStoredList(text, "t"), []));
  }

  it("names the year only when it is another one", () => {
    assert.equal(shortDayNear("2026-12-30", "2026-12-31"), "Dec 30");
    assert.equal(shortDayNear("2025-12-30", "2026-01-01"), "Dec 30, 2025");
  });
});

describe("REQ-UI-013 grouped digits of an amount", () => {
  // "_" is the space on the screen, "|" is the cursor.
  const shown = (text: string) => text.replaceAll("_", "\u00a0");

  for (const [amount, expected] of [
    ["", ""], ["500", "500"], ["5000", "5_000"], ["500000000", "500_000_000"], ["1234.50", "1_234.50"], ["1234,5", "1_234,5"],
    ["1500k", "1_500k"], ["1,5млн", "1,5млн"], ["1.500", "1.500"], ["$5000", "$5000"], ["abc", "abc"],
  ]) {
    it(`shows "${amount}" as "${expected}"`, () => assert.equal(groupAmount(amount), shown(expected)));
  }

  const typed = (before: string, after: string, forward = false) => {
    const text = shown(after);
    const { amount, caret } = typeAmount(before, text.replace("|", ""), text.indexOf("|"), forward);
    const result = groupAmount(amount);
    return `${result.slice(0, caret)}|${result.slice(caret)}`;
  };

  for (const [name, before, after, expected] of [
    ["a digit at the end", "500", "5000|", "5_000|"],
    ["a digit in the middle", "5000", "5_1|000", "51|_000"],
    ["a digit at the start", "500", "1|500", "1|_500"],
    ["a removed digit", "5000", "5_00|", "500|"],
    ["a pasted amount with spaces", "", "500 000 000|", "500_000_000|"],
    ["a typed space", "5000", "5_000 |", "5_000|"],
    ["Backspace over a space: the digit before it goes", "51000", "51|000", "5|_000"],
    ["everything removed", "5000", "|", "|"],
  ]) {
    it(`handles ${name}`, () => assert.equal(typed(before, after), shown(expected)));
  }

  it("handles Delete before a space: the digit after it goes", () => {
    assert.equal(typed("51234", "51|234", true), shown("5_1|34"));
  });

  it("keeps no spaces in the amount, so cents and k are still read", () => {
    assert.equal(readAmount(typeAmount("", shown("1_234.50"), 8, false).amount, "USD"), 123_450);
    assert.equal(readAmount(typeAmount("", shown("1_500k"), 6, false).amount, "VND"), 1_500_000);
  });
});

describe("REQ-UI-006 days of the chart", () => {
  it("names the day of the week and writes day/month", () => {
    assert.equal(weekday("2026-12-24"), "Thursday");
    assert.equal(weekday("2027-01-03"), "Sunday");
    assert.equal(axisDay("2026-12-28"), "28/12");
    assert.equal(axisDay("2027-01-03"), "3/1");
  });

  it("marks every fifth day of a month", () => {
    const days = (from: string, to: string) => monthTicks(from, to).map((day) => Number(day.slice(8)));
    assert.deepEqual(monthTicks("2026-12-01", "2026-12-31").slice(0, 2), ["2026-12-01", "2026-12-05"]);
    assert.deepEqual(days("2026-12-01", "2026-12-31"), [1, 5, 10, 15, 20, 25, 30]);
    assert.deepEqual(days("2026-02-01", "2026-02-28"), [1, 5, 10, 15, 20, 25]);
    assert.equal(monthName("2026-12-01"), "December");
  });
});

describe("REQ-UI-006 expenses of a day of the chart", () => {
  const day = "2026-12-25";
  const rates = [{ from: "USD" as const, to: "VND" as const, rate: 25_000 }];

  it("lists only the chosen day, the largest first", () => {
    const records = [record(1, day, 20_000), record(2, "2026-12-26", 90_000), record(3, day, 50_000)];
    assert.deepEqual(dayDetails(records, day, "VND", []).map((item) => [item.id, item.shown]), [[3, 50_000], [1, 20_000]]);
  });

  it("orders by the converted amount and keeps the original one", () => {
    const records = [record(1, day, 20_000), record(2, day, 450, "USD")];
    assert.deepEqual(
      dayDetails(records, day, "VND", rates).map((item) => [item.id, item.shown, item.amount, item.currency]),
      [[2, 112_500, 450, "USD"], [1, 20_000, 20_000, "VND"]],
    );
  });

  it("adds up to the bar, a record without a rate is in neither", () => {
    const records = [record(1, day, 20_000), record(2, day, 450, "USD"), record(3, day, 100, "EUR")];
    const items = dayDetails(records, day, "VND", rates);
    assert.equal(items.length, 2);
    assert.equal(items.reduce((sum, item) => sum + item.shown, 0), sumByDay(records, day, day, "VND", rates)[0].total);
  });

  it("is empty for a day without expenses", () => assert.deepEqual(dayDetails([], day, "VND", []), []));

  it("finds the clicked day by the place of the click, empty days too", () => {
    const week = ["a", "b", "c", "d"];
    const at = (x: number) => dayAt(x, { x: 5, width: 400 }, week);
    assert.deepEqual([5, 104, 105, 250, 404].map(at), ["a", "a", "b", "c", "d"]);
    assert.deepEqual([0, 4, 405, 410].map(at), [null, null, null, null]);
  });
});

describe("REQ-UI-009 preview of a moved payment", () => {
  const payment = { id: 1, name: "Exam", category: "a", due: "2027-01-31", amount: 100, currency: "RUB", every: "once", reserved: true, isNext: true, earliest: "2026-12" } as const;
  const item = (planned: number) => ({ category: "total", amount: 9000, currency: "VND", spent: 0, planned, remaining: 0, percent: 0, status: "ok", payments: [] }) as const;
  const january = { month: "2027-01", items: [item(315)], payments: [payment], rates: [] } as any;
  const march = { month: "2027-03", items: [item(0)], payments: [], rates: [] } as any;
  const rates = [{ from: "RUB", to: "VND", rate: 315 }] as const;
  const move = { payment, from: "2027-01", to: "2027-03" };

  it("takes the block and its money from one month to the other", () => {
    const [before, after] = [january, march].map((data) => previewMove(data, move, [...rates]));
    assert.deepEqual([before!.payments.length, before!.items[0]!.planned], [0, 0]);
    assert.deepEqual([after!.payments.length, after!.items[0]!.planned], [1, 315]);
  });

  it("changes no money for a switched off payment, and nothing in other months", () => {
    assert.equal(previewMove(march, { ...move, payment: { ...payment, reserved: false } }, [...rates]).items[0]!.planned, 0);
    assert.equal(previewMove({ ...march, month: "2027-02" }, move, [...rates]).payments.length, 0);
    assert.equal(previewMove(january, { ...move, to: "2027-01" }, [...rates]), january);
  });
});

describe("REQ-UI-009 pages of the board", () => {
  it("have every month that can be planned, once", () => {
    const pages = boardPages("2026-12-27");
    assert.deepEqual(pages[0], ["2026-12", "2027-01", "2027-02"]);
    assert.deepEqual(pages.at(-1), ["2027-12"]);
    assert.equal(new Set(pages.flat()).size, 13);
    assert.equal(pages.flat().length, 13);
  });
});

describe("REQ-UI-006 records of the chart", () => {
  const source = (count: number) => {
    const all = Array.from({ length: count }, (_, i) => i);
    const asked: number[] = [];
    const load = async (page: number) => {
      asked.push(page);
      return { items: all.slice((page - 1) * 500, page * 500), total: count };
    };
    return { all, asked, load };
  };

  for (const [count, pages] of [[0, 1], [500, 1], [501, 2], [1200, 3]] as const) {
    it(`reads all ${count} in ${pages}`, async () => {
      const { all, asked, load } = source(count);
      assert.deepEqual(await readAll(load), all);
      assert.equal(asked.length, pages);
    });
  }

  it("stops when records are deleted in the meantime", async () => {
    assert.deepEqual(await readAll(async (page) => ({ items: page === 1 ? [1] : [], total: 5 })), [1]);
  });
});
