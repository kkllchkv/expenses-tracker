import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { MoneySum } from "../../core/src/index.ts";
import { api } from "./api.ts";
import { Confirm } from "./Dialog.tsx";
import { EditIcon } from "./EditIcon.tsx";
import { ExpenseDialog } from "./ExpenseDialog.tsx";
import { HistoryFilters, useHistoryFilters } from "./HistoryFilters.tsx";
import { formatAmount, groupByDay, type Expense } from "./logic.ts";
import { today } from "./today.ts";
import { useCategories } from "./useCategories.ts";

const PAGE_SIZE = 50;

const dayTitle = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC", weekday: "short", day: "numeric", month: "long", year: "numeric",
  });

const shortDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });

const formatSums = (sums: MoneySum[]) => sums.map((sum) => formatAmount(sum.total, sum.currency)).join(" + ");

export function History() {
  const client = useQueryClient();
  const { nameOf } = useCategories();
  const [page, setPage] = useState(1);
  // Days are folded, or unfolded when a filter is on. These ones are the other way round.
  const [flipped, setFlipped] = useState<string[]>([]);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [deleting, setDeleting] = useState<Expense | "today" | null>(null);
  const filters = useHistoryFilters(() => {
    setPage(1);
    setFlipped([]);
  });
  const { filtered } = filters;

  const request = { ...filters.request, page, limit: PAGE_SIZE };
  const records = useQuery({
    queryKey: ["expenses", request],
    queryFn: () => api.list(request),
    placeholderData: keepPreviousData,
  });
  const todays = useQuery({
    queryKey: ["expenses", "today", today()],
    queryFn: () => api.list({ from: today(), to: today(), limit: 1 }),
  });
  const remove = useMutation({
    mutationFn: (target: Expense | "today"): Promise<unknown> =>
      target === "today" ? api.clearToday() : api.remove(target.id),
    onSettled: () => client.invalidateQueries(),
  });

  const { items = [], total = 0, sums = [], days = [] } = records.data ?? {};
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  // The last record of the last page was deleted.
  useEffect(() => {
    if (records.data && !records.isPlaceholderData && page > pages) setPage(pages);
  }, [records.data, records.isPlaceholderData, page, pages]);

  const todayCount = todays.data?.total ?? 0;
  const error = records.error ?? remove.error;
  const byDay = filters.form.sort === "newest" || filters.form.sort === "oldest";
  const toggle = (day: string) =>
    setFlipped((all) => (all.includes(day) ? all.filter((d) => d !== day) : [...all, day]));
  const row = (item: Expense, dated = false) => (
    <Row key={item.id} item={item} dated={dated} onEdit={() => setEditing(item)} onDelete={() => setDeleting(item)} />
  );

  return (
    <>
      <HistoryFilters state={filters} />
      {error && <p className="error mb-4" role="alert">{error.message}</p>}
      {records.isPending && <p className="text-muted">Loading…</p>}
      {records.data && !total && (
        <div className="py-10 text-center">
          <p className="font-bold">{filtered ? "Nothing found" : "No transactions"}</p>
          {filtered && filters.form.period !== "all" && (
            <button className="pill mt-3" onClick={() => filters.set({ period: "all" })}>Search all time</button>
          )}
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 empty:hidden">
        {filtered && total > 0 && (
          <p className="text-sm text-muted" data-testid="filter-total" role="status">
            {total} {total === 1 ? "record" : "records"}, {formatSums(sums)}
          </p>
        )}
        {/* It deletes every record of today, so it is not offered next to a filtered list. */}
        {todayCount > 0 && !filtered && (
          <button className="pill" onClick={() => setDeleting("today")}>Delete today's records</button>
        )}
      </div>

      {!byDay && items.length > 0 && (
        <ul className="card divide-y divide-line !py-1" data-testid="records">{items.map((item) => row(item, true))}</ul>
      )}
      {byDay && groupByDay(items).map(([day, list]) => {
        const open = flipped.includes(day) !== filtered;
        return (
          <section key={day} className="card mb-2 !py-1" data-testid={`day-${day}`}>
            <h2>
              <button className="flex w-full cursor-pointer items-center gap-3 py-3 text-left" aria-expanded={open} onClick={() => toggle(day)}>
                <span className="text-muted" aria-hidden="true">{open ? "▾" : "▸"}</span>
                <span className="flex-1">{dayTitle(day)}</span>
                <span className="text-right font-semibold" data-testid="day-total">
                  {formatSums(days.find((other) => other.day === day)?.sums ?? [])}
                </span>
              </button>
            </h2>
            {open && <ul className="divide-y divide-line border-t border-line">{list.map((item) => row(item))}</ul>}
          </section>
        );
      })}

      {pages > 1 && (
        <nav className="mt-4 flex items-center justify-center gap-4" aria-label="Pages">
          <button className="pill disabled:opacity-40" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span className="text-sm text-muted" data-testid="page">Page {page} of {pages}</span>
          <button className="pill disabled:opacity-40" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
        </nav>
      )}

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

function Row({ item, dated, onEdit, onDelete }: { item: Expense; dated: boolean; onEdit: () => void; onDelete: () => void }) {
  const client = useQueryClient();
  const { items: categories, nameOf } = useCategories();
  const assign = useMutation({
    mutationFn: (category: string) => api.change(item.id, { category }),
    onSettled: () => client.invalidateQueries(),
  });
  const amount = formatAmount(item.amount, item.currency);
  const name = nameOf(item.category);
  return (
    <li className="flex items-center gap-4 py-3" data-testid={`expense-${item.id}`}>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold" data-testid="expense-category">{name}</p>
        {item.note && <p className="truncate text-sm text-muted" data-testid="expense-note">{item.note}</p>}
        {dated && <p className="truncate text-sm text-muted" data-testid="expense-day">{shortDay(item.day)}</p>}
        {item.category === "other" && (
          <select
            className="pill select mt-2 max-w-full"
            aria-label={`Category of ${item.note || amount}`}
            value=""
            disabled={assign.isPending}
            onChange={(e) => assign.mutate(e.target.value)}
          >
            <option value="" disabled>Set category</option>
            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        )}
        {assign.error && <p className="error" role="alert">{assign.error.message}</p>}
      </div>
      <span className="font-semibold" data-testid="expense-amount">{amount}</span>
      <button className="pill" aria-label={`Edit ${name} ${amount}`} onClick={onEdit}><EditIcon /></button>
      <button className="pill -ml-2" aria-label={`Delete ${name} ${amount}`} onClick={onDelete}>✕</button>
    </li>
  );
}
