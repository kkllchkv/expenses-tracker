// Data preparation for automated tests. Closed unless TEST_MODE is "true".
import type { OpenAPIHono } from "@hono/zod-openapi";
import { deleteAll, insertExpense } from "../../db/src/expenses.ts";
import { apiError, today, type Env } from "./context.ts";
import { fieldsExpense } from "./schemas.ts";

export function registerTestRoutes(app: OpenAPIHono<{ Bindings: Env }>): void {
  app.post("/test/reset", async (c) => {
    await deleteAll(c.env.DB);
    return c.body(null, 204);
  });

  app.post("/test/expenses", async (c) => {
    const parsed = fieldsExpense.safeParse(await c.req.json());
    if (!parsed.success) return c.json(apiError("validation_error", parsed.error.message), 422);
    const { category, amount, currency = c.env.DEFAULT_CURRENCY || "VND", note = "", day = today(c) } = parsed.data;
    const row = await insertExpense(c.env.DB, { category: category.toLowerCase(), amount, currency, note, day }, null);
    return c.json(row!, 201);
  });
}
