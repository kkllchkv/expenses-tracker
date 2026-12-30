// Shapes of requests and responses. The OpenAPI document is generated from them.
import { z } from "@hono/zod-openapi";
import { CURRENCY_CODES, EVERY, isRealDay, MAX_BATCH } from "../../core/src/index.ts";

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(isRealDay, "This date does not exist")
  .openapi({ example: "2026-12-27" });

const currency = z.enum(CURRENCY_CODES);
// Minor units: dong for VND, hundredths for other currencies.
const amount = z.number().int().positive();

// Whether the id exists is checked in the handler: own categories are in the database.
const categoryId = z.string().min(1).openapi({ example: "drinks", description: "An id from GET /api/categories" });

const email = z.string().trim().toLowerCase().max(254).pipe(z.email()).openapi({ example: "ann@example.com" });
const password = z.string().min(8).max(128);
export const credentials = z.strictObject({ email, password }).openapi("Credentials");
export const signUp = z
  .strictObject({
    email,
    password,
    ownerToken: z.string().max(200).optional().openapi({ description: "Access token of the server, or one that takes the limit off" }),
  })
  .openapi("SignUp");
export const session = z.strictObject({ token: z.string(), email: z.string() }).openapi("Session");
const count = z.number().int();
export const me = z
  .strictObject({
    email: z.string().nullable(),
    owner: z.boolean(),
    limit: count.nullable().openapi({ description: "Of each kind below, null without a limit" }),
    used: z.strictObject({ records: count, payments: count, categories: count }),
  })
  .openapi("Me");
export const accessToken = z.strictObject({ token: z.string().trim().min(1).max(200) }).openapi("AccessToken");

export const textExpense = z.strictObject({ text: z.string().min(1).max(500).openapi({ example: "coffee 50k" }) });

export const fieldsExpense = z.strictObject({
  category: categoryId,
  amount,
  currency: currency.optional(),
  note: z.string().max(500).optional(),
  day: day.optional(),
});

export const newExpense = z.union([textExpense, fieldsExpense]).openapi("NewExpense");

export const expense = z
  .strictObject({ id: z.number().int(), day, amount, currency, category: z.string(), note: z.string() })
  .openapi("Expense");

export const newExpenses = z.strictObject({ items: z.array(fieldsExpense).min(1).max(MAX_BATCH) }).openapi("NewExpenses");
export const savedExpenses = z.strictObject({ items: z.array(expense) }).openapi("SavedExpenses");

const sums = z.array(z.strictObject({ currency, total: z.number().int() }));
export const expenseList = z
  .strictObject({
    items: z.array(expense),
    page: z.number().int(),
    limit: z.number().int(),
    total: z.number().int(),
    sums,
    days: z.array(z.strictObject({ day, sums })),
  })
  .openapi("ExpenseList");
export const deleted = z.strictObject({ deleted: z.number().int() }).openapi("Deleted");

export const expenseChange = fieldsExpense
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, "Nothing to change")
  .refine((changes) => !changes.currency || changes.amount, "A new currency needs a new amount")
  .openapi("ExpenseChange");

export const imported = z
  .strictObject({
    added: z.number().int(),
    duplicates: z.number().int(),
    unknownCategories: z.array(z.string()),
    errors: z.array(z.strictObject({ line: z.number().int(), message: z.string() })),
  })
  .openapi("Imported");
export const importQuery = z.object({ dryRun: z.enum(["true", "false"]).default("false") });

export const newCategory = z.strictObject({ name: z.string().trim().min(1).max(40) }).openapi("NewCategory");
export const category = z.strictObject({ id: z.string(), name: z.string(), custom: z.boolean() }).openapi("Category");
export const categoryList = z.strictObject({ items: z.array(category) }).openapi("CategoryList");
export const categoryParam = z.object({ id: z.string() });

export const budgetLimit = z.strictObject({ amount, currency: currency.optional() }).openapi("BudgetLimit");
const savedBudget = z.strictObject({ category: z.string(), amount, currency });
export const budget = savedBudget.openapi("Budget");
export const budgetList = z
  .strictObject({
    month: z.string(),
    items: z.array(
      savedBudget.extend({
        spent: z.number().int(),
        planned: z.number().int(),
        remaining: z.number().int(),
        percent: z.number().int(),
        status: z.enum(["ok", "warning", "short", "exceeded"]),
        payments: z.array(z.strictObject({ name: z.string(), due: z.string(), amount, currency })),
      }),
    ),
    payments: z.array(
      z.strictObject({
        id: z.number().int(),
        name: z.string(),
        category: z.string(),
        due: z.string(),
        amount,
        currency,
        every: z.enum(EVERY),
        reserved: z.boolean(),
        isNext: z.boolean(),
        earliest: z.string(),
      }),
    ),
    rates: z.array(z.strictObject({ from: currency, to: currency, rate: z.number() })),
  })
  .openapi("BudgetList");
export const budgetParam = z.object({ category: z.string() });

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).openapi({ example: "2026-12" });
export const budgetQuery = z.object({ month: month.optional() });

const scheduleFields = z.strictObject({
  name: z.string().trim().min(1).max(100).openapi({ example: "Rent" }),
  category: categoryId,
  amount,
  currency: currency.optional(),
  every: z.enum(EVERY),
  next: day,
});
export const newSchedule = scheduleFields.openapi("NewSchedule");
export const scheduleChange = scheduleFields
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, "Nothing to change")
  .refine((changes) => !changes.currency || changes.amount, "A new currency needs a new amount")
  .openapi("ScheduleChange");
export const schedule = scheduleFields
  .extend({ id: z.number().int(), currency, status: z.enum(["overdue", "today", "soon", "later"]) })
  .openapi("Schedule");
export const scheduleList = z.strictObject({ items: z.array(schedule) }).openapi("ScheduleList");
export const scheduleDue = z.strictObject({ due: day }).openapi("ScheduleDue");
export const scheduleMove = z.strictObject({ due: day, month, following: z.boolean().default(false) }).openapi("ScheduleMove");
export const scheduleReserved = z.strictObject({ due: day, reserved: z.boolean() }).openapi("ScheduleReserved");
export const paidSchedule = z.strictObject({ expense, schedule: schedule.nullable() }).openapi("PaidSchedule");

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
  category: z.string().min(1).optional(),
  q: z.string().trim().min(1).max(100).optional().openapi({ description: "Text inside the comment or the category name" }),
  currency: currency.optional(),
  min: z.coerce.number().int().positive().optional(),
  max: z.coerce.number().int().positive().optional(),
  sort: z.enum(["newest", "oldest", "largest", "smallest"]).default("newest"),
  limit: z.coerce.number().int().min(1).max(500).default(50),
  page: z.coerce.number().int().min(1).default(1),
}).refine(({ min, max, currency }) => currency || (min ?? max) === undefined, { path: ["currency"], message: "Needed with min and max" })
  .refine(({ min = 0, max = Infinity }) => min <= max, { path: ["min"], message: "Greater than max" });

export const dayQuery = z.object({ date: day.optional(), currency: currency.optional() });
export const weekQuery = z.object({ currency: currency.optional() });
export const monthQuery = z.object({
  month: month.optional(),
  currency: currency.optional(),
});
