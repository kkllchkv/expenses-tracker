// SQL queries of the expenses table.
import {
  CURRENCY_CODES,
  totalsByCurrency,
  type CategorySum,
  type Currency,
  type MoneySum,
  type NewExpense,
} from "../../core/src/index.ts";
import { roomIn, roomValues } from "./access.ts";

// The part of D1 we use.
export interface Database {
  prepare(sql: string): any;
  // Runs the statements in one transaction.
  batch(statements: any[]): Promise<{ results: any[] }[]>;
}

export interface ExpenseRow {
  id: number;
  day: string;
  amount: number;
  currency: Currency;
  category: string;
  note: string;
}

export const EXPENSE_COLUMNS = "id, day, amount, currency, category, note";

// Null when the account has no room.
export async function insertExpense(db: Database, user: number, expense: NewExpense): Promise<ExpenseRow | null> {
  const { day, amount, currency, category, note } = expense;
  return db
    .prepare(
      `INSERT INTO expenses (user_id, day, amount, currency, category, note) SELECT ?, ?, ?, ?, ?, ? WHERE ${roomIn("expenses")} RETURNING ${EXPENSE_COLUMNS}`,
    )
    .bind(user, day, amount, currency, category, note, ...roomValues(user, 1))
    .first();
}

// One statement, so either all the records are saved or none. Nothing is saved without room for all of them.
const INSERT_LIST = `INSERT INTO expenses (user_id, day, amount, currency, category, note) SELECT ?, value ->> 'day', value ->> 'amount', value ->> 'currency', value ->> 'category', value ->> 'note' FROM json_each(?) WHERE ${roomIn("expenses")} ORDER BY key RETURNING ${EXPENSE_COLUMNS}`;

// Returns the records in the given order, null when the account has no room.
export async function insertExpenses(db: Database, user: number, expenses: NewExpense[]): Promise<ExpenseRow[] | null> {
  const { results } = await db.prepare(INSERT_LIST).bind(user, JSON.stringify(expenses), ...roomValues(user, expenses.length)).all();
  if (results.length < expenses.length) return null;
  // SQLite does not promise the order of RETURNING.
  return results.sort((a: ExpenseRow, b: ExpenseRow) => a.id - b.id);
}

// The category chosen the last time for the same comment.
export async function categoryOfNote(db: Database, user: number, note: string): Promise<string | null> {
  const row = await db
    .prepare("SELECT category FROM expenses WHERE user_id = ? AND note = ? AND category <> 'other' ORDER BY id DESC LIMIT 1")
    .bind(user, note)
    .first();
  return row?.category ?? null;
}

export type Sort = "newest" | "oldest" | "largest" | "smallest";

// Everything is optional and works together. "min" and "max" make sense with a currency only.
export interface ExpenseFilter {
  from?: string;
  to?: string;
  category?: string;
  q?: string;
  // Categories whose name contains "q": their records are found as well.
  qCategories?: string[];
  currency?: Currency;
  min?: number;
  max?: number;
}

export interface ExpensePage {
  sort?: Sort;
  limit: number;
  page?: number;
}

export interface ExpenseSummary {
  total: number;
  sums: MoneySum[];
  days: Map<string, MoneySum[]>;
}

// LOWER() of SQLite knows Latin letters only, so the Russian ones are replaced one by one.
const lowered = [..."АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ"].reduce(
  (sql, letter) => `REPLACE(${sql}, '${letter}', '${letter.toLowerCase()}')`,
  "LOWER(note)",
);

const CURRENCY_ORDER = `CASE currency ${CURRENCY_CODES.map((code, i) => `WHEN '${code}' THEN ${i}`).join(" ")} END`;

const ORDER: Record<Sort, string> = {
  newest: "day DESC, id DESC",
  oldest: "day, id",
  largest: `${CURRENCY_ORDER}, amount DESC, day DESC, id DESC`,
  smallest: `${CURRENCY_ORDER}, amount, day DESC, id DESC`,
};

