// All dates are YYYY-MM-DD strings. "Today" is the day in Vietnam.
export const TIME_ZONE = "Asia/Ho_Chi_Minh";

export function dayOf(unixSeconds: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(new Date(unixSeconds * 1000));
}

export function mondayOf(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

export function isRealDay(day: string): boolean {
  const date = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

// 2026-1-5 -> 2026-01-05
export function normalizeDay(day: string): string {
  return day.split("-").map((part) => part.padStart(2, "0")).join("-");
}

export interface MonthRange {
  key: string;
  from: string;
  to: string;
  // Last day counted in the daily average: a current month only counts elapsed days.
  until: string;
}

export function monthRange(month: string, today: string): MonthRange | null {
  const [year, number] = month.split("-").map(Number);
  if (!(number >= 1 && number <= 12)) return null;
  const key = `${year}-${String(number).padStart(2, "0")}`;
  const lastDay = new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
  return { key, from: `${key}-01`, to: `${key}-31`, until: today < lastDay ? today : lastDay };
}
