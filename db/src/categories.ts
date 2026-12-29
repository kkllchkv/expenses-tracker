import { categorize, type NewExpense } from "../../core/src/index.ts";
import { categoryOfNote, type Database } from "./expenses.ts";

// A parsed text line has its leading words in "category": they become the comment (REQ-ENTRY-006).
export async function classify(db: Database, parsed: NewExpense): Promise<NewExpense> {
  const note = [parsed.category, parsed.note].filter(Boolean).join(" ");
  const category = (await categoryOfNote(db, note)) ?? categorize(note);
  return { ...parsed, category, note };
}
