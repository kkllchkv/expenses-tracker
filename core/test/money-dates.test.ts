import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dayOf, isRealDay, mondayOf, monthRange } from "../src/dates.ts";

describe("dates", () => {
  it("counts the day in Ho Chi Minh City", () => {
    // 2026-12-26 17:00 UTC is already the 27th in Vietnam
    assert.equal(dayOf(Date.UTC(2026, 11, 26, 16, 59, 59) / 1000), "2026-12-26");
    assert.equal(dayOf(Date.UTC(2026, 11, 26, 17, 0, 0) / 1000), "2026-12-27");
  });

  it("starts the week on Monday", () => {
    assert.equal(mondayOf("2026-12-27"), "2026-12-21");
    assert.equal(mondayOf("2026-12-21"), "2026-12-21");
    assert.equal(mondayOf("2027-01-01"), "2026-12-28");
  });

  it("checks that the day exists", () => {
    assert.equal(isRealDay("2028-02-29"), true);
    assert.equal(isRealDay("2026-02-29"), false);
  });

  it("divides the current month by the elapsed days only", () => {
    assert.deepEqual(monthRange("2026-12", "2026-12-27"), {
      key: "2026-12", from: "2026-12-01", to: "2026-12-31", until: "2026-12-27",
    });
  });

  it("divides a past month by all of its days", () => {
    assert.equal(monthRange("2026-11", "2026-12-27")?.until, "2026-11-30");
  });

  it("ends a month on its last day", () => {
    for (const day of ["2027-02-28", "2028-02-29", "2027-04-30", "2027-01-31"]) {
      assert.equal(monthRange(day.slice(0, 7), "2026-12-27")?.to, day);
    }
  });

  it("rejects a month that does not exist", () => {
    assert.equal(monthRange("2026-13", "2026-12-27"), null);
  });
});
