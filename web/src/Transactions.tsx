import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { categoryName } from "../../core/src/index.ts";
import { api } from "./api.ts";
import { Confirm } from "./Dialog.tsx";
import { formatAmount, groupByDay, periodRange, type Expense, type Period } from "./logic.ts";
import { QuickAdd } from "./QuickAdd.tsx";
import { today } from "./today.ts";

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

export function Transactions() {
  const client = useQueryClient();
  const [period, setPeriod] = useState<Period>("month");
  const [deleting, setDeleting] = useState<Expense | "today" | null>(null);

  const range = periodRange(period, today());
  const records = useQuery({ queryKey: ["expenses", range], queryFn: () => api.list({ ...range, limit: LIMIT }) });
  const todays = useQuery({
    queryKey: ["expenses", "today", today()],
    queryFn: () => api.list({ from: today(), to: today(), limit: LIMIT }),
  });
  const refresh = () => client.invalidateQueries();
  const remove = useMutation({
    mutationFn: (target: Expense | "today"): Promise<unknown> =>
      target === "today" ? api.clearToday() : api.remove(target.id),
    onSettled: refresh,
  });

  const items = records.data?.items ?? [];
  const todayCount = todays.data?.items.length ?? 0;
  const error = records.error ?? remove.error;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <label>
          <span className="sr-only">Period</span>
          <select className="pill select" value={period} onChange={(e) => setPeriod(e.target.value as Period)}>
            {PERIODS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {todayCount > 0 && (
          <button className="pill" onClick={() => setDeleting("today")}>Delete today's records</button>
        )}
      </div>

      <QuickAdd />
      {error && <p className="error mb-4" role="alert">{error.message}</p>}

      {records.isPending && <p className="text-muted">Loading…</p>}
      {records.data && !items.length && <p className="py-16 text-center font-bold">No transactions</p>}
      {items.length === LIMIT && <p className="mb-3 text-muted">Showing the latest {LIMIT} records.</p>}

      {groupByDay(items).map(([day, list]) => (
        <section key={day} className="mb-4" data-testid={`day-${day}`}>
          <h2 className="mb-2 text-sm text-muted">{dayTitle(day)}</h2>
          <ul className="card divide-y divide-line !py-1">
            {list.map((item) => (
              <li key={item.id} className="flex items-center gap-4 py-3" data-testid={`expense-${item.id}`}>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold" data-testid="expense-category">{categoryName(item.category)}</p>
                  {item.note && <p className="truncate text-sm text-muted" data-testid="expense-note">{item.note}</p>}
                </div>
                <span className="font-semibold" data-testid="expense-amount">
                  {formatAmount(item.amount, item.currency)}
                </span>
                <button
                  className="pill"
                  aria-label={`Delete ${categoryName(item.category)} ${formatAmount(item.amount, item.currency)}`}
                  onClick={() => setDeleting(item)}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {deleting && (
        <Confirm
          title={deleting === "today" ? "Delete today's records" : "Delete record"}
          message={
            deleting === "today"
              ? `Records to delete: ${todayCount}. This cannot be undone.`
              : `${categoryName(deleting.category)}, ${formatAmount(deleting.amount, deleting.currency)}. This cannot be undone.`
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
