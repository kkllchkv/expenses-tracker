// Public API: one route definition and one handler per operation.
import { createRoute, type OpenAPIHono, type z } from "@hono/zod-openapi";
import { isBudgetMonth, listCategories, mondayOf, monthRange, parseEntry, readImport, scheduleStatus, writeExport, type Currency, type NewExpense } from "../../core/src/index.ts";
import {
  deleteDay,
  deleteExpense,
  expensesOfDay,
  findExpense,
  insertExpense,
  insertExpenses,
  listExpenses,
  summarizeExpenses,
  updateExpense,
  type ExpenseRow,
} from "../../db/src/expenses.ts";
import { exportRecords, importRecords } from "../../db/src/csv.ts";
import { loadBudgets, removeBudget, saveBudget } from "../../db/src/budgets.ts";
import { addCategory, categoriesNamed, classify, customCategories, isAvailable, removeCategory } from "../../db/src/categories.ts";
import { loadReport } from "../../db/src/report.ts";
import {
  addSchedule,
  handlePayment,
  listSchedules,
  movePayment,
  removeSchedule,
  reservePayment,
  updateSchedule,
  type Changed,
  type ScheduleRow,
} from "../../db/src/schedules.ts";
import { apiError, limitReached, ratesFor, today, type AppContext, type AppEnv } from "./context.ts";
import * as schemas from "./schemas.ts";

const json = <T>(schema: T, description: string) => ({ description, content: { "application/json": { schema } } });
const failures = {
  401: json(schemas.error, "No valid token"),
  422: json(schemas.error, "Invalid request"),
};
const noRoom = { 403: json(schemas.error, "The limit of the account is reached") };
const notFound = { 404: json(schemas.error, "No such record") };
const security = [{ bearer: [] }];

const MAX_IMPORT_BYTES = 1024 * 1024;
// More would not fit into the processor time of the free plan, about 10 ms per request.
const MAX_IMPORT_ROWS = 500;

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
  responses: { 201: json(schemas.expense, "Saved"), ...noRoom, 400: json(schemas.error, "Not JSON"), ...failures },
});

