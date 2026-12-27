import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseEntry, parseExpense, takeDate } from "../src/parse.ts";

const context = { today: "2026-12-27", defaultCurrency: "VND" as const };

describe("parseExpense: amounts", () => {
  const cases: [string, number][] = [
    ["500000", 500_000],
    ["500_000", 500_000],
    ["500 000", 500_000],
    ["500.000", 500_000],
    ["500,000", 500_000],
    ["500k", 500_000],
    ["500к", 500_000],
    ["1млн", 1_000_000],
    ["1,5 млн", 1_500_000],
    ["1.500", 1_500],
  ];
  for (const [text, amount] of cases) {
    it(text, () => assert.deepEqual(parseExpense(text), { amount, currency: "VND", note: "" }));
  }

  // Regression: only the leading part of the number used to be saved, e.g. 50 dong for "50.000đ".
  for (const text of ["50.000đ", "50,000vnd", "500_000x", "500 000đ", "1.5x"]) {
    it(`does not cut "${text}" short`, () => assert.equal(parseExpense(text), null));
  }

  it("still reads a note that starts with a number", () => {
    assert.deepEqual(parseExpense("5 100 m walk", "VND"), { amount: 5100, currency: "VND", note: "m walk" });
    assert.deepEqual(parseExpense("50к 2 шт"), { amount: 50_000, currency: "VND", note: "2 шт" });
  });

  for (const text of ["abc", "0", "5x", "500руб", ""]) {
    it(`rejects "${text}"`, () => assert.equal(parseExpense(text), null));
  }
});

describe("parseExpense: currencies", () => {
  it("stores non-dong amounts in hundredths", () => {
    assert.deepEqual(parseExpense("4.5$"), { amount: 450, currency: "USD", note: "" });
    assert.deepEqual(parseExpense("300 руб"), { amount: 30_000, currency: "RUB", note: "" });
  });

  it("accepts a symbol before the amount", () => {
    assert.deepEqual(parseExpense("$5 tip"), { amount: 500, currency: "USD", note: "tip" });
  });

  it("uses the default currency when none is written", () => {
    assert.equal(parseExpense("5", "EUR")?.currency, "EUR");
  });
});

describe("takeDate", () => {
  it("takes a date out of the note", () => {
    assert.deepEqual(takeDate("lunch 2026-12-19 office"), { day: "2026-12-19", note: "lunch office" });
  });

  it("returns no day when the note has no date", () => {
    assert.deepEqual(takeDate("lunch"), { day: null, note: "lunch" });
  });

  for (const day of ["2026-02-30", "2026-1-5"]) {
    it(`rejects ${day}`, () => assert.equal(takeDate(day), null));
  }
});

describe("parseEntry", () => {
  it("keeps a multi-word category in lower case", () => {
    assert.deepEqual(parseEntry("Кокос Вода 76к", context), {
      ok: true,
      expense: { category: "кокос вода", amount: 76_000, currency: "VND", note: "", day: "2026-12-27" },
    });
  });

  it("uses the written date", () => {
    const result = parseEntry("кофе 300 руб 2026-12-19", context);
    assert.equal(result.ok && result.expense.day, "2026-12-19");
  });

  for (const text of ["кофе", "500", "кофе 2026-12-19 300", "кофе x 1.5x"]) {
    it(`reports a format error for "${text}"`, () => {
      assert.deepEqual(parseEntry(text, context), { ok: false, reason: "format" });
    });
  }

  it("reports a date that does not exist", () => {
    assert.deepEqual(parseEntry("кофе 50к 2026-02-30", context), { ok: false, reason: "date" });
  });
});
