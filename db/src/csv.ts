// Import and export of records (REQ-CSV).
import {
  categorize,
  categoryIdOf,
  categoryName,
  type CsvRecord,
  type Currency,
  type ImportFile,
  type NewExpense,
} from "../../core/src/index.ts";
import { customCategories } from "./categories.ts";
import type { Database, ExpenseRow } from "./expenses.ts";

export interface Imported {
  added: number;
  duplicates: number;
  unknownCategories: string[];
  errors: ImportFile["errors"];
}

export async function exportRecords(db: Database, user: number): Promise<CsvRecord[]> {
  const own = await customCategories(db, user);
  const { results } = await db
    .prepare("SELECT day, amount, currency, category, note FROM expenses WHERE user_id = ? ORDER BY day, id")
    .bind(user)
    .all();
  return results.map((row: Omit<ExpenseRow, "id">) => ({ ...row, category: categoryName(row.category, "en", own) }));
}

// The category is left out: a record whose category was changed is still the same one.
const keyOf = (row: { day: string; amount: number; currency: Currency; note: string }) =>
  JSON.stringify([row.day, row.amount, row.currency, row.note]);

export async function importRecords(db: Database, user: number, file: ImportFile, dryRun: boolean): Promise<Imported> {
  const { rows, errors } = file;
  const own = await customCategories(db, user);
  const { results } = await db
    .prepare("SELECT day, amount, currency, note, COUNT(*) AS n FROM expenses WHERE user_id = ? GROUP BY day, amount, currency, note")
    .bind(user)
    .all();
  // How many saved records of each kind are not matched with a line yet.
  const saved = new Map<string, number>(results.map((row: any) => [keyOf(row), row.n]));

  const unknown = new Map<string, string>();
  const fresh: NewExpense[] = [];
  for (const { line: _, category: name, ...row } of rows) {
    const known = name ? categoryIdOf(name, own) : categorize(row.note, own);
    if (!known && !unknown.has(name.toLowerCase())) unknown.set(name.toLowerCase(), name);
    const left = saved.get(keyOf(row)) ?? 0;
    if (left) saved.set(keyOf(row), left - 1);
    else fresh.push({ ...row, category: known ?? "other" });
  }

  // One statement, so either all the lines are saved or none.
  if (!dryRun && fresh.length) {
    await db
      .prepare(
        "INSERT INTO expenses (user_id, day, amount, currency, category, note) SELECT ?, value ->> 'day', value ->> 'amount', value ->> 'currency', value ->> 'category', value ->> 'note' FROM json_each(?)",
      )
      .bind(user, JSON.stringify(fresh))
      .run();
  }
  return { added: fresh.length, duplicates: rows.length - fresh.length, unknownCategories: [...unknown.values()], errors };
}
