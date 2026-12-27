// Turns core data into Telegram messages. All user-facing bot texts that show numbers live here.
import {
  exchangeExample,
  formatMoney,
  SYMBOLS,
  type Currency,
  type CurrencyReport,
  type Rates,
} from "../../core/src/index.ts";

export interface ExpenseRow {
  id: number;
  day: string;
  amount: number;
  currency: Currency;
  category: string;
  note: string;
}

export const formatRow = (row: ExpenseRow): string =>
  `#${row.id} ${row.day}  ${formatMoney(row.amount, row.currency)}  ${row.category} ${row.note}`.trim();

export function formatReport(
  title: string,
  report: CurrencyReport[],
  options: { records?: ExpenseRow[]; days: number; target: Currency | null; sources: Currency[]; rates: Rates },
): string {
  const { records, days, target, sources, rates } = options;
  const spending = report.map((group) =>
    group.categories
      .map((c) => `${c.category}: ${formatMoney(c.total, group.currency)} (${c.share}%)`)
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
    records?.length ? `ДАННЫЕ ИЗ БД:\n\n${records.map(formatRow).join("\n")}` : null,
    `ТРАТЫ:\n${spending.join("\n\n")}`,
    `ИТОГО:\n${totals.join("\n")}`,
    averages.length ? `В СРЕДНЕМ ЗА ДЕНЬ:\n${averages.join("\n")}` : null,
    rateLines.length ? `КУРС НА СЕГОДНЯ:\n${rateLines.join("\n")}` : null,
  ]
    .filter(Boolean)
    .join("\n\n");
}
