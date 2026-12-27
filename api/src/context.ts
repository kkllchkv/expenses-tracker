import type { Context } from "hono";
import { dayOf, getRates, type Currency } from "../../core/src/index.ts";
import type { Database } from "../../db/src/expenses.ts";
import type { FetchRates } from "../../db/src/report.ts";

export interface Env {
  DB: Database;
  API_TOKEN?: string;
  DEFAULT_CURRENCY?: Currency;
  // "true" only in the test environment, see wrangler.toml.
  TEST_MODE?: string;
}

export type AppContext = Context<{ Bindings: Env }>;

export const isTestMode = (env: Env): boolean => env.TEST_MODE === "true";

export const apiError = (code: string, message: string) => ({ error: { code, message } });

export function today(c: AppContext): string {
  const fixed = isTestMode(c.env) ? Date.parse(c.req.header("X-Test-Now") ?? "") : NaN;
  return dayOf((Number.isNaN(fixed) ? Date.now() : fixed) / 1000);
}

// How many units of each currency one ruble buys, in the test environment.
const TEST_PER_RUB: Record<Currency, number> = { RUB: 1, VND: 315, USD: 0.012, EUR: 0.011, THB: 0.39 };

export function ratesFor(c: AppContext): FetchRates {
  if (!isTestMode(c.env)) return (target, sources) => getRates(target, sources);
  if (c.req.header("X-Test-Rates") === "down") return async () => null;
  return async (target, sources) =>
    Object.fromEntries(sources.map((source) => [source, TEST_PER_RUB[target] / TEST_PER_RUB[source]]));
}
