// Own categories. Their id in expenses and in the API is "custom-<number>".
import { categorize, categoryName, isBuiltInName, listCategories, type Category, type NewExpense } from "../../core/src/index.ts";
import { hasRoom, roomIn, roomValues } from "./access.ts";
import { categoryOfNote, type Database } from "./expenses.ts";

const ID = "'custom-' || id";

// Newest first.
export async function customCategories(db: Database, user: number): Promise<Category[]> {
  const { results } = await db.prepare(`SELECT ${ID} AS id, name FROM categories WHERE user_id = ? ORDER BY categories.id DESC`).bind(user).all();
  return results;
}

// "used" is about the name. SQLite ignores letter case for Latin only, so names are compared here.
export async function addCategory(db: Database, user: number, name: string): Promise<Category | "used" | "full"> {
  const own = await customCategories(db, user);
  if (isBuiltInName(name) || own.some((used) => used.name.toLowerCase() === name.toLowerCase())) return "used";
  const added = await db
    .prepare(
      `INSERT INTO categories (user_id, name) SELECT ?, ? WHERE ${roomIn("categories")} ON CONFLICT(user_id, name) DO NOTHING RETURNING ${ID} AS id, name`,
    )
    .bind(user, name, ...roomValues(user, 1))
    .first();
  return added ?? ((await hasRoom(db, user, "categories", 1)) ? "used" : "full");
}

export async function removeCategory(db: Database, user: number, id: string): Promise<"removed" | "used" | "missing"> {
  const { meta } = await db
    .prepare(
      `DELETE FROM categories WHERE user_id = ? AND ${ID} = ? AND NOT EXISTS (SELECT 1 FROM expenses WHERE category = ?) AND NOT EXISTS (SELECT 1 FROM schedules WHERE category = ?)`,
    )
    .bind(user, id, id, id)
    .run();
  if (meta.changes > 0) {
    await db.prepare("DELETE FROM budgets WHERE user_id = ? AND category = ?").bind(user, id).run();
    return "removed";
  }
  return (await customCategories(db, user)).some((own) => own.id === id) ? "used" : "missing";
}

// Ids of the categories whose name contains the text, "other" included.
export async function categoriesNamed(db: Database, user: number, text: string): Promise<string[]> {
  const own = await customCategories(db, user);
  return [...listCategories(own).map((category) => category.id), "other"].filter((id) =>
    categoryName(id, "en", own).toLowerCase().includes(text.toLowerCase()),
  );
}

// Whether a person can choose this category.
export async function isAvailable(db: Database, user: number, id: string): Promise<boolean> {
  return listCategories(await customCategories(db, user)).some((category) => category.id === id);
}

// For the test environment only.
export async function deleteAllCategories(db: Database): Promise<void> {
  await db.prepare("DELETE FROM categories").run();
}

// A parsed text line has its leading words in "category": they become the comment (REQ-ENTRY-006).
export async function classify(db: Database, user: number, parsed: NewExpense): Promise<NewExpense> {
  const note = [parsed.category, parsed.note].filter(Boolean).join(" ");
  const category = (await categoryOfNote(db, user, note)) ?? categorize(note, await customCategories(db, user));
  return { ...parsed, category, note };
}
