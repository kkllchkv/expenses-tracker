// Pure logic of the web application, without React.
import { countDays, daysUntil, isRealDay, mondayOf, parseExpense, scale, type Currency, type Every } from "../../core/src/index.ts";

export interface Expense {
  id: number;
  day: string;
  amount: number;
  currency: Currency;
  category: string;
  note: string;
}

export interface Rate {
  from: Currency;
  to: Currency;
  rate: number;
}

export function formatAmount(amount: number, currency: Currency): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    ...(currency === "VND" ? {} : { minimumFractionDigits: 2 }),
  }).format(amount / scale(currency));
}

// Saved money as a person would type it, for a form that edits it.
export function typedAmount(amount: number, currency: Currency): string {
  const units = scale(currency);
  return units === 1 ? String(amount) : (amount / units).toFixed(2);
}

// The amount field: digits only, the currency is chosen separately. Null when it cannot be read.
export function readAmount(text: string, currency: Currency): number | null {
  const trimmed = text.trim();
  if (/^[$€₽₫฿]/.test(trimmed)) return null;
  const parsed = parseExpense(trimmed, currency);
  return parsed && parsed.currency === currency && parsed.note === "" ? parsed.amount : null;
}

// Minor units in, minor units of the target out. Null without a rate.
export function convert(amount: number, from: Currency, to: Currency, rates: Rate[]): number | null {
  if (from === to) return amount;
  const found = rates.find((rate) => rate.from === from && rate.to === to);
  return found ? Math.round((amount / scale(from)) * found.rate * scale(to)) : null;
}

export type Period = "week" | "month" | "previous" | "all";

const lastDayOf = (month: string): string => {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
};

export function periodRange(period: Period, today: string): { from?: string; to?: string } {
  if (period === "all") return {};
  if (period === "week") return { from: mondayOf(today), to: today };
  let month = today.slice(0, 7);
  if (period === "previous") {
    const [year, number] = month.split("-").map(Number);
    month = new Date(Date.UTC(year, number - 2, 1)).toISOString().slice(0, 7);
  }
  return { from: `${month}-01`, to: lastDayOf(month) };
}

export function groupByDay(records: Expense[]): [string, Expense[]][] {
  const days = new Map<string, Expense[]>();
  for (const record of records) days.set(record.day, [...(days.get(record.day) ?? []), record]);
  return [...days];
}

export interface AmountRange {
  currency?: Currency;
  min?: number;
  max?: number;
}

// The amount filter of the history. An empty field is no border, a wrong one switches the filter off.
export function checkAmountRange(from: string, to: string, currency: Currency) {
  const errors: { from?: string; to?: string } = {};
  const range: AmountRange = {};
  const min = from.trim() ? readAmount(from, currency) : undefined;
  const max = to.trim() ? readAmount(to, currency) : undefined;
  if (min === null) errors.from = "Enter an amount, for example 50k";
  if (max === null) errors.to = "Enter an amount, for example 50k";
  if (min && max && min > max) errors.to = 'Less than "From"';
  if (!errors.from && !errors.to && (min || max)) {
    range.currency = currency;
    if (min) range.min = min;
    if (max) range.max = max;
  }
  return { errors, range };
}

export const EVERY_TEXT: Record<Every, string> = { week: "Every week", month: "Every month", year: "Every year" };

export function dueText(day: string, today: string): string {
  const days = daysUntil(day, today);
  if (days < 0) return "Overdue";
  return days === 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`;
}

export const shortDay = (day: string): string =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });

export type ReportPeriod = "day" | "week" | "month";

export function chartRange(period: ReportPeriod, today: string): { from: string; to: string } {
  if (period === "month") return periodRange("month", today) as { from: string; to: string };
  const start = new Date(`${today}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - 6);
  return { from: start.toISOString().slice(0, 10), to: today };
}

// One point per day of the range, in one currency. Records that cannot be converted are skipped.
export function sumByDay(records: Expense[], from: string, to: string, currency: Currency, rates: Rate[]) {
  return Array.from({ length: countDays(from, to) }, (_, i) => {
    const date = new Date(`${from}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + i);
    const day = date.toISOString().slice(0, 10);
    const total = records
      .filter((record) => record.day === day)
      .reduce((sum, record) => sum + (convert(record.amount, record.currency, currency, rates) ?? 0), 0);
    return { day, total };
  });
}

export interface ExpenseForm {
  amount: string;
  category: string;
  currency: Currency;
  day: string;
  note: string;
}

export type FormErrors = Partial<Record<"amount" | "category" | "day", string>>;

export type CheckedExpense = Omit<ExpenseForm, "amount"> & { amount: number };

// Shared by the quick add row and the "Add expense" window.
export function checkExpense(form: ExpenseForm) {
  const amount = readAmount(form.amount, form.currency);
  const errors: FormErrors = {};
  if (amount === null) errors.amount = "Enter an amount, for example 50000 or 50k";
  if (!form.category) errors.category = "Choose a category";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.day) || !isRealDay(form.day)) errors.day = "Choose a date";
  return Object.keys(errors).length ? { errors } : { expense: { ...form, amount: amount! } };
}
