import {
  duesUntil,
  earliestMonth,
  followingDay,
  moveFollowing,
  moveOne,
  type Currency,
  type Every,
  type ScheduleFields,
  type Series,
} from "../../core/src/index.ts";
import { hasRoom, roomIn, roomValues } from "./access.ts";
import { EXPENSE_COLUMNS, type Database, type ExpenseRow } from "./expenses.ts";

export interface ScheduleRow extends ScheduleFields {
  id: number;
}

export type Handled =
  // No schedule after a single payment.
  | { status: "ok"; schedule: ScheduleRow | null; expense: ExpenseRow | null }
  | { status: "missing" | "not_next" | "full" };

const COLUMNS = "id, name, category, amount, currency, every, next";

// The row as it is saved, with the lists of days.
const ALL = `${COLUMNS}, start, gone, off`;
type SavedSchedule = ScheduleRow & Series & { off: string[] };

const read = (row: any): SavedSchedule => ({ ...row, gone: JSON.parse(row.gone), off: JSON.parse(row.off) });

export async function listSchedules(db: Database, user: number): Promise<ScheduleRow[]> {
  const { results } = await db.prepare(`SELECT ${COLUMNS} FROM schedules WHERE user_id = ? ORDER BY next, id`).bind(user).all();
  return results;
}

export interface PlannedPayment {
  // Of the schedule. Several payments of a month may have the same one.
  id: number;
  name: string;
  category: string;
  due: string;
  amount: number;
  currency: Currency;
  every: Every;
  // Whether it takes money from the budgets.
  reserved: boolean;
  // Only the next payment of a schedule can be paid.
  isNext: boolean;
  // The first month it can be moved to with the following ones.
  earliest: string;
}

// Every payment up to the last day of "range" that is not paid yet, by day.
// Overdue ones belong to the current month, because that is where they will be paid.
export async function plannedPayments(
  db: Database,
  user: number,
  range: { key: string; from: string; to: string },
  today: string,
): Promise<PlannedPayment[]> {
  const { results } = await db
    .prepare(`SELECT ${ALL} FROM schedules WHERE user_id = ? AND next <= ? ORDER BY id`)
    .bind(user, range.to)
    .all();
  const from = range.key === today.slice(0, 7) ? "" : range.from;
  return results
    .map(read)
    .flatMap((row: SavedSchedule) =>
      duesUntil(row, range.to)
        .filter((due) => due >= from)
        .map((due) => ({
          id: row.id,
          name: row.name,
          category: row.category,
          due,
          amount: row.amount,
          currency: row.currency,
          every: row.every,
          reserved: !row.off.includes(due),
          isNext: due === row.next,
          earliest: earliestMonth(row, due, today),
        })),
    )
    .sort((a: PlannedPayment, b: PlannedPayment) => a.due.localeCompare(b.due));
}

// Null when the account has no room.
export async function addSchedule(db: Database, user: number, fields: ScheduleFields): Promise<ScheduleRow | null> {
  const { name, category, amount, currency, every, next } = fields;
  return db
    .prepare(
      `INSERT INTO schedules (user_id, name, category, amount, currency, every, start, next) SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE ${roomIn("schedules")} RETURNING ${COLUMNS}`,
    )
    .bind(user, name, category, amount, currency, every, next, next, ...roomValues(user, 1))
    .first();
}

async function find(db: Database, user: number, id: number): Promise<SavedSchedule | null> {
  const row = await db.prepare(`SELECT ${ALL} FROM schedules WHERE user_id = ? AND id = ?`).bind(user, id).first();
  return row && read(row);
}

// Null when there is no such schedule.
export async function updateSchedule(db: Database, user: number, id: number, changes: Partial<ScheduleFields>): Promise<ScheduleRow | null> {
  const saved = await find(db, user, id);
  if (!saved) return null;
  const { name, category, amount, currency, every, next } = { ...saved, ...changes };
  const start = next === saved.next && every === saved.every ? saved.start : next;
  // Another rhythm has other days. The next payment is always planned and keeps its switch.
  const same = every === saved.every;
  const gone = same ? saved.gone.filter((day) => day !== next) : [];
  const off = (same ? saved.off : []).filter((day) => day !== saved.next && day !== next);
  if (saved.off.includes(saved.next)) off.push(next);
  return db
    .prepare(
      `UPDATE schedules SET name = ?, category = ?, amount = ?, currency = ?, every = ?, start = ?, next = ?, gone = ?, off = ? WHERE user_id = ? AND id = ? RETURNING ${COLUMNS}`,
    )
    .bind(name, category, amount, currency, every, start, next, JSON.stringify(gone), JSON.stringify(off), user, id)
    .first();
}

export async function removeSchedule(db: Database, user: number, id: number): Promise<boolean> {
  const { meta } = await db.prepare("DELETE FROM schedules WHERE user_id = ? AND id = ?").bind(user, id).run();
  return meta.changes > 0;
}

