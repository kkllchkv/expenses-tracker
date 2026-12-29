// Own categories. Their id in expenses and in the API is "custom-<number>".
import { categorize, categoryName, isBuiltInName, listCategories, type Category, type NewExpense } from "../../core/src/index.ts";
import { categoryOfNote, type Database } from "./expenses.ts";

const ID = "'custom-' || id";

// Newest first.
export async function customCategories(db: Database): Promise<Category[]> {
  const { results } = await db.prepare(`SELECT ${ID} AS id, name FROM categories ORDER BY categories.id DESC`).all();
  return results;
}

// Null when the name is in use. SQLite ignores letter case for Latin only, so names are compared here.
export async function addCategory(db: Database, name: string): Promise<Category | null> {
  const own = await customCategories(db);
  if (isBuiltInName(name) || own.some((used) => used.name.toLowerCase() === name.toLowerCase())) return null;
  return db.prepare(`INSERT INTO categories (name) VALUES (?) ON CONFLICT(name) DO NOTHING RETURNING ${ID} AS id, name`).bind(name).first();
}

export async function removeCategory(db: Database, id: string): Promise<"removed" | "used" | "missing"> {
  const { meta } = await db
    .prepare(
      `DELETE FROM categories WHERE ${ID} = ? AND NOT EXISTS (SELECT 1 FROM expenses WHERE category = ?) AND NOT EXISTS (SELECT 1 FROM schedules WHERE category = ?)`,
    )
    .bind(id, id, id)
    .run();
  if (meta.changes > 0) {
    await db.prepare("DELETE FROM budgets WHERE category = ?").bind(id).run();
    return "removed";
  }
  return (await customCategories(db)).some((own) => own.id === id) ? "used" : "missing";
}

// Ids of the categories whose name contains the text, "other" included.
export async function categoriesNamed(db: Database, text: string): Promise<string[]> {
  const own = await customCategories(db);
  return [...listCategories(own).map((category) => category.id), "other"].filter((id) =>
    categoryName(id, "en", own).toLowerCase().includes(text.toLowerCase()),
  );
}

// Whether a person can choose this category.
export async function isAvailable(db: Database, id: string): Promise<boolean> {
  return listCategories(await customCategories(db)).some((category) => category.id === id);
}

// For the test environment only.
export async function deleteAllCategories(db: Database): Promise<void> {
  await db.prepare("DELETE FROM categories").run();
}

// A parsed text line has its leading words in "category": they become the comment (REQ-ENTRY-006).
export async function classify(db: Database, parsed: NewExpense): Promise<NewExpense> {
  const note = [parsed.category, parsed.note].filter(Boolean).join(" ");
  const category = (await categoryOfNote(db, note)) ?? categorize(note, await customCategories(db));
  return { ...parsed, category, note };
}
