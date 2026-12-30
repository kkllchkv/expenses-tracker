import assert from "node:assert/strict";
import { it } from "node:test";
import { listExpenses } from "../src/expenses.ts";
import { customCategories } from "../src/categories.ts";
import { listSchedules } from "../src/schedules.ts";
import { OWNER } from "../src/users.ts";
import { createDatabase } from "../src/testing/d1.ts";

it("REQ-ACCOUNT-004 the migration gives everything saved before to the owner", async () => {
  const db = createDatabase(6);
  for (const sql of [
    "INSERT INTO expenses (day, amount, category, note) VALUES ('2026-12-27', 5, 'custom-3', 'x')",
    "INSERT INTO categories (id, name) VALUES (3, 'Cat')",
    "INSERT INTO budgets VALUES ('total', 7, 'VND')",
    "INSERT INTO schedules (name, category, amount, currency, every, start, next) VALUES ('Rent', 'home', 1, 'VND', 'month', '2026-12-31', '2026-12-31')",
  ]) await db.prepare(sql).run();
  db.migrate();
  assert.deepEqual((await listExpenses(db, OWNER, { limit: 9 })).map((row) => [row.id, row.category]), [[1, "custom-3"]]);
  assert.deepEqual(await customCategories(db, OWNER), [{ id: "custom-3", name: "Cat" }]);
  assert.equal((await listSchedules(db, OWNER))[0]!.name, "Rent");
  assert.deepEqual(await db.prepare("SELECT * FROM budgets").first(), { user_id: 1, category: "total", month: "2000-01", amount: 7, currency: "VND" });
  // A worker that is not deployed yet does not know about accounts.
  await db.prepare("INSERT INTO expenses (day, amount, category) VALUES ('2026-12-28', 6, 'home')").run();
  assert.equal((await listExpenses(db, OWNER, { limit: 9 })).length, 2);
  assert.deepEqual(await listExpenses(db, 2, { limit: 9 }), []);
});
