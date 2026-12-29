import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addCategory, classify, customCategories, removeCategory } from "../src/categories.ts";
import { insertExpense, listExpenses } from "../src/expenses.ts";
import { OWNER } from "../src/users.ts";
import { createDatabase } from "../src/testing/d1.ts";

const base = { day: "2026-12-27", amount: 1, currency: "VND" } as const;

describe("REQ-RECORD-003 migration to categories", () => {
  it("keeps every record and moves the old category into the comment", async () => {
    const db = createDatabase(2);
    for (const [category, note] of [["кофе", ""], ["taxi", "home"]]) {
      await db.prepare("INSERT INTO expenses (day, amount, category, note) VALUES (?, 1, ?, ?)").bind(base.day, category, note).run();
    }
    db.migrate();
    assert.deepEqual(
      (await listExpenses(db, OWNER, { limit: 10 })).map((r) => [r.id, r.category, r.note, r.amount]),
      [[2, "other", "taxi home", 1], [1, "other", "кофе", 1]],
    );
  });
});

describe("REQ-ENTRY-006 classify", () => {
  const typed = (category: string, note = "") => ({ ...base, category, note });

  it("turns the words of a line into a category and a comment", async () => {
    assert.deepEqual(await classify(createDatabase(), OWNER, typed("кокосовая вода", "у моря")), {
      ...base, category: "drinks", note: "кокосовая вода у моря",
    });
  });

  it("repeats the category of the latest record with the same comment", async () => {
    const db = createDatabase();
    await insertExpense(db, OWNER, { ...base, category: "health", note: "кофе" }, null);
    await insertExpense(db, OWNER, { ...base, category: "gifts", note: "кофе" }, null);
    assert.equal((await classify(db, OWNER, typed("кофе"))).category, "gifts");
  });

  it("ignores a record left in other", async () => {
    const db = createDatabase();
    await insertExpense(db, OWNER, { ...base, category: "other", note: "кофе" }, null);
    assert.equal((await classify(db, OWNER, typed("кофе"))).category, "drinks");
  });
});

describe("REQ-CATEGORY-001 own categories", () => {
  it("lists the newest first and uses them for a text line", async () => {
    const db = createDatabase();
    await addCategory(db, OWNER, "Cat");
    await addCategory(db, OWNER, "Кофейня");
    assert.deepEqual(await customCategories(db, OWNER), [{ id: "custom-2", name: "Кофейня" }, { id: "custom-1", name: "Cat" }]);
    assert.equal((await classify(db, OWNER, { ...base, category: "food for cat", note: "" })).category, "custom-1");
  });

  it("rejects a used name in any letter case", async () => {
    const db = createDatabase();
    await addCategory(db, OWNER, "Кофейня");
    for (const name of ["кофейня", "DRINKS", "напитки", "uncategorized"]) assert.equal(await addCategory(db, OWNER, name), null);
  });

  it("removes only an unused own category", async () => {
    const db = createDatabase();
    await addCategory(db, OWNER, "Cat");
    await insertExpense(db, OWNER, { ...base, category: "custom-1", note: "" }, null);
    assert.equal(await removeCategory(db, OWNER, "custom-1"), "used");
    await db.prepare("DELETE FROM expenses").run();
    assert.equal(await removeCategory(db, OWNER, "custom-1"), "removed");
    assert.equal(await removeCategory(db, OWNER, "custom-1"), "missing");
    assert.equal(await removeCategory(db, OWNER, "drinks"), "missing");
  });

  it("does not give the id of a removed category to a new one", async () => {
    const db = createDatabase();
    await addCategory(db, OWNER, "Cat");
    await removeCategory(db, OWNER, "custom-1");
    assert.equal((await addCategory(db, OWNER, "Dog"))!.id, "custom-2");
  });
});
