import {
  buildReport,
  countDays,
  currenciesToConvert,
  type Currency,
  type CurrencyReport,
  type Rates,
} from "../../core/src/index.ts";
import { sumsByCategory, type Database } from "./expenses.ts";

export type FetchRates = (target: Currency, sources: Currency[]) => Promise<Rates | null>;

export type LoadedReport =
  | { status: "ok"; report: CurrencyReport[]; days: number; sources: Currency[]; rates: Rates }
  | { status: "empty" }
  | { status: "rates_unavailable" };

export async function loadReport(
  db: Database, user: number,
  period: { from: string; to: string; until?: string; target: Currency | null },
  fetchRates: FetchRates,
): Promise<LoadedReport> {
  const { from, to, until, target } = period;
  const rows = await sumsByCategory(db, user, from, to, until ?? to);
  if (!rows.length) return { status: "empty" };

  const sources = target ? currenciesToConvert(rows, target) : [];
  const rates = target && sources.length ? await fetchRates(target, sources) : {};
  if (!rates) return { status: "rates_unavailable" };

  const days = until ? countDays(from, until) : 0;
  return { status: "ok", report: buildReport(rows, { target, rates, days }), days, sources, rates };
}