function whereOf(user: number, { from, to, category, q, qCategories = [], currency, min, max }: ExpenseFilter): { where: string; values: unknown[] } {
  const conditions: [string, unknown][] = [
    ["user_id = ?", user],
    ["day >= ?", from],
    ["day <= ?", to],
    ["category = ?", category],
    ["currency = ?", currency],
    ["amount >= ?", min],
    ["amount <= ?", max],
  ];
  const used = conditions.filter(([, value]) => value !== undefined);
  const sql = used.map(([condition]) => condition);
  const values = used.map(([, value]) => value);
  if (q !== undefined) {
    // Not LIKE: % and _ have no special meaning here.
    sql.push(`(INSTR(${lowered}, ?) > 0 OR category IN (SELECT value FROM json_each(?)))`);
    values.push(q.toLowerCase(), JSON.stringify(qCategories));
  }
  return { where: sql.join(" AND "), values };
}

export async function listExpenses(db: Database, user: number, options: ExpenseFilter & ExpensePage): Promise<ExpenseRow[]> {
  const { sort = "newest", limit, page = 1 } = options;
  const { where, values } = whereOf(user, options);
  const { results } = await db
    .prepare(`SELECT ${EXPENSE_COLUMNS} FROM expenses WHERE ${where} ORDER BY ${ORDER[sort]} LIMIT ? OFFSET ?`)
    .bind(...values, limit, (page - 1) * limit)
    .all();
  return results;
}

// Totals of everything the filter finds, whatever page is shown.
export async function summarizeExpenses(db: Database, user: number, filter: ExpenseFilter): Promise<ExpenseSummary> {
  const { where, values } = whereOf(user, filter);
  const { results } = await db
    .prepare(
      `SELECT day, currency, COUNT(*) AS n, SUM(amount) AS amount FROM expenses WHERE ${where} GROUP BY day, currency`,
    )
    .bind(...values)
    .all();
  const rows: { day: string; currency: Currency; n: number; amount: number }[] = results;
  const days = new Set(rows.map((row) => row.day));
  return {
    total: rows.reduce((sum, row) => sum + row.n, 0),
    sums: totalsByCurrency(rows),
    days: new Map([...days].map((day) => [day, totalsByCurrency(rows.filter((row) => row.day === day))])),
  };
}

export async function expensesOfDay(db: Database, user: number, day: string): Promise<ExpenseRow[]> {
  const { results } = await db.prepare(`SELECT ${EXPENSE_COLUMNS} FROM expenses WHERE user_id = ? AND day = ? ORDER BY id`).bind(user, day).all();
  return results;
}

export async function findExpense(db: Database, user: number, id: number): Promise<ExpenseRow | null> {
  return db.prepare(`SELECT ${EXPENSE_COLUMNS} FROM expenses WHERE user_id = ? AND id = ?`).bind(user, id).first();
}

// Fields that are not given keep their values. Null when there is no such record.
export async function updateExpense(db: Database, user: number, id: number, changes: Partial<NewExpense>): Promise<ExpenseRow | null> {
  const { day = null, amount = null, currency = null, category = null, note = null } = changes;
  return db
    .prepare(
      `UPDATE expenses SET day = COALESCE(?, day), amount = COALESCE(?, amount), currency = COALESCE(?, currency), category = COALESCE(?, category), note = COALESCE(?, note) WHERE user_id = ? AND id = ? RETURNING ${EXPENSE_COLUMNS}`,
    )
    .bind(day, amount, currency, category, note, user, id)
    .first();
}

export async function deleteExpense(db: Database, user: number, id: number): Promise<boolean> {
  const { meta } = await db.prepare("DELETE FROM expenses WHERE user_id = ? AND id = ?").bind(user, id).run();
  return meta.changes > 0;
}

export async function deleteDay(db: Database, user: number, day: string): Promise<number> {
  const { meta } = await db.prepare("DELETE FROM expenses WHERE user_id = ? AND day = ?").bind(user, day).run();
  return meta.changes;
}

// For the test environment only.
export async function deleteAll(db: Database): Promise<void> {
  await db.prepare("DELETE FROM expenses").run();
}

// "spent" counts the days up to "until" only.
export async function sumsByCategory(db: Database, user: number, from: string, to: string, until: string): Promise<CategorySum[]> {
  const { results } = await db
    .prepare(
      "SELECT currency, category, SUM(amount) AS total, SUM(CASE WHEN day <= ? THEN amount ELSE 0 END) AS spent FROM expenses WHERE user_id = ? AND day BETWEEN ? AND ? GROUP BY currency, category ORDER BY currency DESC, total DESC",
    )
    .bind(until, user, from, to)
    .all();
  return results;
}
