import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "./api.ts";
import { Confirm } from "./Dialog.tsx";
import { EditIcon } from "./EditIcon.tsx";
import { ExpenseDialog } from "./ExpenseDialog.tsx";
import { formatAmount, groupByDay, periodRange, totalsByCurrency, type Expense, type Period } from "./logic.ts";
import { today } from "./today.ts";
import { useCategories } from "./useCategories.ts";

const LIMIT = 500;
const PERIODS: [Period, string][] = [
  ["week", "This week"],
  ["month", "This month"],
  ["previous", "Previous month"],
  ["all", "All time"],
];

const dayTitle = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC", weekday: "short", day: "numeric", month: "long", year: "numeric",
  });

const sumOf = (records: Expense[]) =>
  totalsByCurrency(records).map((sum) => formatAmount(sum.total, sum.currency)).join(" + ");

export function History() {
  const client = useQueryClient();
  const { items: categories, nameOf } = useCategories();
  const [period, setPeriod] = useState<Period>("month");
  const [category, setCategory] = useState("");
  // Days are folded, or unfolded when a category is chosen. These ones are the other way round.
  const [flipped, setFlipped] = useState<string[]>([]);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [deleting, setDeleting] = useState<Expense | "today" | null>(null);

  const range = periodRange(period, today());
  const records = useQuery({
    queryKey: ["expenses", range, category],
    queryFn: () => api.list({ ...range, category, limit: LIMIT }),
  });
  const todays = useQuery({
    queryKey: ["expenses", "today", today()],
    queryFn: () => api.list({ from: today(), to: today(), limit: LIMIT }),
  });
  const remove = useMutation({
    mutationFn: (target: Expense | "today"): Promise<unknown> =>
      target === "today" ? api.clearToday() : api.remove(target.id),
    onSettled: () => client.invalidateQueries(),
  });
  const assign = useMutation({
    mutationFn: ({ id, category }: { id: number; category: string }) => api.change(id, { category }),
    onSettled: () => client.invalidateQueries(),
  });

  const items = records.data?.items ?? [];
  const todayCount = todays.data?.items.length ?? 0;
  const error = records.error ?? remove.error ?? assign.error;
  const toggle = (day: string) =>
    setFlipped((days) => (days.includes(day) ? days.filter((d) => d !== day) : [...days, day]));

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <label>
          <span className="sr-only">Period</span>
          <select className="pill select" value={period} onChange={(e) => setPeriod(e.target.value as Period)}>
            {PERIODS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label>
          <span className="sr-only">Category</span>
          <select
            className="pill select max-w-60"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setFlipped([]);
            }}
          >
            <option value="">All categories</option>
            {[...categories.map(({ id }) => id), "other"].map((id) => <option key={id} value={id}>{nameOf(id)}</option>)}
          </select>
        </label>
        {/* It deletes every record of today, so it is not offered next to a filtered list. */}
        {todayCount > 0 && !category && (
          <button className="pill sm:ml-auto" onClick={() => setDeleting("today")}>Delete today's records</button>
        )}
      </div>

      {error && <p className="error mb-4" role="alert">{error.message}</p>}
      {records.isPending && <p className="text-muted">Loading…</p>}
      {records.data && !items.length && <p className="py-10 text-center font-bold">No transactions</p>}
      {items.length === LIMIT && <p className="mb-3 text-muted">Showing the latest {LIMIT} records.</p>}

      {category && items.length > 0 && (
        <p className="mb-3 text-sm text-muted" data-testid="filter-total">
          {items.length} {items.length === 1 ? "record" : "records"}, {sumOf(items)}
        </p>
      )}

      {groupByDay(items).map(([day, list]) => {
        const open = flipped.includes(day) !== Boolean(category);
        return (
          <section key={day} className="card mb-2 !py-1" data-testid={`day-${day}`}>
            <h2>
              <button className="flex w-full cursor-pointer items-center gap-3 py-3 text-left" aria-expanded={open} onClick={() => toggle(day)}>
                <span className="text-muted" aria-hidden="true">{open ? "▾" : "▸"}</span>
                <span className="flex-1">{dayTitle(day)}</span>
                <span className="text-right font-semibold" data-testid="day-total">
                  {sumOf(list)}
                </span>
              </button>
            </h2>
            {open && (
              <ul className="divide-y divide-line border-t border-line">
                {list.map((item) => (
                  <li key={item.id} className="flex items-center gap-4 py-3" data-testid={`expense-${item.id}`}>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold" data-testid="expense-category">{nameOf(item.category)}</p>
                      {item.note && <p className="truncate text-sm text-muted" data-testid="expense-note">{item.note}</p>}
                      {item.category === "other" && (
                        <select
                          className="pill select mt-2 max-w-full"
                          aria-label={`Category of ${item.note || formatAmount(item.amount, item.currency)}`}
                          value=""
                          disabled={assign.isPending}
                          onChange={(e) => assign.mutate({ id: item.id, category: e.target.value })}
                        >
                          <option value="" disabled>Set category</option>
                          {categories.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                        </select>
                      )}
                    </div>
                    <span className="font-semibold" data-testid="expense-amount">
                      {formatAmount(item.amount, item.currency)}
                    </span>
                    <button
                      className="pill"
                      aria-label={`Edit ${nameOf(item.category)} ${formatAmount(item.amount, item.currency)}`}
                      onClick={() => setEditing(item)}
                    >
                      <EditIcon />
                    </button>
                    <button
                      className="pill -ml-2"
                      aria-label={`Delete ${nameOf(item.category)} ${formatAmount(item.amount, item.currency)}`}
                      onClick={() => setDeleting(item)}
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}

      {editing && <ExpenseDialog expense={editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <Confirm
          title={deleting === "today" ? "Delete today's records" : "Delete record"}
          message={
            deleting === "today"
              ? `Records to delete: ${todayCount}. This cannot be undone.`
              : `${nameOf(deleting.category)}, ${formatAmount(deleting.amount, deleting.currency)}. This cannot be undone.`
          }
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            remove.mutate(deleting);
            setDeleting(null);
          }}
        />
      )}
    </>
  );
}
