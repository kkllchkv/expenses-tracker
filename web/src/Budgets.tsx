import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { NavLink } from "react-router";
import { isBudgetMonth, shiftMonth, TOTAL } from "../../core/src/index.ts";
import { api, type BudgetItem } from "./api.ts";
import { BudgetDialog } from "./BudgetDialog.tsx";
import { Confirm } from "./Dialog.tsx";
import { EditIcon } from "./EditIcon.tsx";
import { convert, formatAmount, monthTitle, shortDay, type Rate } from "./logic.ts";
import { budgetsQuery, Planner, RatesLine } from "./Planner.tsx";
import { today } from "./today.ts";
import { useCategories } from "./useCategories.ts";

const STATUS = {
  ok: { text: "", color: "text-muted", bar: "bg-accent" },
  warning: { text: "Near the limit", color: "text-warning", bar: "bg-warning" },
  short: { text: "Planned payments do not fit", color: "text-warning", bar: "bg-warning" },
  exceeded: { text: "Over budget", color: "text-danger", bar: "bg-danger" },
};

const currentMonth = () => today().slice(0, 7);

const useBudgets = (month: string) => useQuery(budgetsQuery(month));

// Months side by side on the board, and its pages: the year from the current month on.
const BOARD_MONTHS = 3;
const BOARD_PAGES = 4;

const VIEW_KEY = "expenses-budgets-view";
type View = "month" | "board";

function useScopes() {
  const { items, nameOf } = useCategories();
  return {
    scopes: [{ id: TOTAL, name: "All expenses" }, ...items],
    scopeName: (id: string) => (id === TOTAL ? "All expenses" : nameOf(id)),
  };
}

export function Budgets() {
  const [view, setView] = useState<View>(() => (localStorage.getItem(VIEW_KEY) === "board" ? "board" : "month"));
  const [chosen, setChosen] = useState(currentMonth);
  // The page may stay open until the next month.
  const month = isBudgetMonth(chosen, today()) ? chosen : currentMonth();
  const board = view === "board";

  const index = monthsBetween(currentMonth(), month);
  const page = Math.min(Math.floor(index / BOARD_MONTHS), BOARD_PAGES - 1);
  const months = board ? Array.from({ length: BOARD_MONTHS }, (_, i) => shiftMonth(currentMonth(), page * BOARD_MONTHS + i)) : [month];
  const target = (by: number) => (board ? shiftMonth(currentMonth(), (page + by) * BOARD_MONTHS) : shiftMonth(month, by));
  const canTurn = (by: number) => (board ? page + by >= 0 && page + by < BOARD_PAGES : isBudgetMonth(target(by), today()));
  const turn = (by: number) => {
    if (canTurn(by)) setChosen(target(by));
  };
  const change = (next: View) => {
    localStorage.setItem(VIEW_KEY, next);
    setView(next);
  };
  const arrow = (by: 1 | -1, name: string) => (
    // "data-page": a block held over the button turns the page.
    <button
      className="pill !px-3 disabled:cursor-default disabled:opacity-40"
      data-page={by}
      aria-label={`${name} ${board ? "months" : "month"}`}
      disabled={!canTurn(by)}
      onClick={() => turn(by)}
    >
      {by < 0 ? "‹" : "›"}
    </button>
  );

  return (
    <div className={board ? "" : "mx-auto max-w-2xl"}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 sm:gap-2" role="group" aria-label="Month">
          {arrow(-1, "Previous")}
          <p className="text-center text-muted sm:min-w-36" aria-live="polite" data-testid="budget-month">
            {board ? `${monthTitle(months[0]!, "short")} – ${monthTitle(months.at(-1)!, "short")}` : monthTitle(month)}
          </p>
          {arrow(1, "Next")}
        </div>
        <div className="segmented" role="group" aria-label="View">
          <button aria-pressed={!board} onClick={() => change("month")}>Month</button>
          <button aria-pressed={board} onClick={() => change("board")}>Board</button>
        </div>
      </div>
      {!board && <MonthLimits month={month} />}
      <Planner months={months} board={board} onTurn={turn} />
    </div>
  );
}

const monthsBetween = (from: string, to: string) => {
  let count = 0;
  while (shiftMonth(from, count) < to) count += 1;
  return count;
};

function MonthLimits({ month }: { month: string }) {
  const client = useQueryClient();
  const { scopes, scopeName } = useScopes();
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
    <>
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
            rates={budgets.data!.rates}
            name={scopeName(item.category)}
            onEdit={() => setEditing(item)}
            onDelete={() => setDeleting(item)}
          />
        ))}
      </ul>
      {budgets.data && free.length > 0 && (
        <button className="pill mt-3 w-full" onClick={() => setEditing("new")}>Set budget</button>
      )}
      <RatesLine rates={budgets.data?.rates ?? []} />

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
    </>
  );
}

function BudgetCard(props: { item: BudgetItem; rates: Rate[]; name: string; onEdit: () => void; onDelete: () => void }) {
  const { item, rates, name } = props;
  const [open, setOpen] = useState(false);
  const width = (value: number) => `${Math.min((value * 100) / item.amount, 100)}%`;
  const { text, color, bar } = STATUS[item.status];
  const money = (value: number) => formatAmount(value, item.currency);
  return (
    <li className="card" data-testid={`budget-${item.category}`}>
      <div className="flex items-center gap-2">
        <h2 className="min-w-0 flex-1 truncate font-bold">{name}</h2>
        <button className="pill" aria-label={`Edit budget ${name}`} onClick={props.onEdit}><EditIcon /></button>
        <button className="pill" aria-label={`Delete budget ${name}`} onClick={props.onDelete}>✕</button>
      </div>
      <p className="mt-2 flex items-baseline justify-between gap-x-3">
        <span>
          <span className="text-xl font-bold" data-testid="budget-spent">{money(item.spent)}</span>
          {item.planned > 0 && <> <span className="whitespace-nowrap" data-testid="budget-planned">+ {money(item.planned)} planned</span></>}
          {" "}<span className="whitespace-nowrap text-muted">of {money(item.amount)}</span>
        </span>
        <span className="shrink-0 text-muted" data-testid="budget-percent">{item.percent}%</span>
      </p>
      <div className="my-2 flex h-2 overflow-hidden rounded-full bg-field" aria-hidden="true">
        <div className={`h-full shrink-0 ${bar}`} style={{ width: width(item.spent) }} />
        <div className={`h-full opacity-45 ${bar}`} style={{ width: width(item.planned) }} />
      </div>
      <p className={`text-sm ${color}`} data-testid="budget-status">
        {text && `${text}: `}
        {item.remaining >= 0 ? `${money(item.remaining)} left` : `${money(-item.remaining)} over`}
      </p>
      {/* The payments of the total are all listed under the budgets. */}
      {item.category !== TOTAL && item.payments.length > 0 && (
        <button className="mt-2 cursor-pointer text-sm font-semibold" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="text-muted" aria-hidden="true">{open ? "▾" : "▸"}</span> Planned payments: {item.payments.length}
        </button>
      )}
      {open && item.payments.length > 0 && (
        <ul className="mt-1 divide-y divide-line text-sm">
          {item.payments.map((payment, index) => (
            <li key={index} className="flex justify-between gap-3 py-2" data-testid="budget-payment">
              <span className="min-w-0">
                <span className="block truncate">{payment.name}</span>
                <span className="text-muted">{shortDay(payment.due)}</span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block">{money(convert(payment.amount, payment.currency, item.currency, rates) ?? 0)}</span>
                {payment.currency !== item.currency && <span className="text-muted">{formatAmount(payment.amount, payment.currency)}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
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
