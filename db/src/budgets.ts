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
import { plannedPayments, type PlannedPayment } from "./schedules.ts";

export type LoadedBudget = Budget & BudgetState & { payments: Omit<PlannedPayment, "category">[] };

export type LoadedBudgets =
  | { status: "ok"; month: string; items: LoadedBudget[]; rates: { from: Currency; to: Currency; rate: number }[] }
  | { status: "rates_unavailable" };

// Works from the month until the next saved one. Null when nothing can be limited under this id.
export async function saveBudget(db: Database, user: number, month: string, budget: Budget): Promise<Budget | null> {
  const { category, amount, currency } = budget;
  if (category !== TOTAL && !(await isAvailable(db, user, category))) return null;
  return db
    .prepare(
      "INSERT INTO budgets (user_id, category, month, amount, currency) VALUES (?, ?, ?, ?, ?) ON CONFLICT(user_id, category, month) DO UPDATE SET amount = excluded.amount, currency = excluded.currency RETURNING category, amount, currency",
    )
    .bind(user, category, month, amount, currency)
    .first();
}

// The limits that work in the month: of every category the latest row that is not after it.
async function budgetsOf(db: Database, user: number, month: string): Promise<Budget[]> {
  const { results } = await db
    .prepare(
      "SELECT category, amount, currency FROM budgets AS own WHERE user_id = ? AND amount IS NOT NULL AND month = (SELECT MAX(month) FROM budgets WHERE user_id = own.user_id AND category = own.category AND month <= ?)",
    )
    .bind(user, month)
    .all();
  return results;
}

// Removes the budget from the month on. False when the month has none.
export async function removeBudget(db: Database, user: number, month: string, category: string): Promise<boolean> {
  if (!(await budgetsOf(db, user, month)).some((budget) => budget.category === category)) return false;
  await db.batch([
    db.prepare("DELETE FROM budgets WHERE user_id = ? AND category = ? AND month >= ?").bind(user, category, month),
    // An earlier limit would come back without a row that ends it.
    db
      .prepare(
        "INSERT INTO budgets (user_id, category, month, amount, currency) SELECT user_id, category, ?, NULL, currency FROM budgets WHERE user_id = ? AND category = ? AND month < ? ORDER BY month DESC LIMIT 1",
      )
      .bind(month, user, category, month),
  ]);
  return true;
}

// For the test environment only.
export async function deleteAllBudgets(db: Database): Promise<void> {
  await db.prepare("DELETE FROM budgets").run();
}

// "total" first.
export async function loadBudgets(db: Database, user: number, key: string, today: string, fetchRates: FetchRates): Promise<LoadedBudgets> {
  const month = monthRange(key, today)!;
  const saved = await budgetsOf(db, user, month.key);
  const order = [TOTAL, ...listCategories(await customCategories(db, user)).map((category) => category.id)];
  const budgets = order.flatMap((id) => saved.filter((budget) => budget.category === id));
  if (!budgets.length) return { status: "ok", month: month.key, items: [], rates: [] };

  const [sums, unpaid] = await Promise.all([
    sumsByCategory(db, user, month.from, month.to, month.to),
    plannedPayments(db, user, month.to),
  ]);
  // Overdue payments will be paid in the current month, so they belong to it.
  const payments = month.key === today.slice(0, 7) ? unpaid : unpaid.filter(({ due }) => due >= month.from);
  const counts = (budget: Budget) => (row: { category: string }) => budget.category === TOTAL || row.category === budget.category;
  const spentIn = (budget: Budget) => sums.filter(counts(budget));
  const plannedIn = (budget: Budget) => payments.filter(counts(budget)).map((payment) => ({ ...payment, total: payment.amount }));

  const used: { from: Currency; to: Currency; rate: number }[] = [];
  const states = new Map<Budget, BudgetState>();
  // One request for rates per currency of the budgets.
  for (const target of new Set(budgets.map((budget) => budget.currency))) {
    const own = budgets.filter((budget) => budget.currency === target);
    const sources = currenciesToConvert(own.flatMap((budget) => [...spentIn(budget), ...plannedIn(budget)]), target);
    const rates = sources.length ? await fetchRates(target, sources) : {};
    if (!rates) return { status: "rates_unavailable" };
    for (const budget of own) {
      states.set(budget, budgetState(sumIn(spentIn(budget), target, rates), budget.amount, sumIn(plannedIn(budget), target, rates)));
    }
    used.push(...sources.map((from) => ({ from, to: target, rate: rates[from]! })));
  }
  const items = budgets.map((budget) => ({
    ...budget,
    ...states.get(budget)!,
    payments: payments.filter(counts(budget)).map(({ category: _, ...payment }) => payment),
  }));
  return { status: "ok", month: month.key, items, rates: used };
}
