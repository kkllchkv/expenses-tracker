import assert from "node:assert/strict";
import { it } from "node:test";
import { insertExpense } from "../src/expenses.ts";
import { OWNER } from "../src/users.ts";
import { createDatabase } from "../src/testing/d1.ts";

const expense = { day: "2026-12-27", amount: 1, currency: "VND", category: "a", note: "" } as const;

it("skips a repeated Telegram update", async () => {
  const db = createDatabase();
  assert.ok(await insertExpense(db, OWNER, expense, 5));
  assert.equal(await insertExpense(db, OWNER, expense, 5), null);
});

it("fails loudly when the database is not migrated", async () => {
  await assert.rejects(insertExpense(createDatabase(1), OWNER, expense, null), /user_id/);
});
