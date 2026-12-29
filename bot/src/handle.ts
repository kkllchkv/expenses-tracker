// Commands of the bot: reads the message, talks to D1, answers with text.
import {
  categoryName,
  dayOf,
  findCurrency,
  formatMoney,
  getRates,
  isRealDay,
  mondayOf,
  monthRange,
  normalizeDay,
  parseEntry,
  type Currency,
} from "../../core/src/index.ts";
import {
  countOfDay,
  deleteDay,
  deleteExpense,
  expensesOfDay,
  insertExpense,
  listExpenses,
  type Database,
  type ExpenseRow,
} from "../../db/src/expenses.ts";
import { classify, customCategories } from "../../db/src/categories.ts";
import { loadReport } from "../../db/src/report.ts";
import { OWNER } from "../../db/src/users.ts";
import { formatReport, formatRow } from "./format.ts";

export type { Database };

export interface Message {
  text?: string;
  date: number;
}

const HELP = `Пиши траты так: кофе 50к капучино
Категорию определю сам, остальное сохраню комментарием.
Суммы: 500000, 500_000, 500к, 1млн, 1,5 млн
Другая валюта: кофе 300 руб, такси 4.5$, еда 10 евро
Другой день: кофе 300 руб 2026-12-19

К отчётам можно добавить валюту: /today руб, /month usd, /day_expenses 2026-12-19 евро

/today — траты за сегодня
/day_expenses 2026-12-19 — траты за выбранный день
/week — за эту неделю (с понедельника)
/month — за этот месяц (или /report 2026-11)
/list — последние 20 записей
/delete 3 — удалить запись #3
/clear_today — удалить всё за сегодня`;

interface Period {
  from: string;
  to: string;
  // If given, the daily average is counted from "from" to "until".
  until?: string;
  target: Currency | null;
  records?: ExpenseRow[];
}

async function summary(db: Database, title: string, { records, ...period }: Period): Promise<string> {
  const loaded = await loadReport(db, OWNER, period, getRates);
  if (loaded.status === "empty") return `${title}: трат нет.`;
  if (loaded.status === "rates_unavailable") return "Не получилось узнать курс валют, попробуй чуть позже.";
  const { report, days, sources, rates } = loaded;
  const own = await customCategories(db, OWNER);
  return formatReport(title, report, { records, days, target: period.target, sources, rates, own });
}

// Records of one day with their report.
async function dayReport(db: Database, label: string, day: string, target: Currency | null): Promise<string> {
  const records = await expensesOfDay(db, OWNER, day);
  return summary(db, `${label}, ${day}`, { from: day, to: day, target, records });
}

// Words after a report command: a day YYYY-MM-DD, a month YYYY-MM and/or a currency to convert into.
function reportArgs(args: string[]) {
  let month: string | null = null;
  let day: string | null = null;
  let target: Currency | null = null;
  for (const arg of args) {
    if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(arg)) day = arg;
    else if (/^\d{4}-\d{1,2}$/.test(arg)) month = arg;
    else if (findCurrency(arg)) target = findCurrency(arg);
    else return { error: `Не понял «${arg}». Пример: /month usd или /day_expenses 2026-12-19 руб` };
  }
  return { month, day, target };
}

export async function handle(
  message: Message,
  updateId: number,
  db: Database,
  defaultCurrency: Currency = "VND",
): Promise<string> {
  const text = message.text ?? "";
  const words = text.trim().split(/\s+/);
  const [first = "", second = ""] = words;
  // "/today@my_bot" and "today" mean the same
  const command = first.toLowerCase().replace(/^\//, "").split("@")[0];
  const today = dayOf(message.date);

  if (["today", "day_expenses", "week", "month", "report"].includes(command)) {
    const args = reportArgs(words.slice(1));
    if ("error" in args) return args.error!;
    const { month, day, target } = args;
    if (day && command !== "day_expenses") return "Конкретный день: /day_expenses 2026-12-19";
    if (month && !["month", "report"].includes(command)) return "Месяц: /month 2026-11";

    if (command === "today") return dayReport(db, "Сегодня", today, target);

    if (command === "day_expenses") {
      if (!day) return "Напиши дату: /day_expenses 2026-12-19 (можно добавить валюту: руб, usd)";
      const full = normalizeDay(day);
      if (!isRealDay(full)) return "Такой даты нет. Пиши так: 2026-12-19";
      return dayReport(db, "День", full, target);
    }

    if (command === "week") {
      const monday = mondayOf(today);
      return summary(db, `НЕДЕЛЯ ${monday} — ${today}`, { from: monday, to: today, until: today, target });
    }

    const range = monthRange(month ?? today.slice(0, 7), today);
    if (!range) return "Месяц пиши так: 2026-11";
    return summary(db, `МЕСЯЦ ${range.key}`, { from: range.from, to: range.to, until: range.until, target });
  }

  if (command === "list") {
    const results = await listExpenses(db, OWNER, { limit: 20 });
    if (!results.length) return "Трат пока нет.";
    const own = await customCategories(db, OWNER);
    return results.reverse().map((row) => formatRow(row, own)).join("\n");
  }

  if (command === "delete") {
    if (!/^#?\d+$/.test(second)) return "Напиши номер записи: /delete 3";
    const id = Number(second.replace("#", ""));
    return (await deleteExpense(db, OWNER, id)) ? `Удалил #${id}` : `Записи #${id} нет`;
  }

  // Bulk delete exists for today only and needs a confirmation.
  if (command === "clear_today") {
    if (second.toLowerCase() !== "да") {
      const count = await countOfDay(db, OWNER, today);
      return count
        ? `За сегодня записей: ${count}. Чтобы удалить их все, отправь: /clear_today да`
        : "За сегодня записей нет.";
    }
    return `Удалено записей за сегодня: ${await deleteDay(db, OWNER, today)}`;
  }

  if (first.startsWith("/")) return HELP;

  const entry = parseEntry(text, { today, defaultCurrency });
  if (!entry.ok) return entry.reason === "date" ? "Такой даты нет. Пиши так: 2026-12-19" : HELP;

  const expense = await classify(db, OWNER, entry.expense);
  const { amount, currency, category, note, day } = expense;
  // If Telegram sends the same message again, UNIQUE on update_id prevents a second record.
  const row = await insertExpense(db, OWNER, expense, updateId);
  if (!row) return "Уже записано.";
  const when = day === today ? "" : `, за ${day}`;
  const name = categoryName(category, "ru", await customCategories(db, OWNER));
  const hint = category === "other" ? ". Категорию можно выбрать в приложении." : "";
  return `Записал #${row.id}: ${formatMoney(amount, currency)}, ${name}: ${note}${when}${hint}`;
}
