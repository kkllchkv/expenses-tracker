// Data preparation for automated tests. Closed unless TEST_MODE is "true".
import type { OpenAPIHono } from "@hono/zod-openapi";
import { deleteAllBudgets } from "../../db/src/budgets.ts";
import { deleteAllCategories, isAvailable } from "../../db/src/categories.ts";
import { deleteAll, insertExpense } from "../../db/src/expenses.ts";
import { deleteAllSchedules } from "../../db/src/schedules.ts";
import { deleteAllTokens } from "../../db/src/access.ts";
import { resetUsers } from "../../db/src/users.ts";
import { createAccount } from "./authRoutes.ts";
import { apiError, limitReached, today, type AppEnv } from "./context.ts";
import { credentials, fieldsExpense } from "./schemas.ts";

export function registerTestRoutes(app: OpenAPIHono<AppEnv>): void {
  app.post("/test/reset", async (c) => {
    await deleteAll(c.env.DB);
    await deleteAllCategories(c.env.DB);
    await deleteAllBudgets(c.env.DB);
    await deleteAllSchedules(c.env.DB);
    await deleteAllTokens(c.env.DB);
    await resetUsers(c.env.DB);
    return c.body(null, 204);
  });

  app.post("/test/users", async (c) => {
    const parsed = credentials.safeParse(await c.req.json());
    if (!parsed.success) return c.json(apiError("validation_error", parsed.error.message), 422);
    const created = await createAccount(c, parsed.data.email, parsed.data.password, true);
    return typeof created !== "string" ? c.json(created.session, 201) : c.json(apiError("email_taken", "This email already has an account"), 409);
  });

  app.post("/test/expenses", async (c) => {
    const parsed = fieldsExpense.safeParse(await c.req.json());
    if (!parsed.success) return c.json(apiError("validation_error", parsed.error.message), 422);
    const { category, amount, currency = c.env.DEFAULT_CURRENCY || "VND", note = "", day = today(c) } = parsed.data;
    if (category !== "other" && !(await isAvailable(c.env.DB, c.var.user, category))) {
      return c.json(apiError("validation_error", "category: No such category"), 422);
    }
    const row = await insertExpense(c.env.DB, c.var.user, { category, amount, currency, note, day });
    return row ? c.json(row, 201) : c.json(limitReached, 403);
  });
}
