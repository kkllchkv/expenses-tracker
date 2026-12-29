import { nextAfter, type ScheduleFields } from "../../core/src/index.ts";
import { EXPENSE_COLUMNS, type Database, type ExpenseRow } from "./expenses.ts";

export interface ScheduleRow extends ScheduleFields {
  id: number;
}

export type Handled =
  | { status: "ok"; schedule: ScheduleRow; expense: ExpenseRow | null }
  | { status: "missing" | "not_next" };

const COLUMNS = "id, name, category, amount, currency, every, next";

export async function listSchedules(db: Database): Promise<ScheduleRow[]> {
  const { results } = await db.prepare(`SELECT ${COLUMNS} FROM schedules ORDER BY next, id`).all();
  return results;
}

export async function addSchedule(db: Database, fields: ScheduleFields): Promise<ScheduleRow> {
  const { name, category, amount, currency, every, next } = fields;
  return db
    .prepare(
      `INSERT INTO schedules (name, category, amount, currency, every, start, next) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING ${COLUMNS}`,
    )
    .bind(name, category, amount, currency, every, next, next)
    .first();
}

const find = (db: Database, id: number): Promise<(ScheduleRow & { start: string }) | null> =>
  db.prepare(`SELECT ${COLUMNS}, start FROM schedules WHERE id = ?`).bind(id).first();

// Null when there is no such schedule.
export async function updateSchedule(db: Database, id: number, changes: Partial<ScheduleFields>): Promise<ScheduleRow | null> {
  const saved = await find(db, id);
  if (!saved) return null;
  const { name, category, amount, currency, every, next } = { ...saved, ...changes };
  const start = next === saved.next && every === saved.every ? saved.start : next;
  return db
    .prepare(
      `UPDATE schedules SET name = ?, category = ?, amount = ?, currency = ?, every = ?, start = ?, next = ? WHERE id = ? RETURNING ${COLUMNS}`,
    )
    .bind(name, category, amount, currency, every, start, next, id)
    .first();
}

export async function removeSchedule(db: Database, id: number): Promise<boolean> {
  const { meta } = await db.prepare("DELETE FROM schedules WHERE id = ?").bind(id).run();
  return meta.changes > 0;
}

// Moves the schedule to the following payment. With "paidOn" also saves the expense.
// Both statements check "next" and run in one transaction, so two requests cannot pay twice.
export async function handlePayment(db: Database, id: number, due: string, paidOn: string | null): Promise<Handled> {
  const saved = await find(db, id);
  if (!saved) return { status: "missing" };
  if (saved.next !== due) return { status: "not_next" };

  const move = db
    .prepare(`UPDATE schedules SET next = ? WHERE id = ? AND next = ? RETURNING ${COLUMNS}`)
    .bind(nextAfter(saved.start, saved.every, due), id, due);
  const save = db
    .prepare(
      `INSERT INTO expenses (day, amount, currency, category, note) SELECT ?, amount, currency, category, name FROM schedules WHERE id = ? AND next = ? RETURNING ${EXPENSE_COLUMNS}`,
    )
    .bind(paidOn, id, due);
  const answers = await db.batch(paidOn ? [save, move] : [move]);
  const schedule = answers.at(-1)!.results[0];
  if (!schedule) return { status: "not_next" };
  return { status: "ok", schedule, expense: paidOn ? answers[0]!.results[0] : null };
}

// For the test environment only.
export async function deleteAllSchedules(db: Database): Promise<void> {
  await db.prepare("DELETE FROM schedules").run();
}
