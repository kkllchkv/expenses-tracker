import type { Currency } from "./currencies.ts";
import { scale } from "./money.ts";

// Sums of one category in one currency. "spent" excludes days that have not happened yet.
export interface CategorySum {
  currency: Currency;
  category: string;
  total: number;
  spent: number;
}

export interface CurrencyReport {
  currency: Currency;
  categories: { category: string; total: number; share: number }[];
  total: number;
  averagePerDay: number | null;
}

// How many units of the target one unit of each source currency costs.
export type Rates = Partial<Record<Currency, number>>;

export function countDays(from: string, until: string): number {
  return (Date.parse(until) - Date.parse(from)) / 86_400_000 + 1;
}

export function currenciesToConvert(rows: CategorySum[], target: Currency): Currency[] {
  return [...new Set(rows.map((row) => row.currency))].filter((currency) => currency !== target);
}

function convert(rows: CategorySum[], target: Currency, rates: Rates): CategorySum[] {
  const merged = new Map<string, CategorySum>();
  for (const row of rows) {
    const rate = row.currency === target ? 1 : rates[row.currency]!;
    const factor = (rate * scale(target)) / scale(row.currency);
    const sum = merged.get(row.category) ?? { currency: target, category: row.category, total: 0, spent: 0 };
    sum.total += row.total * factor;
    sum.spent += row.spent * factor;
    merged.set(row.category, sum);
  }
  return [...merged.values()].sort((a, b) => b.total - a.total);
}

// Keeps the order of the rows. With a target everything is converted into it (for display only).
export function buildReport(
  rows: CategorySum[],
  options: { target?: Currency | null; rates?: Rates; days?: number },
): CurrencyReport[] {
  const { target, rates = {}, days = 0 } = options;
  const source = target ? convert(rows, target, rates) : rows;

  return [...new Set(source.map((row) => row.currency))].map((currency) => {
    const own = source.filter((row) => row.currency === currency);
    const sum = own.reduce((total, row) => total + row.total, 0);
    const spent = own.reduce((total, row) => total + row.spent, 0);
    return {
      currency,
      categories: own.map((row) => ({
        category: row.category,
        total: Math.round(row.total),
        share: Math.round((row.total / sum) * 100),
      })),
      total: Math.round(sum),
      averagePerDay: days > 0 ? Math.round(spent / days) : null,
    };
  });
}

// "1 000 ₫ = 3,19 ₽": a unit large enough for the result not to be tiny.
export function exchangeExample(source: Currency, target: Currency, rate: number): { from: number; to: number } {
  let unit = 1;
  while (unit * rate < 1 && unit < 1e9) unit *= 1000;
  return { from: unit * scale(source), to: Math.round(unit * rate * scale(target)) };
}
