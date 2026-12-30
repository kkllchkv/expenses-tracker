import { duesUntil, nextAfter, type Currency, type ScheduleFields } from "../../core/src/index.ts";
import { EXPENSE_COLUMNS, type Database, type ExpenseRow } from "./expenses.ts";

export interface ScheduleRow extends ScheduleFields {
  id: number;
}

export type Handled =
  | { status: "ok"; schedule: ScheduleRow; expense: ExpenseRow | null }
  | { status: "missing" | "not_next" };

const COLUMNS = "id, name, category, amount, currency, every, next";

export async function listSchedules(db: Database, user: number): Promise<ScheduleRow[]> {
  const { results } = await db.prepare(`SELECT ${COLUMNS} FROM schedules WHERE user_id = ? ORDER BY next, id`).bind(user).all();
  return results;
}

export interface PlannedPayment {
  name: string;
  category: string;
  due: string;
  amount: number;
  currency: Currency;
}

// Every payment up to the day that is not paid yet, by day. Overdue ones are included.
export async function plannedPayments(db: Database, user: number, to: string): Promise<PlannedPayment[]> {
  const { results } = await db
    .prepare(`SELECT ${COLUMNS}, start FROM schedules WHERE user_id = ? AND next <= ? ORDER BY id`)
    .bind(user, to)
    .all();
  const rows: (ScheduleRow & { start: string })[] = results;
  return rows
    .flatMap((row) => duesUntil(row, to).map((due) => ({ name: row.name, category: row.category, due, amount: row.amount, currency: row.currency })))
    .sort((a, b) => a.due.localeCompare(b.due));
}

export async function addSchedule(db: Database, user: number, fields: ScheduleFields): Promise<ScheduleRow> {
  const { name, category, amount, currency, every, next } = fields;
  return db
    .prepare(
      `INSERT INTO schedules (user_id, name, category, amount, currency, every, start, next) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING ${COLUMNS}`,
    )
    .bind(user, name, category, amount, currency, every, next, next)
    .first();
}

const find = (db: Database, user: number, id: number): Promise<(ScheduleRow & { start: string }) | null> =>
  db.prepare(`SELECT ${COLUMNS}, start FROM schedules WHERE user_id = ? AND id = ?`).bind(user, id).first();

// Null when there is no such schedule.
export async function updateSchedule(db: Database, user: number, id: number, changes: Partial<ScheduleFields>): Promise<ScheduleRow | null> {
  const saved = await find(db, user, id);
  if (!saved) return null;
  const { name, category, amount, currency, every, next } = { ...saved, ...changes };
  const start = next === saved.next && every === saved.every ? saved.start : next;
  return db
    .prepare(
      `UPDATE schedules SET name = ?, category = ?, amount = ?, currency = ?, every = ?, start = ?, next = ? WHERE user_id = ? AND id = ? RETURNING ${COLUMNS}`,
    )
    .bind(name, category, amount, currency, every, start, next, user, id)
    .first();
}

export async function removeSchedule(db: Database, user: number, id: number): Promise<boolean> {
  const { meta } = await db.prepare("DELETE FROM schedules WHERE user_id = ? AND id = ?").bind(user, id).run();
  return meta.changes > 0;
}

// Moves the schedule to the following payment. With "paidOn" also saves the expense.
// Both statements check "next" and run in one transaction, so two requests cannot pay twice.
export async function handlePayment(db: Database, user: number, id: number, due: string, paidOn: string | null): Promise<Handled> {
  const saved = await find(db, user, id);
  if (!saved) return { status: "missing" };
  if (saved.next !== due) return { status: "not_next" };

  const move = db
    .prepare(`UPDATE schedules SET next = ? WHERE user_id = ? AND id = ? AND next = ? RETURNING ${COLUMNS}`)
    .bind(nextAfter(saved.start, saved.every, due), user, id, due);
  const save = db
    .prepare(
      `INSERT INTO expenses (user_id, day, amount, currency, category, note) SELECT user_id, ?, amount, currency, category, name FROM schedules WHERE user_id = ? AND id = ? AND next = ? RETURNING ${EXPENSE_COLUMNS}`,
    )
    .bind(paidOn, user, id, due);
  const answers = await db.batch(paidOn ? [save, move] : [move]);
  const schedule = answers.at(-1)!.results[0];
  if (!schedule) return { status: "not_next" };
  return { status: "ok", schedule, expense: paidOn ? answers[0]!.results[0] : null };
}

// For the test environment only.
export async function deleteAllSchedules(db: Database): Promise<void> {
  await db.prepare("DELETE FROM schedules").run();
}