const createBatch = createRoute({
  method: "post",
  path: "/api/expenses/batch",
  security,
  request: { body: { required: true, content: { "application/json": { schema: schemas.newExpenses } } } },
  responses: { 201: json(schemas.savedExpenses, "All saved, in the given order"), ...noRoom, 400: json(schemas.error, "Not JSON"), ...failures },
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

const change = createRoute({
  method: "patch",
  path: "/api/expenses/{id}",
  security,
  request: {
    params: schemas.idParam,
    body: { required: true, content: { "application/json": { schema: schemas.expenseChange } } },
  },
  responses: { 200: json(schemas.expense, "The changed record"), ...notFound, ...failures },
});

const remove = createRoute({
  method: "delete",
  path: "/api/expenses/{id}",
  security,
  request: { params: schemas.idParam },
  responses: { 204: { description: "Removed" }, ...notFound, ...failures },
});

const exportCsv = createRoute({
  method: "get",
  path: "/api/expenses/export",
  security,
  responses: {
    200: { description: "All records", content: { "text/csv": { schema: { type: "string" } } } },
    401: failures[401],
  },
});

const importCsv = createRoute({
  method: "post",
  path: "/api/expenses/import",
  security,
  request: {
    query: schemas.importQuery,
    body: { required: true, content: { "text/csv": { schema: { type: "string" } } } },
  },
  responses: {
    200: json(schemas.imported, "What was added, or would be"),
    ...noRoom,
    413: json(schemas.error, "Too large"),
    ...failures,
  },
});

const categories = createRoute({
  method: "get",
  path: "/api/categories",
  security,
  responses: { 200: json(schemas.categoryList, "Own ones first"), ...failures },
});

const createCategory = createRoute({
  method: "post",
  path: "/api/categories",
  security,
  request: { body: { required: true, content: { "application/json": { schema: schemas.newCategory } } } },
  responses: { 201: json(schemas.category, "Added"), ...noRoom, 409: json(schemas.error, "The name is in use"), ...failures },
});

const deleteCategory = createRoute({
  method: "delete",
  path: "/api/categories/{id}",
  security,
  request: { params: schemas.categoryParam },
  responses: {
    204: { description: "Removed" },
    409: json(schemas.error, "Records use the category"),
    ...notFound,
    ...failures,
  },
});

const budgets = createRoute({
  method: "get",
  path: "/api/budgets",
  security,
  request: { query: schemas.budgetQuery },
  responses: {
    200: json(schemas.budgetList, "Budgets of the month, the current one by default"),
    503: json(schemas.error, "No exchange rates"),
    ...failures,
  },
});

const putBudget = createRoute({
  method: "put",
  path: "/api/budgets/{category}",
  security,
  request: {
    params: schemas.budgetParam,
    query: schemas.budgetQuery,
    body: { required: true, content: { "application/json": { schema: schemas.budgetLimit } } },
  },
  responses: { 200: json(schemas.budget, "Saved"), ...notFound, ...failures },
});

const deleteBudget = createRoute({
  method: "delete",
  path: "/api/budgets/{category}",
  security,
  request: { params: schemas.budgetParam, query: schemas.budgetQuery },
  responses: { 204: { description: "Removed" }, ...notFound, ...failures },
});

const jsonBody = <T>(schema: T) => ({ required: true, content: { "application/json": { schema } } });
const notNext = { 409: json(schemas.error, "Not the next payment") };

const schedules = createRoute({
  method: "get",
  path: "/api/schedules",
  security,
  responses: { 200: json(schemas.scheduleList, "The nearest payment first"), ...failures },
});

const createSchedule = createRoute({
  method: "post",
  path: "/api/schedules",
  security,
  request: { body: jsonBody(schemas.newSchedule) },
  responses: { 201: json(schemas.schedule, "Added"), ...noRoom, ...failures },
});

const changeSchedule = createRoute({
  method: "patch",
  path: "/api/schedules/{id}",
  security,
  request: { params: schemas.idParam, body: jsonBody(schemas.scheduleChange) },
  responses: { 200: json(schemas.schedule, "The changed payment"), ...notFound, ...failures },
});

const deleteSchedule = createRoute({
  method: "delete",
  path: "/api/schedules/{id}",
  security,
  request: { params: schemas.idParam },
  responses: { 204: { description: "Removed" }, ...notFound, ...failures },
});

const paySchedule = createRoute({
  method: "post",
  path: "/api/schedules/{id}/pay",
  security,
  request: { params: schemas.idParam, body: jsonBody(schemas.scheduleDue) },
  responses: { 201: json(schemas.paidSchedule, "Saved as an expense"), ...noRoom, ...notFound, ...notNext, ...failures },
});

const skipSchedule = createRoute({
  method: "post",
  path: "/api/schedules/{id}/skip",
  security,
  request: { params: schemas.idParam, body: jsonBody(schemas.scheduleDue) },
  responses: {
    200: json(schemas.schedule, "Moved to the following payment"),
    204: { description: "It was a single payment, nothing follows" },
    ...notFound, ...notNext, ...failures,
  },
});

const notPlanned = { 409: json(schemas.error, "Not planned any more") };

const moveSchedule = createRoute({
  method: "post",
  path: "/api/schedules/{id}/move",
  security,
  request: { params: schemas.idParam, body: jsonBody(schemas.scheduleMove) },
  responses: { 204: { description: "Moved to the month" }, ...noRoom, ...notFound, ...notPlanned, ...failures },
});

const reserveSchedule = createRoute({
  method: "put",
  path: "/api/schedules/{id}/reserved",
  security,
  request: { params: schemas.idParam, body: jsonBody(schemas.scheduleReserved) },
  responses: { 204: { description: "Switched" }, ...notFound, ...notPlanned, ...failures },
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

const noRates = apiError("rates_unavailable", "No exchange rate source answers");
const noSchedule = apiError("not_found", "No such scheduled payment");
const notNextPayment = apiError("not_next_payment", "This payment is already handled or is not the next one");
const notPlannedPayment = apiError("not_planned", "This payment is already handled or moved, load the page again");
const unknownCategory = apiError("validation_error", "category: No such category");

// Fills in what was left out.
const completed = (c: AppContext, fields: z.infer<typeof schemas.fieldsExpense>): NewExpense => ({
  category: fields.category,
  amount: fields.amount,
  currency: fields.currency ?? (c.env.DEFAULT_CURRENCY || "VND"),
  note: fields.note ?? "",
  day: fields.day ?? today(c),
});

async function reportResponse(
  c: AppContext,
  period: { from: string; to: string; until?: string; target: Currency | null },
  records?: ExpenseRow[],
): Promise<any> {
  const loaded = await loadReport(c.env.DB, c.var.user, period, ratesFor(c));
  if (loaded.status === "rates_unavailable") {
    return c.json(noRates, 503);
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

export function registerRoutes(app: OpenAPIHono<AppEnv>): void {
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
      expense = await classify(c.env.DB, c.var.user, entry.expense);
    } else {
      if (!(await isAvailable(c.env.DB, c.var.user, body.category))) return c.json(unknownCategory, 422);
      expense = completed(c, body);
    }
    const saved = await insertExpense(c.env.DB, c.var.user, expense);
    return saved ? c.json(saved, 201) : c.json(limitReached, 403);
  });

  app.openapi(createBatch, async (c) => {
    const { items } = c.req.valid("json");
    const known = new Set(listCategories(await customCategories(c.env.DB, c.var.user)).map(({ id }) => id));
    const wrong = items.findIndex((item) => !known.has(item.category));
    if (wrong !== -1) return c.json(apiError("validation_error", `items.${wrong}.category: No such category`), 422);
    const saved = await insertExpenses(c.env.DB, c.var.user, items.map((item) => completed(c, item)));
    return saved ? c.json({ items: saved }, 201) : c.json(limitReached, 403);
  });

  app.openapi(list, async (c) => {
    const query = c.req.valid("query");
    const filter = { ...query, qCategories: query.q ? await categoriesNamed(c.env.DB, c.var.user, query.q) : [] };
    const [items, summary] = await Promise.all([listExpenses(c.env.DB, c.var.user, filter), summarizeExpenses(c.env.DB, c.var.user, filter)]);
    const days = [...new Set(items.map((item) => item.day))].map((day) => ({ day, sums: summary.days.get(day) ?? [] }));
    return c.json({ items, page: query.page, limit: query.limit, total: summary.total, sums: summary.sums, days }, 200);
  });

  // Registered before "/{id}", so "export" and "today" are not read as ids.
  app.openapi(exportCsv, async (c) =>
    c.body(writeExport(await exportRecords(c.env.DB, c.var.user)), 200, {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="expenses-${today(c)}.csv"`,
    }),
  );

  app.openapi(importCsv, async (c) => {
    const tooLarge = apiError("file_too_large", `The file is larger than 1 MB or ${MAX_IMPORT_ROWS} records`);
    const bytes = await c.req.arrayBuffer();
    if (bytes.byteLength > MAX_IMPORT_BYTES) return c.json(tooLarge, 413);
    const file = readImport(new TextDecoder().decode(bytes), c.env.DEFAULT_CURRENCY || "VND");
    if (!file) return c.json(apiError("invalid_file", "The first line must name the columns date and amount"), 422);
    if (file.rows.length + file.errors.length > MAX_IMPORT_ROWS) return c.json(tooLarge, 413);
    const dryRun = c.req.valid("query").dryRun === "true";
    const imported = await importRecords(c.env.DB, c.var.user, file, dryRun);
    return imported ? c.json(imported, 200) : c.json(limitReached, 403);
  });

  app.openapi(clearToday, async (c) => c.json({ deleted: await deleteDay(c.env.DB, c.var.user, today(c)) }, 200));

  app.openapi(read, async (c) => {
    const row = await findExpense(c.env.DB, c.var.user, c.req.valid("param").id);
    return row ? c.json(row, 200) : c.json(apiError("not_found", "No such record"), 404);
  });

  app.openapi(change, async (c) => {
    const changes = c.req.valid("json");
    if (changes.category && !(await isAvailable(c.env.DB, c.var.user, changes.category))) return c.json(unknownCategory, 422);
    const row = await updateExpense(c.env.DB, c.var.user, c.req.valid("param").id, changes);
    return row ? c.json(row, 200) : c.json(apiError("not_found", "No such record"), 404);
  });

  app.openapi(categories, async (c) => c.json({ items: listCategories(await customCategories(c.env.DB, c.var.user)) }, 200));

  app.openapi(createCategory, async (c) => {
    const added = await addCategory(c.env.DB, c.var.user, c.req.valid("json").name);
    if (added === "full") return c.json(limitReached, 403);
    if (added === "used") return c.json(apiError("duplicate_category", "This category already exists"), 409);
    return c.json({ ...added, custom: true }, 201);
  });

  app.openapi(deleteCategory, async (c) => {
    const result = await removeCategory(c.env.DB, c.var.user, c.req.valid("param").id);
    if (result === "removed") return c.body(null, 204);
    if (result === "used") return c.json(apiError("category_in_use", "Records or scheduled payments use this category"), 409);
    return c.json(apiError("not_found", "No such category"), 404);
  });

  // Null when the month cannot have budgets (REQ-BUDGET-004).
  const budgetMonth = (c: AppContext, month = today(c).slice(0, 7)) => (isBudgetMonth(month, today(c)) ? month : null);
  const wrongMonth = apiError("validation_error", "month: Only the current month and the 12 after it");

  app.openapi(budgets, async (c) => {
    const key = budgetMonth(c, c.req.valid("query").month);
    if (!key) return c.json(wrongMonth, 422);
    const loaded = await loadBudgets(c.env.DB, c.var.user, key, today(c), ratesFor(c));
    if (loaded.status === "rates_unavailable") return c.json(noRates, 503);
    const { month, items, payments, rates } = loaded;
    return c.json({ month, items, payments, rates }, 200);
  });

  app.openapi(putBudget, async (c) => {
    const { amount, currency = c.env.DEFAULT_CURRENCY || "VND" } = c.req.valid("json");
    const month = budgetMonth(c, c.req.valid("query").month);
    if (!month) return c.json(wrongMonth, 422);
    const saved = await saveBudget(c.env.DB, c.var.user, month, { category: c.req.valid("param").category, amount, currency });
    return saved ? c.json(saved, 200) : c.json(apiError("not_found", "No such category"), 404);
  });

  app.openapi(deleteBudget, async (c) => {
    const month = budgetMonth(c, c.req.valid("query").month);
    if (!month) return c.json(wrongMonth, 422);
    const removed = await removeBudget(c.env.DB, c.var.user, month, c.req.valid("param").category);
    return removed ? c.body(null, 204) : c.json(apiError("not_found", "No such budget"), 404);
  });

  const withStatus = (c: AppContext, row: ScheduleRow) => ({ ...row, status: scheduleStatus(row.next, today(c)) });

  app.openapi(schedules, async (c) =>
    c.json({ items: (await listSchedules(c.env.DB, c.var.user)).map((row) => withStatus(c, row)) }, 200),
  );

  app.openapi(createSchedule, async (c) => {
    const { currency = c.env.DEFAULT_CURRENCY || "VND", ...fields } = c.req.valid("json");
    if (!(await isAvailable(c.env.DB, c.var.user, fields.category))) return c.json(unknownCategory, 422);
    const added = await addSchedule(c.env.DB, c.var.user, { ...fields, currency });
    return added ? c.json(withStatus(c, added), 201) : c.json(limitReached, 403);
  });

  app.openapi(changeSchedule, async (c) => {
    const changes = c.req.valid("json");
    if (changes.category && !(await isAvailable(c.env.DB, c.var.user, changes.category))) return c.json(unknownCategory, 422);
    const row = await updateSchedule(c.env.DB, c.var.user, c.req.valid("param").id, changes);
    return row ? c.json(withStatus(c, row), 200) : c.json(noSchedule, 404);
  });

  app.openapi(deleteSchedule, async (c) => {
    const removed = await removeSchedule(c.env.DB, c.var.user, c.req.valid("param").id);
    return removed ? c.body(null, 204) : c.json(noSchedule, 404);
  });

  app.openapi(paySchedule, async (c) => {
    const handled = await handlePayment(c.env.DB, c.var.user, c.req.valid("param").id, c.req.valid("json").due, today(c));
    if (handled.status === "full") return c.json(limitReached, 403);
    if (handled.status !== "ok") {
      return handled.status === "missing" ? c.json(noSchedule, 404) : c.json(notNextPayment, 409);
    }
    return c.json({ expense: handled.expense!, schedule: handled.schedule && withStatus(c, handled.schedule) }, 201);
  });

  app.openapi(skipSchedule, async (c) => {
    const handled = await handlePayment(c.env.DB, c.var.user, c.req.valid("param").id, c.req.valid("json").due, null);
    if (handled.status !== "ok") {
      return handled.status === "missing" ? c.json(noSchedule, 404) : c.json(notNextPayment, 409);
    }
    return handled.schedule ? c.json(withStatus(c, handled.schedule), 200) : c.body(null, 204);
  });

  const changedResponse = (c: AppContext, result: Changed): any => {
    if (result === "ok") return c.body(null, 204);
    if (result === "missing") return c.json(noSchedule, 404);
    if (result === "full") return c.json(limitReached, 403);
    if (result === "not_planned") return c.json(notPlannedPayment, 409);
    return c.json(apiError("validation_error", "month: The payment cannot be moved there this way"), 422);
  };

  app.openapi(moveSchedule, async (c) => {
    const { due, month, following } = c.req.valid("json");
    if (!isBudgetMonth(month, today(c))) return c.json(wrongMonth, 422);
    return changedResponse(c, await movePayment(c.env.DB, c.var.user, c.req.valid("param").id, { due, month, following, today: today(c) }));
  });

  app.openapi(reserveSchedule, async (c) => {
    const { due, reserved } = c.req.valid("json");
    return changedResponse(c, await reservePayment(c.env.DB, c.var.user, c.req.valid("param").id, due, reserved));
  });

  app.openapi(remove, async (c) => {
    const removed = await deleteExpense(c.env.DB, c.var.user, c.req.valid("param").id);
    return removed ? c.body(null, 204) : c.json(apiError("not_found", "No such record"), 404);
  });

  app.openapi(reportRoute("/api/reports/day", schemas.dayQuery), async (c) => {
    const query = c.req.valid("query");
    const day = query.date ?? today(c);
    const period = { from: day, to: day, target: query.currency ?? null };
    return reportResponse(c, period, await expensesOfDay(c.env.DB, c.var.user, day));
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
