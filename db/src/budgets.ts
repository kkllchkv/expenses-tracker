import {
  budgetState,
  currenciesToConvert,
  listCategories,
  monthRange,
  sumIn,
  TOTAL,
  type Budget,
  type BudgetState,
  type Currency,
} from "../../core/src/index.ts";
import { customCategories, isAvailable } from "./categories.ts";
import { sumsByCategory, type Database } from "./expenses.ts";
import type { FetchRates } from "./report.ts";

export type LoadedBudgets =
  | { status: "ok"; month: string; items: (Budget & BudgetState)[]; rates: { from: Currency; to: Currency; rate: number }[] }
  | { status: "rates_unavailable" };

// Null when nothing can be limited under this id.
export async function saveBudget(db: Database, budget: Budget): Promise<Budget | null> {
  const { category, amount, currency } = budget;
  if (category !== TOTAL && !(await isAvailable(db, category))) return null;
  return db
    .prepare(
      "INSERT INTO budgets (category, amount, currency) VALUES (?, ?, ?) ON CONFLICT(category) DO UPDATE SET amount = excluded.amount, currency = excluded.currency RETURNING category, amount, currency",
    )
    .bind(category, amount, currency)
    .first();
}

export async function removeBudget(db: Database, category: string): Promise<boolean> {
  const { meta } = await db.prepare("DELETE FROM budgets WHERE category = ?").bind(category).run();
  return meta.changes > 0;
}

// For the test environment only.
export async function deleteAllBudgets(db: Database): Promise<void> {
  await db.prepare("DELETE FROM budgets").run();
}

// Budgets of the month that contains "today", "total" first.
export async function loadBudgets(db: Database, today: string, fetchRates: FetchRates): Promise<LoadedBudgets> {
  const month = monthRange(today.slice(0, 7), today)!;
  const { results } = await db.prepare("SELECT category, amount, currency FROM budgets").all();
  const saved: Budget[] = results;
  const order = [TOTAL, ...listCategories(await customCategories(db)).map((category) => category.id)];
  const budgets = order.flatMap((id) => saved.filter((budget) => budget.category === id));
  if (!budgets.length) return { status: "ok", month: month.key, items: [], rates: [] };

  const sums = await sumsByCategory(db, month.from, month.to, month.to);
  const rowsOf = (budget: Budget) => sums.filter((row) => budget.category === TOTAL || row.category === budget.category);

  const used: { from: Currency; to: Currency; rate: number }[] = [];
  const spent = new Map<Budget, number>();
  // One request for rates per currency of the budgets.
  for (const target of new Set(budgets.map((budget) => budget.currency))) {
    const own = budgets.filter((budget) => budget.currency === target);
    const sources = currenciesToConvert(own.flatMap(rowsOf), target);
    const rates = sources.length ? await fetchRates(target, sources) : {};
    if (!rates) return { status: "rates_unavailable" };
    for (const budget of own) spent.set(budget, sumIn(rowsOf(budget), target, rates));
    used.push(...sources.map((from) => ({ from, to: target, rate: rates[from]! })));
  }
  const items = budgets.map((budget) => ({ ...budget, ...budgetState(spent.get(budget)!, budget.amount) }));
  return { status: "ok", month: month.key, items, rates: used };
}
