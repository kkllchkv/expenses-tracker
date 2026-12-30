// Planned payments: their days, how close the next one is, and moving them (REQ-SCHEDULE-002, 004, 005).
import { isBudgetMonth, shiftMonth } from "./budgets.ts";
import type { Currency } from "./currencies.ts";

export const EVERY = ["once", "week", "month", "year"] as const;
export type Every = (typeof EVERY)[number];

export interface ScheduleFields {
  name: string;
  category: string;
  amount: number;
  currency: Currency;
  every: Every;
  next: string;
}

// What the days of a schedule depend on.
export interface Series {
  start: string;
  every: Every;
  next: string;
  // Days moved away from the rhythm. The next payment is never one of them.
  gone: string[];
}

export type ScheduleStatus = "overdue" | "today" | "soon" | "later";

const SOON_DAYS = 3;

const dateOf = (day: string) => new Date(`${day}T00:00:00Z`);
const isoOf = (date: Date) => date.toISOString().slice(0, 10);

// The payment number "index" of a repeating series, 0 is the start itself.
function occurrence(start: string, every: Every, index: number): string {
  const date = dateOf(start);
  if (every === "week") {
    date.setUTCDate(date.getUTCDate() + 7 * index);
    return isoOf(date);
  }
  const month = date.getUTCMonth() + index * (every === "year" ? 12 : 1);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), month + 1, 0)).getUTCDate();
  return isoOf(new Date(Date.UTC(date.getUTCFullYear(), month, Math.min(date.getUTCDate(), lastDay))));
}

// Counted from the start and not from "day": after February 28 a series of the 31st returns to the 31st.
export function nextAfter(start: string, every: Every, day: string): string {
  let index = 1;
  while (occurrence(start, every, index) <= day) index += 1;
  return occurrence(start, every, index);
}

// Days of the payments from the next one to the given day, both included.
export function duesUntil({ start, every, next, gone }: Series, to: string): string[] {
  if (every === "once") return next <= to ? [next] : [];
  const days: string[] = [];
  for (let index = 0; occurrence(start, every, index) <= to; index += 1) days.push(occurrence(start, every, index));
  return days.filter((day) => day >= next && !gone.includes(day));
}

// Null when nothing follows.
export function followingDay({ start, every, gone }: Series, day: string): string | null {
  if (every === "once") return null;
  let next = nextAfter(start, every, day);
  while (gone.includes(next)) next = nextAfter(start, every, next);
  return next;
}

const monthOf = (day: string) => day.slice(0, 7);

function lastDayOf(month: string): string {
  const [year, number] = month.split("-").map(Number);
  return isoOf(new Date(Date.UTC(year!, number!, 0)));
}

// The same day of another month, the last one stays the last. A day that has passed also becomes the last one.
function dayIn(month: string, day: string, today: string): string {
  const last = lastDayOf(month);
  const same = `${month}-${day.slice(8)}`;
  return day === lastDayOf(monthOf(day)) || same > last || same < today ? last : same;
}

// Takes one payment out. "rest" is what stays of the schedule, null for a single payment.
export function moveOne(series: Series, due: string, month: string, today: string): { day: string; rest: Series | null } {
  const day = dayIn(month, due, today);
  if (series.every === "once") return { day, rest: null };
  return { day, rest: due === series.next ? { ...series, next: followingDay(series, due)! } : { ...series, gone: [...series.gone, due] } };
}

// Moves the payment and all after it, so nothing is planned in between. Null when it is not possible.
export function moveFollowing(series: Series, due: string, month: string, today: string): Series | null {
  const { every, next, gone } = series;
  const back = month < monthOf(due);
  if (month === monthOf(due)) return null;
  if (every === "once" || every === "year") {
    if (due !== next) return null;
    const day = dayIn(month, due, today);
    return { ...series, start: day, next: day, gone: gone.filter((other) => other !== day) };
  }
  if (back && every === "week") return null;
  const first = `${month}-01`;
  // An earlier start with the same day of the month. January has them all.
  const start = back ? `${Number(month.slice(0, 4)) - 1}-01-${series.start.slice(8)}` : series.start;
  const target = nextAfter(start, every, isoOf(new Date(dateOf(first).getTime() - 86_400_000)));
  if (!back) {
    const free = gone.filter((day) => day !== target);
    if (due === next) return { ...series, next: target, gone: free };
    return { ...series, gone: [...free, ...duesUntil(series, target).filter((day) => day >= due && day < target)] };
  }
  // The earlier payments are there already.
  if (target < today || duesUntil(series, due).some((day) => day >= target && day < due)) return null;
  return { ...series, start, next: due === next ? target : next, gone: gone.filter((day) => day < target || day >= due) };
}

// The first month the payment can be moved to together with all following ones, its own month when there is none.
export function earliestMonth(series: Series, due: string, today: string): string {
  for (let month = monthOf(today); month < monthOf(due); month = shiftMonth(month, 1)) {
    if (isBudgetMonth(month, today) && moveFollowing(series, due, month, today)) return month;
  }
  return monthOf(due);
}

export const daysUntil = (day: string, today: string): number =>
  Math.round((dateOf(day).getTime() - dateOf(today).getTime()) / 86_400_000);

export function scheduleStatus(next: string, today: string): ScheduleStatus {
  const days = daysUntil(next, today);
  if (days < 0) return "overdue";
  if (days === 0) return "today";
  return days <= SOON_DAYS ? "soon" : "later";
}
