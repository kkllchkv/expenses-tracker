// SQL queries of the expenses table. Used by the bot and the API.
import type { CategorySum, Currency, NewExpense } from "../../core/src/index.ts";

// The part of D1 we use.
export interface Database {
  prepare(sql: string): any;
}

export interface ExpenseRow {
  id: number;
  day: string;
  amount: number;
  currency: Currency;
  category: string;
  note: string;
}

const COLUMNS = "id, day, amount, currency, category, note";

// Null when this Telegram update is already saved. The API has no update id and passes null.
export async function insertExpense(db: Database, expense: NewExpense, updateId: number | null): Promise<ExpenseRow | null> {
  const { day, amount, currency, category, note } = expense;
  return db
    .prepare(
      `INSERT INTO expenses (update_id, day, amount, currency, category, note) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(update_id) DO NOTHING RETURNING ${COLUMNS}`,
    )
    .bind(updateId, day, amount, currency, category, note)
    .first();
}

// The category chosen the last time for the same comment.
export async function categoryOfNote(db: Database, note: string): Promise<string | null> {
  const row = await db
    .prepare("SELECT category FROM expenses WHERE note = ? AND category <> 'other' ORDER BY id DESC LIMIT 1")
    .bind(note)
    .first();
  return row?.category ?? null;
}

// Newest first.
export async function listExpenses(
  db: Database,
  filter: { from?: string; to?: string; category?: string; limit: number },
): Promise<ExpenseRow[]> {
  const { from = "0000-00-00", to = "9999-99-99", category = null, limit } = filter;
  const { results } = await db
    .prepare(
      `SELECT ${COLUMNS} FROM expenses WHERE day BETWEEN ? AND ? AND category = COALESCE(?, category) ORDER BY day DESC, id DESC LIMIT ?`,
    )
    .bind(from, to, category, limit)
    .all();
  return results;
}

export async function expensesOfDay(db: Database, day: string): Promise<ExpenseRow[]> {
  const { results } = await db.prepare(`SELECT ${COLUMNS} FROM expenses WHERE day = ? ORDER BY id`).bind(day).all();
  return results;
}

export async function findExpense(db: Database, id: number): Promise<ExpenseRow | null> {
  return db.prepare(`SELECT ${COLUMNS} FROM expenses WHERE id = ?`).bind(id).first();
}

// Fields that are not given keep their values. Null when there is no such record.
export async function updateExpense(db: Database, id: number, changes: Partial<NewExpense>): Promise<ExpenseRow | null> {
  const { day = null, amount = null, currency = null, category = null, note = null } = changes;
  return db
    .prepare(
      `UPDATE expenses SET day = COALESCE(?, day), amount = COALESCE(?, amount), currency = COALESCE(?, currency), category = COALESCE(?, category), note = COALESCE(?, note) WHERE id = ? RETURNING ${COLUMNS}`,
    )
    .bind(day, amount, currency, category, note, id)
    .first();
}

export async function deleteExpense(db: Database, id: number): Promise<boolean> {
  const { meta } = await db.prepare("DELETE FROM expenses WHERE id = ?").bind(id).run();
  return meta.changes > 0;
}

export async function countOfDay(db: Database, day: string): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM expenses WHERE day = ?").bind(day).first();
  return row.n;
}

export async function deleteDay(db: Database, day: string): Promise<number> {
  const { meta } = await db.prepare("DELETE FROM expenses WHERE day = ?").bind(day).run();
  return meta.changes;
}

// For the test environment only.
export async function deleteAll(db: Database): Promise<void> {
  await db.prepare("DELETE FROM expenses").run();
}

// "spent" counts the days up to "until" only.
export async function sumsByCategory(db: Database, from: string, to: string, until: string): Promise<CategorySum[]> {
  const { results } = await db
    .prepare(
      "SELECT currency, category, SUM(amount) AS total, SUM(CASE WHEN day <= ? THEN amount ELSE 0 END) AS spent FROM expenses WHERE day BETWEEN ? AND ? GROUP BY currency, category ORDER BY currency DESC, total DESC",
    )
    .bind(until, from, to)
    .all();
  return results;
}
