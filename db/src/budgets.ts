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
export async function saveBudget(db: Database, user: number, budget: Budget): Promise<Budget | null> {
  const { category, amount, currency } = budget;
  if (category !== TOTAL && !(await isAvailable(db, user, category))) return null;
  return db
    .prepare(
      "INSERT INTO budgets (user_id, category, amount, currency) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, category) DO UPDATE SET amount = excluded.amount, currency = excluded.currency RETURNING category, amount, currency",
    )
    .bind(user, category, amount, currency)
    .first();
}

export async function removeBudget(db: Database, user: number, category: string): Promise<boolean> {
  const { meta } = await db.prepare("DELETE FROM budgets WHERE user_id = ? AND category = ?").bind(user, category).run();
  return meta.changes > 0;
}

// For the test environment only.
export async function deleteAllBudgets(db: Database): Promise<void> {
  await db.prepare("DELETE FROM budgets").run();
}

// Budgets of the month that contains "today", "total" first.
export async function loadBudgets(db: Database, user: number, today: string, fetchRates: FetchRates): Promise<LoadedBudgets> {
  const month = monthRange(today.slice(0, 7), today)!;
  const { results } = await db.prepare("SELECT category, amount, currency FROM budgets WHERE user_id = ?").bind(user).all();
  const saved: Budget[] = results;
  const order = [TOTAL, ...listCategories(await customCategories(db, user)).map((category) => category.id)];
  const budgets = order.flatMap((id) => saved.filter((budget) => budget.category === id));
  if (!budgets.length) return { status: "ok", month: month.key, items: [], rates: [] };

  const sums = await sumsByCategory(db, user, month.from, month.to, month.to);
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
