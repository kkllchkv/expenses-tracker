// Turns core data into Telegram messages. All user-facing bot texts that show numbers live here.
import {
  categoryName,
  exchangeExample,
  formatMoney,
  SYMBOLS,
  type Category,
  type Currency,
  type CurrencyReport,
  type Rates,
} from "../../core/src/index.ts";
import type { ExpenseRow } from "../../db/src/expenses.ts";

export const formatRow = (row: ExpenseRow, own: Category[]): string =>
  `#${row.id} ${row.day}  ${formatMoney(row.amount, row.currency)}  ${categoryName(row.category, "ru", own)}${row.note && `: ${row.note}`}`;

export function formatReport(
  title: string,
  report: CurrencyReport[],
  options: { records?: ExpenseRow[]; days: number; target: Currency | null; sources: Currency[]; rates: Rates; own: Category[] },
): string {
  const { records, days, target, sources, rates, own } = options;
  const spending = report.map((group) =>
    group.categories
      .map((c) => `${categoryName(c.category, "ru", own)}: ${formatMoney(c.total, group.currency)} (${c.share}%)`)
      .join("\n"),
  );
  const totals = report.map((group) => formatMoney(group.total, group.currency));
  const averages = report
    .filter((group) => group.averagePerDay !== null)
    .map((group) => `${formatMoney(group.averagePerDay!, group.currency)} (дней: ${days})`);
  const rateLines = target
    ? sources.map((source) => {
        const example = exchangeExample(source, target, rates[source]!);
        return `${formatMoney(example.from, source)} = ${formatMoney(example.to, target)}`;
      })
    : [];

  return [
    target ? `${title}, в ${SYMBOLS[target] ?? target}` : title,
    records?.length ? `ДАННЫЕ ИЗ БД:\n\n${records.map((row) => formatRow(row, own)).join("\n")}` : null,
    `ТРАТЫ:\n${spending.join("\n\n")}`,
    `ИТОГО:\n${totals.join("\n")}`,
    averages.length ? `В СРЕДНЕМ ЗА ДЕНЬ:\n${averages.join("\n")}` : null,
    rateLines.length ? `КУРС НА СЕГОДНЯ:\n${rateLines.join("\n")}` : null,
  ]
    .filter(Boolean)
    .join("\n\n");
}
