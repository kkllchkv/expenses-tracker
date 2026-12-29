import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classify } from "../src/categories.ts";
import { insertExpense, listExpenses } from "../src/expenses.ts";
import { createDatabase } from "../src/testing/d1.ts";

const base = { day: "2026-12-27", amount: 1, currency: "VND" } as const;

describe("REQ-RECORD-003 migration to categories", () => {
  it("keeps every record and moves the old category into the comment", async () => {
    const db = createDatabase(2);
    await insertExpense(db, { ...base, category: "кофе", note: "" }, 1);
    await insertExpense(db, { ...base, category: "taxi", note: "home" }, 2);
    db.migrate();
    assert.deepEqual(
      (await listExpenses(db, { limit: 10 })).map((r) => [r.id, r.category, r.note, r.amount]),
      [[2, "other", "taxi home", 1], [1, "other", "кофе", 1]],
    );
  });
});

describe("REQ-ENTRY-006 classify", () => {
  const typed = (category: string, note = "") => ({ ...base, category, note });

  it("turns the words of a line into a category and a comment", async () => {
    assert.deepEqual(await classify(createDatabase(), typed("кокосовая вода", "у моря")), {
      ...base, category: "drinks", note: "кокосовая вода у моря",
    });
  });

  it("repeats the category of the latest record with the same comment", async () => {
    const db = createDatabase();
    await insertExpense(db, { ...base, category: "health", note: "кофе" }, null);
    await insertExpense(db, { ...base, category: "gifts", note: "кофе" }, null);
    assert.equal((await classify(db, typed("кофе"))).category, "gifts");
  });

  it("ignores a record left in other", async () => {
    const db = createDatabase();
    await insertExpense(db, { ...base, category: "other", note: "кофе" }, null);
    assert.equal((await classify(db, typed("кофе"))).category, "drinks");
  });
});
