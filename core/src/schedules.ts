// Repeating payments: which day comes next and how close it is (REQ-SCHEDULE-002, REQ-SCHEDULE-004).
import type { Currency } from "./currencies.ts";

export const EVERY = ["week", "month", "year"] as const;
export type Every = (typeof EVERY)[number];

export interface ScheduleFields {
  name: string;
  category: string;
  amount: number;
  currency: Currency;
  every: Every;
  next: string;
}

export type ScheduleStatus = "overdue" | "today" | "soon" | "later";

const SOON_DAYS = 3;

const dateOf = (day: string) => new Date(`${day}T00:00:00Z`);
const isoOf = (date: Date) => date.toISOString().slice(0, 10);

// The payment number "index" of a series, 0 is the start itself.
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
export function duesUntil({ start, every, next }: { start: string; every: Every; next: string }, to: string): string[] {
  const days: string[] = [];
  for (let index = 0; occurrence(start, every, index) <= to; index += 1) days.push(occurrence(start, every, index));
  return days.filter((day) => day >= next);
}

export const daysUntil = (day: string, today: string): number =>
  Math.round((dateOf(day).getTime() - dateOf(today).getTime()) / 86_400_000);

export function scheduleStatus(next: string, today: string): ScheduleStatus {
  const days = daysUntil(next, today);
  if (days < 0) return "overdue";
  if (days === 0) return "today";
  return days <= SOON_DAYS ? "soon" : "later";
}
