import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  daysUntil, duesUntil, earliestMonth, followingDay, moveFollowing, moveOne, nextAfter, scheduleStatus, type Every, type Series,
} from "../src/schedules.ts";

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
  const dues = (start: string, every: Every, next: string, to: string) => duesUntil({ start, every, next, gone: [] }, to);

  it("starts with the next payment and includes the last day", () => {
    assert.deepEqual(dues("2026-12-01", "week", "2026-12-15", "2026-12-29"), ["2026-12-15", "2026-12-22", "2026-12-29"]);
    assert.deepEqual(dues("2026-10-31", "month", "2026-11-30", "2027-02-28"), ["2026-11-30", "2026-12-31", "2027-01-31", "2027-02-28"]);
    assert.deepEqual(dues("2026-12-31", "year", "2026-12-31", "2026-12-31"), ["2026-12-31"]);
  });

  it("is empty when the next payment is later", () => assert.deepEqual(dues("2026-12-31", "month", "2027-01-31", "2027-01-30"), []));
});

const TODAY = "2026-12-30";
const series = (every: Every, next: string, more: Partial<Series> = {}): Series => ({ start: next, every, next, gone: [], ...more });

describe("REQ-SCHEDULE-001 a single payment", () => {
  it("has one day and nothing after it", () => {
    assert.deepEqual(duesUntil(series("once", "2027-01-20"), "2027-12-31"), ["2027-01-20"]);
    assert.deepEqual(duesUntil(series("once", "2027-01-20"), "2027-01-19"), []);
    assert.equal(followingDay(series("once", "2027-01-20"), "2027-01-20"), null);
  });
});

describe("REQ-SCHEDULE-005 moving", () => {
  const rent = series("month", "2027-01-15");
  const days = (moved: Series | null) => moved && duesUntil(moved, "2027-05-31");

  it("leaves the moved days out", () => {
    const some = { ...rent, gone: ["2027-02-15", "2027-03-15"] };
    assert.deepEqual(days(some), ["2027-01-15", "2027-04-15", "2027-05-15"]);
    assert.equal(followingDay(some, "2027-01-15"), "2027-04-15");
  });

  it("moves one payment, the others stay", () => {
    const next = moveOne(rent, "2027-01-15", "2027-02", TODAY);
    assert.equal(next.day, "2027-02-15");
    assert.deepEqual(days(next.rest), ["2027-02-15", "2027-03-15", "2027-04-15", "2027-05-15"]);
    const later = moveOne(rent, "2027-03-15", "2027-01", TODAY);
    assert.equal(later.day, "2027-01-15");
    assert.deepEqual(days(later.rest), ["2027-01-15", "2027-02-15", "2027-04-15", "2027-05-15"]);
    assert.equal(moveOne(series("once", "2027-01-20"), "2027-01-20", "2027-02", TODAY).rest, null);
  });

  for (const [due, month, day] of [
    ["2027-01-31", "2027-02", "2027-02-28"],
    ["2027-02-28", "2027-04", "2027-04-30"],
    ["2027-02-27", "2027-04", "2027-04-27"],
    ["2027-01-15", "2026-12", "2026-12-31"],
    ["2027-01-30", "2026-12", "2026-12-30"],
  ] as const) {
    it(`${due} in ${month} is ${day}`, () => assert.equal(moveOne(series("once", due), due, month, TODAY).day, day));
  }

  it("moves the next payment with all following and back", () => {
    const paused = moveFollowing(rent, "2027-01-15", "2027-03", TODAY)!;
    assert.deepEqual(days(paused), ["2027-03-15", "2027-04-15", "2027-05-15"]);
    assert.deepEqual(days(moveFollowing(paused, "2027-03-15", "2027-02", TODAY)), ["2027-02-15", "2027-03-15", "2027-04-15", "2027-05-15"]);
  });

  it("makes a pause in the middle and takes it back", () => {
    const paused = moveFollowing(rent, "2027-02-15", "2027-04", TODAY)!;
    assert.deepEqual(days(paused), ["2027-01-15", "2027-04-15", "2027-05-15"]);
    assert.deepEqual(days(moveFollowing(paused, "2027-04-15", "2027-03", TODAY)), ["2027-01-15", "2027-03-15", "2027-04-15", "2027-05-15"]);
    assert.equal(moveFollowing(paused, "2027-04-15", "2027-01", TODAY), null);
  });

  it("does not bring back a payment moved alone", () => {
    const { rest } = moveOne(rent, "2027-04-15", "2027-05", TODAY);
    assert.deepEqual(days(moveFollowing(rest!, "2027-01-15", "2027-03", TODAY)), ["2027-03-15", "2027-05-15"]);
  });

  it("keeps the 31st", () => {
    const end = series("month", "2027-03-31");
    const back = moveFollowing(end, "2027-03-31", "2027-02", TODAY)!;
    assert.deepEqual(days(back), ["2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31"]);
    assert.deepEqual(days(moveFollowing(end, "2027-03-31", "2027-04", TODAY)), ["2027-04-30", "2027-05-31"]);
  });

  it("does not start in the past", () => assert.equal(moveFollowing(rent, "2027-01-15", "2026-12", TODAY), null));

  it("moves a weekly payment forward only", () => {
    const gym = series("week", "2027-01-05");
    assert.deepEqual(days(moveFollowing(gym, "2027-01-12", "2027-05", TODAY)), ["2027-01-05", "2027-05-04", "2027-05-11", "2027-05-18", "2027-05-25"]);
    assert.equal(moveFollowing(gym, "2027-02-02", "2027-01", TODAY), null);
  });

  it("gives a yearly payment a new rhythm, from the next one only", () => {
    const domain = series("year", "2027-01-31");
    const moved = moveFollowing(domain, "2027-01-31", "2027-02", TODAY)!;
    assert.deepEqual(duesUntil(moved, "2028-12-31"), ["2027-02-28", "2028-02-28"]);
    assert.equal(moveFollowing(domain, "2028-01-31", "2028-02", TODAY), null);
  });

  it("knows the first possible month", () => {
    assert.equal(earliestMonth(rent, "2027-01-15", TODAY), "2027-01");
    assert.equal(earliestMonth(series("month", "2027-03-31"), "2027-03-31", TODAY), "2026-12");
    assert.equal(earliestMonth(rent, "2027-03-15", TODAY), "2027-03");
    assert.equal(earliestMonth({ ...rent, gone: ["2027-02-15"] }, "2027-03-15", TODAY), "2027-02");
    assert.equal(earliestMonth(series("week", "2027-02-05"), "2027-02-05", TODAY), "2027-02");
  });
});