// Moves the schedule to the following payment, a single one is removed. With "paidOn" also saves the expense.
// Both statements check "next" and run in one transaction, so two requests cannot pay twice.
export async function handlePayment(db: Database, user: number, id: number, due: string, paidOn: string | null): Promise<Handled> {
  const saved = await find(db, user, id);
  if (!saved) return { status: "missing" };
  if (saved.next !== due) return { status: "not_next" };
  // Checked apart from the saving: a payment must not move on without its record.
  if (paidOn && !(await hasRoom(db, user, "expenses", 1))) return { status: "full" };

  const following = followingDay(saved, due);
  const move = following
    ? db
        .prepare(`UPDATE schedules SET next = ? WHERE user_id = ? AND id = ? AND next = ? RETURNING ${COLUMNS}`)
        .bind(following, user, id, due)
    : db.prepare(`DELETE FROM schedules WHERE user_id = ? AND id = ? AND next = ? RETURNING ${COLUMNS}`).bind(user, id, due);
  const save = db
    .prepare(
      `INSERT INTO expenses (user_id, day, amount, currency, category, note) SELECT user_id, ?, amount, currency, category, name FROM schedules WHERE user_id = ? AND id = ? AND next = ? RETURNING ${EXPENSE_COLUMNS}`,
    )
    .bind(paidOn, user, id, due);
  const answers = await db.batch(paidOn ? [save, move] : [move]);
  const schedule = answers.at(-1)!.results[0];
  if (!schedule) return { status: "not_next" };
  return { status: "ok", schedule: following ? schedule : null, expense: paidOn ? answers[0]!.results[0] : null };
}

export type Changed = "ok" | "missing" | "not_planned" | "impossible" | "full";

// The saved schedule when the day is one of its payments that are not paid yet.
async function findPlanned(db: Database, user: number, id: number, due: string): Promise<SavedSchedule | "missing" | "not_planned"> {
  const saved = await find(db, user, id);
  if (!saved) return "missing";
  return duesUntil(saved, due).includes(due) ? saved : "not_planned";
}

// Writes the days of a schedule, unless another request has changed them since "saved" was read.
const updateDays = (db: Database, user: number, saved: SavedSchedule, { start, next, gone, off }: SavedSchedule) =>
  db
    .prepare("UPDATE schedules SET start = ?, next = ?, gone = ?, off = ? WHERE user_id = ? AND id = ? AND next = ? AND gone = ? AND off = ?")
    .bind(start, next, JSON.stringify(gone), JSON.stringify(off), user, saved.id, saved.next, JSON.stringify(saved.gone), JSON.stringify(saved.off));

// Switches whether one payment takes money from the budgets.
export async function reservePayment(db: Database, user: number, id: number, due: string, reserved: boolean): Promise<Changed> {
  const saved = await findPlanned(db, user, id, due);
  if (typeof saved === "string") return saved;
  const off = saved.off.filter((day) => day !== due);
  const { meta } = await updateDays(db, user, saved, { ...saved, off: reserved ? off : [...off, due] }).run();
  return meta.changes ? "ok" : "not_planned";
}

// Moves one payment to another month, or that payment with all after it.
export async function movePayment(
  db: Database,
  user: number,
  id: number,
  { due, month, following, today }: { due: string; month: string; following: boolean; today: string },
): Promise<Changed> {
  const saved = await findPlanned(db, user, id, due);
  if (typeof saved === "string") return saved;
  if (month === due.slice(0, 7)) return "impossible";
  const isOff = saved.off.includes(due);

  if (following && saved.every !== "once") {
    const moved = moveFollowing(saved, due, month, today);
    if (!moved) return "impossible";
    const { meta } = await updateDays(db, user, saved, { ...saved, ...moved }).run();
    return meta.changes ? "ok" : "not_planned";
  }

  const { day, rest } = moveOne(saved, due, month, today);
  if (!rest) {
    const { meta } = await updateDays(db, user, saved, { ...saved, start: day, next: day, off: isOff ? [day] : [] }).run();
    return meta.changes ? "ok" : "not_planned";
  }
  if (!(await hasRoom(db, user, "schedules", 1))) return "full";
  // Both run in one transaction. The copy comes first and checks the same values, so it is made once.
  const [copied] = await db.batch([
    db
      .prepare(
        "INSERT INTO schedules (user_id, name, category, amount, currency, every, start, next, off) SELECT user_id, name, category, amount, currency, 'once', ?, ?, ? FROM schedules WHERE user_id = ? AND id = ? AND next = ? AND gone = ? AND off = ? RETURNING id",
      )
      .bind(day, day, JSON.stringify(isOff ? [day] : []), user, id, saved.next, JSON.stringify(saved.gone), JSON.stringify(saved.off)),
    updateDays(db, user, saved, { ...saved, ...rest, off: saved.off.filter((other) => other !== due) }),
  ]);
  return copied!.results.length ? "ok" : "not_planned";
}

// For the test environment only.
export async function deleteAllSchedules(db: Database): Promise<void> {
  await db.prepare("DELETE FROM schedules").run();
}
