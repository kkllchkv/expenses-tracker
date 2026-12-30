// Monthly budgets: how much is spent and what it means (REQ-BUDGET-002, REQ-BUDGET-003, REQ-BUDGET-004).
import type { Currency } from "./currencies.ts";
import { conversionFactor, type Rates } from "./report.ts";

// The scope of the budget for all expenses together. Category ids never look like this.
export const TOTAL = "total";

const WARNING_PERCENT = 80;

// How many months after the current one can be planned.
const MONTHS_AHEAD = 12;

// "2026-12" and 1 give "2027-01".
export function shiftMonth(month: string, by: number): string {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7);
}

export function isBudgetMonth(month: string, today: string): boolean {
  const current = today.slice(0, 7);
  return month >= current && month <= shiftMonth(current, MONTHS_AHEAD);
}

export interface Budget {
  category: string;
  amount: number;
  currency: Currency;
}

export interface BudgetState {
  spent: number;
  remaining: number;
  percent: number;
  status: "ok" | "warning" | "exceeded";
}

// Rounded once, after adding up. Every needed rate has to be there.
export function sumIn(rows: { currency: Currency; total: number }[], target: Currency, rates: Rates): number {
  return Math.round(rows.reduce((sum, row) => sum + row.total * conversionFactor(row.currency, target, rates), 0));
}

export function budgetState(spent: number, limit: number): BudgetState {
  // Compared as integers: a rounded percent would move the borders.
  const near = spent * 100 >= limit * WARNING_PERCENT;
  return {
    spent,
    remaining: limit - spent,
    percent: Math.floor((spent * 100) / limit),
    status: spent > limit ? "exceeded" : near ? "warning" : "ok",
  };
}
