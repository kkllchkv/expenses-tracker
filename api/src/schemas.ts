// Shapes of requests and responses. The OpenAPI document is generated from them.
import { z } from "@hono/zod-openapi";
import { CATEGORY_IDS, CURRENCY_CODES, isRealDay } from "../../core/src/index.ts";

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(isRealDay, "This date does not exist")
  .openapi({ example: "2026-12-27" });

const currency = z.enum(CURRENCY_CODES);
// Minor units: dong for VND, hundredths for other currencies.
const amount = z.number().int().positive();

export const textExpense = z.strictObject({ text: z.string().min(1).max(500).openapi({ example: "coffee 50k" }) });

export const fieldsExpense = z.strictObject({
  category: z.enum(CATEGORY_IDS),
  amount,
  currency: currency.optional(),
  note: z.string().max(500).optional(),
  day: day.optional(),
});

export const newExpense = z.union([textExpense, fieldsExpense]).openapi("NewExpense");

export const expense = z
  .strictObject({ id: z.number().int(), day, amount, currency, category: z.string(), note: z.string() })
  .openapi("Expense");

export const expenseList = z.strictObject({ items: z.array(expense) }).openapi("ExpenseList");
export const deleted = z.strictObject({ deleted: z.number().int() }).openapi("Deleted");

export const report = z
  .strictObject({
    from: day,
    to: z.string(),
    currency: currency.nullable(),
    groups: z.array(
      z.strictObject({
        currency,
        total: z.number().int(),
        averagePerDay: z.number().int().nullable(),
        categories: z.array(z.strictObject({ category: z.string(), total: z.number().int(), share: z.number().int() })),
      }),
    ),
    rates: z.array(z.strictObject({ from: currency, to: currency, rate: z.number() })),
    records: z.array(expense).optional(),
  })
  .openapi("Report");

export const error = z
  .strictObject({ error: z.strictObject({ code: z.string(), message: z.string() }) })
  .openapi("Error");

export const idParam = z.object({ id: z.coerce.number().int().positive() });

export const listQuery = z.object({
  from: day.optional(),
  to: day.optional(),
  limit: z.coerce.number().int().min(1).max(500).default(50),
});

export const dayQuery = z.object({ date: day.optional(), currency: currency.optional() });
export const weekQuery = z.object({ currency: currency.optional() });
export const monthQuery = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional().openapi({ example: "2026-12" }),
  currency: currency.optional(),
});
