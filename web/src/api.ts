// Every request of the application.
import type { Budget, BudgetState, Category, Currency, Every, MoneySum, ScheduleFields, ScheduleStatus } from "../../core/src/index.ts";
import type { Expense, Rate } from "./logic.ts";

const TOKEN_KEY = "expenses-token";

export const token = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (value: string) => localStorage.setItem(TOKEN_KEY, value),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export type Sort = "newest" | "oldest" | "largest" | "smallest";

export interface ListFilter {
  from?: string;
  to?: string;
  category?: string;
  q?: string;
  currency?: Currency;
  min?: number;
  max?: number;
  sort?: Sort;
  limit?: number;
  page?: number;
}

export interface ExpenseList {
  items: Expense[];
  page: number;
  limit: number;
  total: number;
  sums: MoneySum[];
  days: { day: string; sums: MoneySum[] }[];
}

export interface Imported {
  added: number;
  duplicates: number;
  unknownCategories: string[];
  errors: { line: number; message: string }[];
}

export interface Me {
  email: string | null;
  owner: boolean;
  // Of records, of scheduled payments and of own categories. Null without a limit.
  limit: number | null;
  used: { records: number; payments: number; categories: number };
}

export interface Session {
  token: string;
  email: string;
}

export type Schedule = ScheduleFields & { id: number; status: ScheduleStatus };
export type BudgetItem = Budget & BudgetState & { payments: { name: string; due: string; amount: number; currency: Currency }[] };
// A payment of a schedule in a month, "id" is the schedule.
export interface PlannedPayment {
  id: number;
  name: string;
  category: string;
  due: string;
  amount: number;
  currency: Currency;
  every: Every;
  // Whether it takes money from the budgets.
  reserved: boolean;
  isNext: boolean;
  // The first month it can be moved to with the following ones.
  earliest: string;
}
export interface MonthBudgets {
  month: string;
  items: BudgetItem[];
  payments: PlannedPayment[];
  rates: Rate[];
}
export type OwnedCategory = Category & { custom: boolean };

export interface Report {
  from: string;
  to: string;
  currency: Currency | null;
  groups: {
    currency: Currency;
    total: number;
    averagePerDay: number | null;
    categories: { category: string; total: number; share: number }[];
  }[];
  rates: Rate[];
}

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (handler: () => void) => {
  onUnauthorized = handler;
};

async function request<T>(path: string, init: RequestInit = {}, bearer = token.get()): Promise<T> {
  const response = await send(path, init, bearer);
  return response.status === 204 ? (undefined as T) : response.json();
}

// The answer as it is, after the errors are handled.
async function send(path: string, init: RequestInit, bearer: string | null): Promise<Response> {
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${bearer ?? ""}`, ...init.headers },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    if (response.status === 401 && bearer === token.get()) onUnauthorized();
    throw new ApiError(response.status, body?.error?.message ?? "The server does not answer");
  }
  return response;
}

const query = (params: Record<string, string | number | undefined>) => {
  const entries = Object.entries(params).filter(([, value]) => value !== undefined && value !== "");
  return entries.length ? `?${new URLSearchParams(entries.map(([k, v]) => [k, String(v)]))}` : "";
};

export const api = {
  // Without the saved token: a wrong password is not an expired session.
  login: (body: object) => request<Session>("/auth/login", { method: "POST", body: JSON.stringify(body) }, ""),
  register: (body: object) => request<Session>("/auth/register", { method: "POST", body: JSON.stringify(body) }, ""),
  logout: () => request<void>("/auth/logout", { method: "POST" }),
  me: () => request<Me>("/auth/me"),
  useAccessToken: (accessToken: string) => request<void>("/auth/access", { method: "POST", body: JSON.stringify({ token: accessToken }) }),
  makeAccessToken: () => request<{ token: string }>("/auth/access-tokens", { method: "POST" }),
  list: (filter: ListFilter) => request<ExpenseList>(`/expenses${query({ ...filter })}`),
  create: (body: object) => request<Expense>("/expenses", { method: "POST", body: JSON.stringify(body) }),
  createMany: (items: object[]) => request<{ items: Expense[] }>("/expenses/batch", { method: "POST", body: JSON.stringify({ items }) }),
  remove: (id: number) => request<void>(`/expenses/${id}`, { method: "DELETE" }),
  change: (id: number, changes: object) =>
    request<Expense>(`/expenses/${id}`, { method: "PATCH", body: JSON.stringify(changes) }),
  budgets: (month: string) => request<MonthBudgets>(`/budgets${query({ month })}`),
  saveBudget: ({ category, month, ...limit }: Budget & { month: string }) =>
    request<Budget>(`/budgets/${category}${query({ month })}`, { method: "PUT", body: JSON.stringify(limit) }),
  removeBudget: ({ category, month }: { category: string; month: string }) =>
    request<void>(`/budgets/${category}${query({ month })}`, { method: "DELETE" }),
  schedules: () => request<{ items: Schedule[] }>("/schedules"),
  addSchedule: (fields: object) => request<Schedule>("/schedules", { method: "POST", body: JSON.stringify(fields) }),
  changeSchedule: (id: number, changes: object) =>
    request<Schedule>(`/schedules/${id}`, { method: "PATCH", body: JSON.stringify(changes) }),
  removeSchedule: (id: number) => request<void>(`/schedules/${id}`, { method: "DELETE" }),
  // "due" is the payment on the screen: the server refuses to handle it twice.
  handleSchedule: (id: number, action: "pay" | "skip", due: string) =>
    request(`/schedules/${id}/${action}`, { method: "POST", body: JSON.stringify({ due }) }),
  movePayment: ({ id, ...move }: { id: number; due: string; month: string; following: boolean }) =>
    request<void>(`/schedules/${id}/move`, { method: "POST", body: JSON.stringify(move) }),
  reservePayment: ({ id, ...change }: { id: number; due: string; reserved: boolean }) =>
    request<void>(`/schedules/${id}/reserved`, { method: "PUT", body: JSON.stringify(change) }),
  exportCsv: async () => (await send("/expenses/export", {}, token.get())).blob(),
  importCsv: (text: string, dryRun: boolean) =>
    request<Imported>(`/expenses/import?dryRun=${dryRun}`, { method: "POST", body: text, headers: { "Content-Type": "text/csv" } }),
  categories: () => request<{ items: OwnedCategory[] }>("/categories"),
  addCategory: (name: string) => request<OwnedCategory>("/categories", { method: "POST", body: JSON.stringify({ name }) }),
  removeCategory: (id: string) => request<void>(`/categories/${id}`, { method: "DELETE" }),
  clearToday: () => request<{ deleted: number }>("/expenses/today", { method: "DELETE" }),
  report: (period: "day" | "week" | "month", currency?: Currency) =>
    request<Report>(`/reports/${period}${query({ currency })}`),
};
