// Commands of the bot: reads the message, talks to D1, answers with text.
import {
  buildReport,
  countDays,
  currenciesToConvert,
  dayOf,
  findCurrency,
  formatMoney,
  getRates,
  isRealDay,
  mondayOf,
  monthRange,
  normalizeDay,
  parseEntry,
  type CategorySum,
  type Currency,
} from "../../core/src/index.ts";
import { formatReport, formatRow, type ExpenseRow } from "./format.ts";

export interface Message {
  text?: string;
  date: number;
}

// The part of D1 the bot uses.
export interface Database {
  prepare(sql: string): any;
}

const HELP = `Пиши траты так: кофе 50к капучино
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

async function summary(db: Database, title: string, { from, to, until, target, records }: Period): Promise<string> {
  const { results } = (await db
    .prepare(
      "SELECT currency, category, SUM(amount) AS total, SUM(CASE WHEN day <= ? THEN amount ELSE 0 END) AS spent FROM expenses WHERE day BETWEEN ? AND ? GROUP BY currency, category ORDER BY currency DESC, total DESC",
    )
    .bind(until ?? to, from, to)
    .all()) as { results: CategorySum[] };
  if (!results.length) return `${title}: трат нет.`;

  const sources = target ? currenciesToConvert(results, target) : [];
  const rates = target && sources.length ? await getRates(target, sources) : {};
  if (!rates) return "Не получилось узнать курс валют, попробуй чуть позже.";

  const days = until ? countDays(from, until) : 0;
  const report = buildReport(results, { target, rates, days });
  return formatReport(title, report, { records, days, target, sources, rates });
}

// Records of one day with their report.
async function dayReport(db: Database, label: string, day: string, target: Currency | null): Promise<string> {
  const { results } = await db.prepare("SELECT * FROM expenses WHERE day = ? ORDER BY id").bind(day).all();
  return summary(db, `${label}, ${day}`, { from: day, to: day, target, records: results });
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
    const { results } = await db.prepare("SELECT * FROM expenses ORDER BY day DESC, id DESC LIMIT 20").all();
    return results.length ? results.reverse().map(formatRow).join("\n") : "Трат пока нет.";
  }

  if (command === "delete") {
    if (!/^#?\d+$/.test(second)) return "Напиши номер записи: /delete 3";
    const id = Number(second.replace("#", ""));
    const { meta } = await db.prepare("DELETE FROM expenses WHERE id = ?").bind(id).run();
    return meta.changes ? `Удалил #${id}` : `Записи #${id} нет`;
  }

  // Bulk delete exists for today only and needs a confirmation.
  if (command === "clear_today") {
    if (second.toLowerCase() !== "да") {
      const row = await db.prepare("SELECT COUNT(*) AS n FROM expenses WHERE day = ?").bind(today).first();
      return row.n
        ? `За сегодня записей: ${row.n}. Чтобы удалить их все, отправь: /clear_today да`
        : "За сегодня записей нет.";
    }
    const { meta } = await db.prepare("DELETE FROM expenses WHERE day = ?").bind(today).run();
    return `Удалено записей за сегодня: ${meta.changes}`;
  }

  if (first.startsWith("/")) return HELP;

  const entry = parseEntry(text, { today, defaultCurrency });
  if (!entry.ok) return entry.reason === "date" ? "Такой даты нет. Пиши так: 2026-12-19" : HELP;

  const { amount, currency, category, note, day } = entry.expense;
  // If Telegram sends the same message again, UNIQUE on update_id prevents a second record.
  const row = await db
    .prepare(
      "INSERT OR IGNORE INTO expenses (update_id, day, amount, currency, category, note) VALUES (?, ?, ?, ?, ?, ?) RETURNING id",
    )
    .bind(updateId, day, amount, currency, category, note)
    .first();
  if (!row) return "Уже записано.";
  const when = day === today ? "" : `, за ${day}`;
  return `Записал #${row.id}: ${formatMoney(amount, currency)}, ${category}${when}`;
}
