import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { daysUntil, duesUntil, nextAfter, scheduleStatus, type Every } from "../src/schedules.ts";

describe("REQ-SCHEDULE-002 days", () => {
  const series = (start: string, every: Every, count: number) => {
    const days = [start];
    while (days.length <= count) days.push(nextAfter(start, every, days.at(-1)!));
    return days.slice(1);
  };
  const cases: [string, Every, string[]][] = [
    ["2026-12-29", "week", ["2027-01-05", "2027-01-12"]],
    ["2027-01-15", "month", ["2027-02-15", "2027-03-15"]],
    ["2026-12-31", "month", ["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31"]],
    ["2027-12-30", "month", ["2028-01-30", "2028-02-29", "2028-03-30"]],
    ["2028-02-29", "year", ["2029-02-28", "2030-02-28", "2031-02-28", "2032-02-29"]],
    ["2026-12-31", "year", ["2027-12-31"]],
  ];
  for (const [start, every, expected] of cases) {
    it(`every ${every} from ${start}`, () => assert.deepEqual(series(start, every, expected.length), expected));
  }
});

describe("REQ-SCHEDULE-004 status", () => {
  for (const [next, status, days] of [
    ["2026-12-28", "overdue", -1],
    ["2026-12-29", "today", 0],
    ["2026-12-30", "soon", 1],
    ["2027-01-01", "soon", 3],
    ["2027-01-02", "later", 4],
  ] as const) {
    it(`${next} is ${status}`, () => {
      assert.equal(scheduleStatus(next, "2026-12-29"), status);
      assert.equal(daysUntil(next, "2026-12-29"), days);
    });
  }
});

describe("REQ-BUDGET-005 days of planned payments", () => {
  const dues = (start: string, every: Every, next: string, to: string) => duesUntil({ start, every, next }, to);

  it("starts with the next payment and includes the last day", () => {
    assert.deepEqual(dues("2026-12-01", "week", "2026-12-15", "2026-12-29"), ["2026-12-15", "2026-12-22", "2026-12-29"]);
    assert.deepEqual(dues("2026-10-31", "month", "2026-11-30", "2027-02-28"), ["2026-11-30", "2026-12-31", "2027-01-31", "2027-02-28"]);
    assert.deepEqual(dues("2026-12-31", "year", "2026-12-31", "2026-12-31"), ["2026-12-31"]);
  });

  it("is empty when the next payment is later", () => assert.deepEqual(dues("2026-12-31", "month", "2027-01-31", "2027-01-30"), []));
});
