import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { NavLink } from "react-router";
import { isBudgetMonth, shiftMonth, TOTAL } from "../../core/src/index.ts";
import { api, type BudgetItem } from "./api.ts";
import { BudgetDialog } from "./BudgetDialog.tsx";
import { Confirm } from "./Dialog.tsx";
import { EditIcon } from "./EditIcon.tsx";
import { formatAmount } from "./logic.ts";
import { today } from "./today.ts";
import { useCategories } from "./useCategories.ts";

const STATUS = {
  ok: { text: "", color: "text-muted", bar: "bg-accent" },
  warning: { text: "Near the limit", color: "text-warning", bar: "bg-warning" },
  exceeded: { text: "Over budget", color: "text-danger", bar: "bg-danger" },
};

const currentMonth = () => today().slice(0, 7);

// The day is in the key: the rates are of today.
const useBudgets = (month: string) => useQuery({ queryKey: ["budgets", month, today()], queryFn: () => api.budgets(month) });

const monthTitle = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", year: "numeric" });

function useScopes() {
  const { items, nameOf } = useCategories();
  return {
    scopes: [{ id: TOTAL, name: "All expenses" }, ...items],
    scopeName: (id: string) => (id === TOTAL ? "All expenses" : nameOf(id)),
  };
}

export function Budgets() {
  const client = useQueryClient();
  const { scopes, scopeName } = useScopes();
  const [chosen, setChosen] = useState(currentMonth);
  // The page may stay open until the next month.
  const month = isBudgetMonth(chosen, today()) ? chosen : currentMonth();
  const title = monthTitle(month);
  const budgets = useBudgets(month);
  const [editing, setEditing] = useState<BudgetItem | "new" | null>(null);
  const [deleting, setDeleting] = useState<BudgetItem | null>(null);
  const remove = useMutation({
    mutationFn: api.removeBudget,
    onSettled: () => client.invalidateQueries({ queryKey: ["budgets"] }),
  });

  const items = budgets.data?.items ?? [];
  const free = scopes.filter(({ id }) => !items.some((item) => item.category === id));
  const error = budgets.error ?? remove.error;

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-1 sm:gap-2" role="group" aria-label="Month">
          <MonthButton name="Previous month" sign="‹" to={shiftMonth(month, -1)} onChoose={setChosen} />
          <p className="text-center text-muted sm:min-w-36" aria-live="polite" data-testid="budget-month">{title}</p>
          <MonthButton name="Next month" sign="›" to={shiftMonth(month, 1)} onChoose={setChosen} />
        </div>
        {budgets.data && free.length > 0 && <button className="button" onClick={() => setEditing("new")}>Set budget</button>}
      </div>
      {error && <p className="error mb-4" role="alert">{error.message}</p>}
      {budgets.isPending && <p className="text-muted">Loading…</p>}
      {budgets.data && !items.length && (
        <div className="card py-10 text-center">
          <p className="font-bold">No budgets yet</p>
          <p className="mt-1 text-sm text-muted">Set a monthly limit to see how much is left.</p>
        </div>
      )}

      <ul className="space-y-3">
        {items.map((item) => (
          <BudgetCard
            key={item.category}
            item={item}
            name={scopeName(item.category)}
            onEdit={() => setEditing(item)}
            onDelete={() => setDeleting(item)}
          />
        ))}
      </ul>
      {budgets.data && budgets.data.rates.length > 0 && (
        <p className="mt-4 text-sm text-muted" data-testid="rates">
          Today's rates: {budgets.data.rates.map((r) => `1 ${r.from} = ${Number(r.rate.toPrecision(4))} ${r.to}`).join(", ")}
        </p>
      )}

      {editing && (
        <BudgetDialog
          month={month}
          title={title}
          budget={editing === "new" ? undefined : editing}
          scopes={editing === "new" ? free : scopes}
          onClose={() => setEditing(null)}
        />
      )}
      {deleting && (
        <Confirm
          title="Delete budget"
          message={`${scopeName(deleting.category)}, ${formatAmount(deleting.amount, deleting.currency)} a month. Removed from ${title} on, later months too. Your records stay.`}
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            remove.mutate({ category: deleting.category, month });
            setDeleting(null);
          }}
        />
      )}
    </div>
  );
}

function MonthButton(props: { name: string; sign: string; to: string; onChoose: (month: string) => void }) {
  return (
    <button
      className="pill !px-3 disabled:cursor-default disabled:opacity-40"
      aria-label={props.name}
      disabled={!isBudgetMonth(props.to, today())}
      onClick={() => props.onChoose(props.to)}
    >
      {props.sign}
    </button>
  );
}

function BudgetCard(props: { item: BudgetItem; name: string; onEdit: () => void; onDelete: () => void }) {
  const { item, name } = props;
  const { text, color, bar } = STATUS[item.status];
  const money = (value: number) => formatAmount(value, item.currency);
  return (
    <li className="card" data-testid={`budget-${item.category}`}>
      <div className="flex items-center gap-2">
        <h2 className="min-w-0 flex-1 truncate font-bold">{name}</h2>
        <button className="pill" aria-label={`Edit budget ${name}`} onClick={props.onEdit}><EditIcon /></button>
        <button className="pill" aria-label={`Delete budget ${name}`} onClick={props.onDelete}>✕</button>
      </div>
      <p className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3">
        <span>
          <span className="text-xl font-bold" data-testid="budget-spent">{money(item.spent)}</span>
          <span className="text-muted"> of {money(item.amount)}</span>
        </span>
        <span className="text-muted" data-testid="budget-percent">{item.percent}%</span>
      </p>
      <div className="my-2 h-2 overflow-hidden rounded-full bg-field" aria-hidden="true">
        <div className={`h-full rounded-full ${bar}`} style={{ width: `${Math.min(item.percent, 100)}%` }} />
      </div>
      <p className={`text-sm ${color}`} data-testid="budget-status">
        {text && `${text}: `}
        {item.remaining >= 0 ? `${money(item.remaining)} left` : `${money(-item.remaining)} over`}
      </p>
    </li>
  );
}

// For Home. Silent when everything is fine or the budgets cannot be loaded: Budgets shows the error.
export function BudgetNotice() {
  const { scopeName } = useScopes();
  const alarming = (useBudgets(currentMonth()).data?.items ?? []).filter((item) => item.status !== "ok");
  if (!alarming.length) return null;
  return (
    <NavLink to="/budgets" className="card mb-4 block !py-3" data-testid="budget-notice">
      {alarming.map((item) => (
        <span key={item.category} className="flex justify-between gap-3 py-1 text-sm">
          <span className="min-w-0 truncate">{scopeName(item.category)}</span>
          <span className={`shrink-0 ${STATUS[item.status].color}`}>{STATUS[item.status].text}, {item.percent}%</span>
        </span>
      ))}
    </NavLink>
  );
}
