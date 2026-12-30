import type { Context } from "hono";
import { dayOf, getRates, type Currency } from "../../core/src/index.ts";
import { LIMIT } from "../../db/src/access.ts";
import type { Database } from "../../db/src/expenses.ts";
import type { FetchRates } from "../../db/src/report.ts";

export interface Env {
  DB: Database;
  // Access as the owner.
  API_TOKEN?: string;
  // Mixed into password hashes. Changing it makes every password wrong.
  PASSWORD_PEPPER?: string;
  // "open" lets everybody make an account.
  SIGN_UP?: string;
  DEFAULT_CURRENCY?: Currency;
  // "true" only in the test environment, see wrangler.toml.
  TEST_MODE?: string;
}

// "user" is the id of the signed in account.
export type AppEnv = { Bindings: Env; Variables: { user: number } };
export type AppContext = Context<AppEnv>;

export const isTestMode = (env: Env): boolean => env.TEST_MODE === "true";

export const apiError = (code: string, message: string) => ({ error: { code, message } });

export const limitReached = apiError(
  "limit_reached",
  `No room: an account can have ${LIMIT} records, ${LIMIT} scheduled payments and ${LIMIT} own categories. Delete something or enter an access token in Account.`,
);

// Unix seconds.
export function now(c: AppContext): number {
  const fixed = isTestMode(c.env) ? Date.parse(c.req.header("X-Test-Now") ?? "") : NaN;
  return Math.floor((Number.isNaN(fixed) ? Date.now() : fixed) / 1000);
}

export const today = (c: AppContext): string => dayOf(now(c));

export function bearerOf(c: AppContext): string | null {
  const header = c.req.header("Authorization") ?? "";
  return header.startsWith("Bearer ") ? header.slice(7) : null;
}

// How many units of each currency one ruble buys, in the test environment.
const TEST_PER_RUB: Record<Currency, number> = { RUB: 1, VND: 315, USD: 0.012, EUR: 0.011, THB: 0.39 };

export function ratesFor(c: AppContext): FetchRates {
  if (!isTestMode(c.env)) return (target, sources) => getRates(target, sources);
  if (c.req.header("X-Test-Rates") === "down") return async () => null;
  return async (target, sources) =>
    Object.fromEntries(sources.map((source) => [source, TEST_PER_RUB[target] / TEST_PER_RUB[source]]));
}
