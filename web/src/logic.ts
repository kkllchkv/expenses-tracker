// Pure logic of the web application, without React.
import { countDays, daysUntil, isBudgetMonth, isRealDay, mondayOf, readAmount, scale, shiftMonth, TOTAL, totalsByCurrency, typedAmount, type Currency, type Every } from "../../core/src/index.ts";
import type { MonthBudgets, PlannedPayment } from "./api.ts";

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

export const EVERY_TEXT: Record<Every, string> = { once: "Once", week: "Every week", month: "Every month", year: "Every year" };

export const monthTitle = (month: string, style: "long" | "short" = "long"): string =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: style, year: "numeric" });

export function dueText(day: string, today: string): string {
  const days = daysUntil(day, today);
  if (days < 0) return "Overdue";
  return days === 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`;
}

export const shortDay = (day: string): string =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });

export const weekday = (day: string): string =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long" });

// "2026-12-28" is "28/12".
export const axisDay = (day: string): string => day.split("-").slice(1).reverse().map(Number).join("/");

export const monthName = (day: string): string =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "long" });

// The days named under the chart of a month: 1, 5, 10 and so on.
export const monthTicks = (from: string, to: string): string[] =>
  [1, 5, 10, 15, 20, 25, 30].map((day) => `${from.slice(0, 8)}${String(day).padStart(2, "0")}`).filter((day) => day <= to);

// The year is named only when it is not the current one.
export const shortDayNear = (day: string, today: string): string =>
  day.slice(0, 4) === today.slice(0, 4) ? shortDay(day).replace(/, \d+$/, "") : shortDay(day);

export type ReportPeriod = "day" | "week" | "month";

export function chartRange(period: ReportPeriod, today: string): { from: string; to: string } {
  if (period === "month") return periodRange("month", today) as { from: string; to: string };
  const start = new Date(`${today}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - 6);
  return { from: start.toISOString().slice(0, 10), to: today };
}

// The server gives a limited number of records at a time, a long month has more.
export async function readAll<T>(load: (page: number) => Promise<{ items: T[]; total: number }>): Promise<T[]> {
  const all: T[] = [];
  for (let page = 1; ; page += 1) {
    const { items, total } = await load(page);
    all.push(...items);
    if (!items.length || all.length >= total) return all;
  }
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

// The day under a point of the chart. Every day has an equal part of the width.
export function dayAt(x: number, area: { x: number; width: number }, days: string[]): string | null {
  return days[Math.floor(((x - area.x) / area.width) * days.length)] ?? null;
}

// The records behind one bar, the largest first. "shown" is the amount in the currency of the chart.
export function dayDetails(records: Expense[], day: string, currency: Currency, rates: Rate[]) {
  return records
    .filter((record) => record.day === day)
    .flatMap((record) => {
      const shown = convert(record.amount, record.currency, currency, rates);
      return shown === null ? [] : [{ ...record, shown }];
    })
    .sort((a, b) => b.shown - a.shown);
}

// Does not break the line. The narrow one, U+202F, is hardly seen in small text.
const GROUP_SPACE = "\u00a0";

// The amount as it is shown while typing: "500000000" is "500 000 000". Everything after the first digits stays.
export const groupAmount = (amount: string): string =>
  amount.replace(/^\d+/, (digits) => digits.replace(/\B(?=(\d{3})+$)/g, GROUP_SPACE));

// Reads the shown text after a change back into an amount without spaces, and finds the place of the cursor.
export function typeAmount(before: string, text: string, caret: number, forward: boolean): { amount: string; caret: number } {
  let amount = text.replace(/\s/g, "");
  // Characters on the left of the cursor.
  let left = text.slice(0, caret).replace(/\s/g, "").length;
  // Only a space was removed. It would come back at once, so the character behind it goes.
  if (amount === before && text.length < groupAmount(before).length) {
    if (!forward) left = Math.max(left - 1, 0);
    amount = amount.slice(0, left) + amount.slice(left + 1);
  }
  const shown = groupAmount(amount);
  let at = 0;
  for (let passed = 0; passed < left; at++) if (shown[at] !== GROUP_SPACE) passed++;
  return { amount, caret: at };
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

// The list of expenses that are not saved yet (REQ-UI-012).

// Takes one expense out to edit it. The expense of the form, if there is one, gets its place.
export function moveToForm(list: CheckedExpense[], index: number, current?: CheckedExpense) {
  const chosen = list[index];
  return {
    list: list.flatMap((item, i) => (i !== index ? [item] : current ? [current] : [])),
    form: { ...chosen, amount: typedAmount(chosen.amount, chosen.currency) } as ExpenseForm,
  };
}

export const sumText = (list: CheckedExpense[]): string =>
  totalsByCurrency(list).map(({ currency, total }) => formatAmount(total, currency)).join(" + ");

export const storeList = (items: CheckedExpense[], session: string): string => JSON.stringify({ session, items });

// Another session, so maybe another person, gets nothing.
export function readStoredList(text: string | null, session: string | null): CheckedExpense[] {
  try {
    const stored = JSON.parse(text ?? "null");
    return session && stored?.session === session && Array.isArray(stored.items) ? stored.items : [];
  } catch {
    return [];
  }
}

const BOARD_MONTHS = 3;

// The months that can be planned, as the board shows them side by side. The last page is shorter.
export function boardPages(today: string): string[][] {
  const pages: string[][] = [];
  for (let month = today.slice(0, 7); isBudgetMonth(month, today); month = shiftMonth(month, 1)) {
    const last = pages.at(-1);
    if (last && last.length < BOARD_MONTHS) last.push(month);
    else pages.push([month]);
  }
  return pages;
}

// The month as it will be when a single payment goes from one month to another: the blocks and the total.
export function previewMove(data: MonthBudgets, move: { payment: PlannedPayment; from: string; to: string }, rates: Rate[]): MonthBudgets {
  const { payment, from, to } = move;
  if (from === to || (data.month !== from && data.month !== to)) return data;
  const comes = data.month === to;
  const others = data.payments.filter((other) => other.id !== payment.id || other.due !== payment.due);
  const items = data.items.map((item) => {
    if (item.category !== TOTAL || !payment.reserved) return item;
    const amount = convert(payment.amount, payment.currency, item.currency, [...data.rates, ...rates]);
    return amount === null ? item : { ...item, planned: item.planned + (comes ? amount : -amount) };
  });
  return { ...data, items, payments: comes ? [...others, payment] : others };
}
