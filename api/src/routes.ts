// Public API: one route definition and one handler per operation.
import { createRoute, type OpenAPIHono, type z } from "@hono/zod-openapi";
import { mondayOf, monthRange, parseEntry, type Currency, type NewExpense } from "../../core/src/index.ts";
import {
  deleteDay,
  deleteExpense,
  expensesOfDay,
  findExpense,
  insertExpense,
  listExpenses,
  type ExpenseRow,
} from "../../db/src/expenses.ts";
import { classify } from "../../db/src/categories.ts";
import { loadReport } from "../../db/src/report.ts";
import { apiError, ratesFor, today, type AppContext, type Env } from "./context.ts";
import * as schemas from "./schemas.ts";

const json = <T>(schema: T, description: string) => ({ description, content: { "application/json": { schema } } });
const failures = {
  401: json(schemas.error, "No valid token"),
  422: json(schemas.error, "Invalid request"),
};
const notFound = { 404: json(schemas.error, "No such record") };
const security = [{ bearer: [] }];

const health = createRoute({
  method: "get",
  path: "/api/health",
  responses: { 200: { description: "The service is up" } },
});

const create = createRoute({
  method: "post",
  path: "/api/expenses",
  security,
  request: { body: { required: true, content: { "application/json": { schema: schemas.newExpense } } } },
  responses: { 201: json(schemas.expense, "Saved"), 400: json(schemas.error, "Not JSON"), ...failures },
});

const list = createRoute({
  method: "get",
  path: "/api/expenses",
  security,
  request: { query: schemas.listQuery },
  responses: { 200: json(schemas.expenseList, "Newest first"), ...failures },
});

const clearToday = createRoute({
  method: "delete",
  path: "/api/expenses/today",
  security,
  responses: { 200: json(schemas.deleted, "Number of removed records"), ...failures },
});

const read = createRoute({
  method: "get",
  path: "/api/expenses/{id}",
  security,
  request: { params: schemas.idParam },
  responses: { 200: json(schemas.expense, "The record"), ...notFound, ...failures },
});

const remove = createRoute({
  method: "delete",
  path: "/api/expenses/{id}",
  security,
  request: { params: schemas.idParam },
  responses: { 204: { description: "Removed" }, ...notFound, ...failures },
});

const reportRoute = <Q extends z.ZodObject>(path: string, query: Q) =>
  createRoute({
    method: "get",
    path,
    security,
    request: { query },
    responses: {
      200: json(schemas.report, "The report"),
      503: json(schemas.error, "No exchange rates"),
      ...failures,
    },
  });

async function reportResponse(
  c: AppContext,
  period: { from: string; to: string; until?: string; target: Currency | null },
  records?: ExpenseRow[],
): Promise<any> {
  const loaded = await loadReport(c.env.DB, period, ratesFor(c));
  if (loaded.status === "rates_unavailable") {
    return c.json(apiError("rates_unavailable", "No exchange rate source answers"), 503);
  }
  const { from, to, target } = period;
  const ok = loaded.status === "ok" ? loaded : null;
  return c.json(
    {
      from,
      to,
      currency: target,
      groups: ok?.report ?? [],
      rates: ok && target ? ok.sources.map((source) => ({ from: source, to: target, rate: ok.rates[source]! })) : [],
      ...(records && { records }),
    },
    200,
  );
}

export function registerRoutes(app: OpenAPIHono<{ Bindings: Env }>): void {
  app.openapi(health, (c) => c.json({ status: "ok" }, 200));

  app.openapi(create, async (c) => {
    const body = c.req.valid("json");
    const defaultCurrency = c.env.DEFAULT_CURRENCY || "VND";
    let expense: NewExpense;

    if ("text" in body) {
      const entry = parseEntry(body.text, { today: today(c), defaultCurrency });
      if (!entry.ok) {
        const message = entry.reason === "date" ? "This date does not exist" : "Expected: category amount [currency] [note] [date]";
        return c.json(apiError(`invalid_${entry.reason}`, message), 422);
      }
      expense = await classify(c.env.DB, entry.expense);
    } else {
      expense = {
        category: body.category,
        amount: body.amount,
        currency: body.currency ?? defaultCurrency,
        note: body.note ?? "",
        day: body.day ?? today(c),
      };
    }
    return c.json((await insertExpense(c.env.DB, expense, null))!, 201);
  });

  app.openapi(list, async (c) => c.json({ items: await listExpenses(c.env.DB, c.req.valid("query")) }, 200));

  // Registered before "/{id}", so "today" is not read as an id.
  app.openapi(clearToday, async (c) => c.json({ deleted: await deleteDay(c.env.DB, today(c)) }, 200));

  app.openapi(read, async (c) => {
    const row = await findExpense(c.env.DB, c.req.valid("param").id);
    return row ? c.json(row, 200) : c.json(apiError("not_found", "No such record"), 404);
  });

  app.openapi(remove, async (c) => {
    const removed = await deleteExpense(c.env.DB, c.req.valid("param").id);
    return removed ? c.body(null, 204) : c.json(apiError("not_found", "No such record"), 404);
  });

  app.openapi(reportRoute("/api/reports/day", schemas.dayQuery), async (c) => {
    const query = c.req.valid("query");
    const day = query.date ?? today(c);
    const period = { from: day, to: day, target: query.currency ?? null };
    return reportResponse(c, period, await expensesOfDay(c.env.DB, day));
  });

  app.openapi(reportRoute("/api/reports/week", schemas.weekQuery), async (c) => {
    const now = today(c);
    const target = c.req.valid("query").currency ?? null;
    return reportResponse(c, { from: mondayOf(now), to: now, until: now, target });
  });

  app.openapi(reportRoute("/api/reports/month", schemas.monthQuery), async (c) => {
    const query = c.req.valid("query");
    const now = today(c);
    const range = monthRange(query.month ?? now.slice(0, 7), now)!;
    return reportResponse(c, { from: range.from, to: range.to, until: range.until, target: query.currency ?? null });
  });
}
