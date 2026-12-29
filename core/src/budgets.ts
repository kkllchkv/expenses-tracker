// Monthly budgets: how much is spent and what it means (REQ-BUDGET-002, REQ-BUDGET-003).
import type { Currency } from "./currencies.ts";
import { conversionFactor, type Rates } from "./report.ts";

// The scope of the budget for all expenses together. Category ids never look like this.
export const TOTAL = "total";

const WARNING_PERCENT = 80;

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
