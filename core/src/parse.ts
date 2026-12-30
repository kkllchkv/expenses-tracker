import { findCurrency, type Currency } from "./currencies.ts";
import { isRealDay } from "./dates.ts";
import { scale } from "./money.ts";

export interface Amount {
  amount: number;
  currency: Currency;
  note: string;
}

export interface NewExpense extends Amount {
  category: string;
  day: string;
}

// How many expenses can be saved at once.
export const MAX_BATCH = 100;

export type ParsedEntry = { ok: true; expense: NewExpense } | { ok: false; reason: "format" | "date" };

// The lookahead stops a shorter match: without it "50.000đ" would be saved as 50.
const AMOUNT = /^([$€₽₫฿])?\s*(\d{1,3}(?:[ _.,]\d{3})+|\d+(?:[.,]\d{1,2})?)(\s*млн|[kк])?(?![\p{L}\d]|[._,]\d| \d{3}(?!\d))\s*/iu;
const GROUPED = /^\d{1,3}(?:[ _.,]\d{3})+$/;

// Reads the amount, the currency and the rest of the line.
export function parseExpense(text: string, defaultCurrency: Currency = "VND"): Amount | null {
  const match = text.match(AMOUNT);
  if (!match) return null;
  const [whole, prefix, number, suffix = ""] = match;
  let note = text.slice(whole.length);
  let currency = prefix ? findCurrency(prefix) : null;

  if (!currency) {
    const [word = ""] = note.split(/\s+/);
    currency = findCurrency(word);
    if (currency) note = note.slice(word.length).trim();
  }
  currency ??= defaultCurrency;

  // "1.500" is one and a half thousand, "1.5" is one and a half.
  const [int, fraction = ""] = GROUPED.test(number) ? [number.replace(/[ _.,]/g, "")] : number.split(/[.,]/);
  const multiplier = !suffix ? 1 : suffix.trim().toLowerCase() === "млн" ? 1_000_000 : 1000;
  // Integer arithmetic in hundredths, so there are no rounding errors.
  const hundredths = (Number(int) * 100 + Number(fraction.padEnd(2, "0"))) * multiplier;
  const amount = (hundredths * scale(currency)) / 100;
  if (!Number.isSafeInteger(amount) || amount <= 0) return null;
  return { amount, currency, note };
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

// Takes a YYYY-MM-DD word out of the note. Null when such a day does not exist.
export function takeDate(note: string): { day: string | null; note: string } | null {
  const words = note.split(/\s+/);
  const index = words.findIndex((word) => /^\d{4}-\d{1,2}-\d{1,2}$/.test(word));
  if (index === -1) return { day: null, note };
  const [day] = words.splice(index, 1);
  if (!isRealDay(day)) return null;
  return { day, note: words.join(" ") };
}

// A whole input line: "coffee 300 rub 2026-12-19".
export function parseEntry(text: string, context: { today: string; defaultCurrency: Currency }): ParsedEntry {
  const words = text.trim().split(/\s+/);
  // The category is every word before the first one that starts like a number (or $100).
  const start = words.findIndex((word) => /^[$€₽₫฿]?\d/.test(word));
  if (start < 1 || /^\d{4}-\d/.test(words[start])) return { ok: false, reason: "format" };

  const parsed = parseExpense(words.slice(start).join(" "), context.defaultCurrency);
  if (!parsed) return { ok: false, reason: "format" };
  const dated = takeDate(parsed.note);
  if (!dated) return { ok: false, reason: "date" };

  return {
    ok: true,
    expense: {
      category: words.slice(0, start).join(" ").toLowerCase(),
      amount: parsed.amount,
      currency: parsed.currency,
      note: dated.note,
      day: dated.day ?? context.today,
    },
  };
}
