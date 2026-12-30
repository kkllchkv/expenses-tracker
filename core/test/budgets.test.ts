import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { budgetState, isBudgetMonth, shiftMonth, sumIn } from "../src/budgets.ts";

describe("REQ-BUDGET-003 status", () => {
  const cases: [number, number, string, number][] = [
    [0, 1000, "ok", 0],
    [799, 1000, "ok", 79],
    [800, 1000, "warning", 80],
    [1000, 1000, "warning", 100],
    [1001, 1000, "exceeded", 100],
    [2500, 1000, "exceeded", 250],
    // 80% of 3 is 2.4: no whole unit is lost in the comparison
    [2, 3, "ok", 66],
    [3, 3, "warning", 100],
  ];
  for (const [spent, limit, status, percent] of cases) {
    it(`${spent} of ${limit} is ${status}, ${percent}%`, () => {
      assert.deepEqual(budgetState(spent, limit, 0), { spent, planned: 0, remaining: limit - spent, percent, status });
    });
  }
});

describe("REQ-BUDGET-005 planned payments in the status", () => {
  const cases: [number, number, string, number, number][] = [
    // spent, planned, status, percent, remaining; the limit is 1000
    [0, 799, "ok", 79, 201],
    [500, 300, "warning", 80, 200],
    [500, 500, "warning", 100, 0],
    [500, 501, "short", 100, -1],
    [1000, 1, "short", 100, -1],
    [1001, 0, "exceeded", 100, -1],
    [1001, 500, "exceeded", 150, -501],
  ];
  for (const [spent, planned, status, percent, remaining] of cases) {
    it(`${spent} spent and ${planned} planned is ${status}`, () => {
      assert.deepEqual(budgetState(spent, 1000, planned), { spent, planned, remaining, percent, status });
    });
  }
});

describe("REQ-BUDGET-002 spending", () => {
  it("converts other currencies and rounds once", () => {
    const rows = [{ currency: "VND", total: 100 }, { currency: "USD", total: 150 }] as const;
    assert.equal(sumIn([...rows], "VND", { USD: 25_000 }), 37_600); // $1.50 = 37 500
    assert.equal(sumIn([{ currency: "VND", total: 1 }, { currency: "VND", total: 1 }], "RUB", { VND: 0.0025 }), 1); // 0.25 + 0.25 kopecks
  });

  it("is zero without records", () => assert.equal(sumIn([], "VND", {}), 0));
});

describe("REQ-BUDGET-004 months", () => {
  it("moves over the end of a year", () => {
    assert.equal(shiftMonth("2026-12", 1), "2027-01");
    assert.equal(shiftMonth("2027-01", -1), "2026-12");
    assert.equal(shiftMonth("2026-12", 12), "2027-12");
  });

  it("allows the current month and 12 after it", () => {
    const allowed = ["2026-11", "2026-12", "2027-01", "2027-12", "2028-01"].map((month) => isBudgetMonth(month, "2026-12-31"));
    assert.deepEqual(allowed, [false, true, true, true, false]);
  });
});
