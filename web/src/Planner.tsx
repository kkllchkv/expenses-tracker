import { useMutation, useQueries, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { budgetState, isBudgetMonth, shiftMonth, TOTAL } from "../../core/src/index.ts";
import { api, type BudgetItem, type MonthBudgets, type PlannedPayment, type Schedule } from "./api.ts";
import { BudgetDialog } from "./BudgetDialog.tsx";
import { Confirm, Dialog } from "./Dialog.tsx";
import { convert, EVERY_TEXT, formatAmount, monthTitle, previewMove, shortDay, type Rate } from "./logic.ts";
import { ScheduleDialog } from "./ScheduleDialog.tsx";
import { useSchedules } from "./Schedules.tsx";
import { today } from "./today.ts";
import { useCategories } from "./useCategories.ts";
import { useDrag } from "./useDrag.ts";

// The day is in the key: the rates are of today.
export const budgetsQuery = (month: string) => ({ queryKey: ["budgets", month, today()], queryFn: () => api.budgets(month) });

interface Move {
  payment: PlannedPayment;
  // The month it is shown in: an overdue payment is in the current one.
  from: string;
  to: string;
}

// Whether the following payments can go too.
const canFollow = ({ payment, from, to }: Move) =>
  payment.every !== "once" && (to > from ? payment.every !== "year" || payment.isNext : to >= payment.earliest);

const isSame = (a: PlannedPayment, b?: PlannedPayment) => a.id === b?.id && a.due === b.due;

export function RatesLine({ rates }: { rates: Rate[] }) {
  if (!rates.length) return null;
  return (
    <p className="mt-4 text-sm text-muted" data-testid="rates">
      Today's rates: {rates.map((r) => `1 ${r.from} = ${Number(r.rate.toPrecision(4))} ${r.to}`).join(", ")}
    </p>
  );
}

// The planned payments of the months as blocks: a list under the budgets, or a board of several months.
export function Planner({ months, board, onTurn }: { months: string[]; board: boolean; onTurn: (by: number) => void }) {
  const client = useQueryClient();
  const queries = useQueries({ queries: months.map(budgetsQuery) });
  const schedules = useSchedules();
  const [adding, setAdding] = useState<string | null>(null);
  const [limiting, setLimiting] = useState<string | null>(null);
  const [editing, setEditing] = useState<Schedule | null>(null);
  const [deleting, setDeleting] = useState<Schedule | null>(null);
  const [moving, setMoving] = useState<Omit<Move, "to"> | null>(null);
  const [asking, setAsking] = useState<Move | null>(null);

  // Returned, so a mutation stays pending until the numbers are fresh.
  const onSettled = () => client.invalidateQueries();
  const move = useMutation({
    mutationFn: ({ payment, to, following }: Move & { following: boolean }) =>
      api.movePayment({ id: payment.id, due: payment.due, month: to, following }),
    onSettled,
  });
  const reserve = useMutation({
    mutationFn: ({ id, due, reserved }: PlannedPayment) => api.reservePayment({ id, due, reserved: !reserved }),
    onSettled,
  });
  const pay = useMutation({ mutationFn: ({ id, due }: PlannedPayment) => api.handleSchedule(id, "pay", due), onSettled });
  const remove = useMutation({ mutationFn: api.removeSchedule, onSettled });
  const actions = [move, reserve, pay, remove];
  const busy = actions.some((action) => action.isPending);

  const drop = (payment: PlannedPayment, from: string, to: string) => {
    if (from === to) return;
    actions.forEach((action) => action.reset());
    if (canFollow({ payment, from, to })) setAsking({ payment, from, to });
    else move.mutate({ payment, from, to, following: false });
  };
  const { drag, grab } = useDrag(drop, onTurn);

  // Over a month, and until the answer comes, the numbers already show where a single payment goes.
  const ghost = drag?.over ? { payment: drag.item, from: drag.from, to: drag.over } : move.isPending ? move.variables : null;
  const fromData = ghost && client.getQueryData<MonthBudgets>(budgetsQuery(ghost.from).queryKey);
  const shown = (data: MonthBudgets | undefined) =>
    data && ghost?.payment.every === "once" ? previewMove(data, ghost, fromData?.rates ?? []) : data;

  const error = (board ? queries.find((query) => query.error)?.error : null) ?? actions.find((action) => action.error)?.error;
  const rates = queries.flatMap((query) => query.data?.rates ?? []);
  const edit = ({ id }: PlannedPayment) => setEditing(schedules.data?.items.find((item) => item.id === id) ?? null);

  return (
    <div className={drag ? "cursor-grabbing select-none" : ""}>
      {error && <p className="error my-4" role="alert">{error.message}</p>}
      <p className="my-3 text-sm text-muted empty:hidden" role="status">
        {pay.isSuccess && `Saved: ${pay.variables.name}, ${formatAmount(pay.variables.amount, pay.variables.currency)}`}
      </p>
      <div className={board ? "grid items-stretch gap-3 lg:grid-cols-3" : "mt-6"}>
        {months.map((month, index) => {
          const data = shown(queries[index]!.data);
          const total = data?.items.find((item) => item.category === TOTAL);
          return (
            <section
              key={month}
              data-month={month}
              data-testid={`plans-${month}`}
              aria-label={`Planned payments, ${monthTitle(month)}`}
              className={`card flex flex-col outline-2 ${board ? "!p-4 lg:min-h-[27rem]" : ""} ${drag?.over === month ? "outline-accent" : "outline-transparent"}`}
            >
              <h2 className={board ? "text-sm text-muted" : "font-bold"}>{board ? monthTitle(month) : "Planned payments"}</h2>
              {board && data && <Left total={total} onLimit={() => setLimiting(month)} />}
              {queries[index]!.isPending && <p className="mt-2 text-muted">Loading…</p>}
              {!board && data && !data.payments.length && <p className="mt-1 text-sm text-muted">Nothing is planned for this month.</p>}
              <ul className="mt-3 flex-1 space-y-2">
                {data?.payments.map((payment) => (
                  <li
                    key={`${payment.id} ${payment.due}`}
                    data-testid={`plan-${payment.id}-${payment.due}`}
                    onPointerDown={busy ? undefined : grab(payment, month)}
                    style={{ WebkitTouchCallout: "none" }}
                    className={`cursor-grab select-none ${drag && isSame(payment, drag.item) ? "opacity-40" : ""}`}
                  >
                    <Block payment={payment} total={total} rates={rates} onEdit={() => edit(payment)}>
                      {month === today().slice(0, 7) && payment.isNext && (
                        <button className="cursor-pointer hover:text-white" aria-label={`Paid ${payment.name}`} disabled={busy} onClick={() => pay.mutate(payment)}>Paid</button>
                      )}
                      <button className="cursor-pointer hover:text-white" aria-label={`Move ${payment.name}`} disabled={busy} onClick={() => setMoving({ payment, from: month })}>Move</button>
                      <Switch
                        on={reserve.isPending && isSame(payment, reserve.variables) ? !reserve.variables.reserved : payment.reserved}
                        name={`Reserve money for ${payment.name}, ${shortDay(payment.due)}`}
                        disabled={busy}
                        onChange={() => reserve.mutate(payment)}
                      />
                    </Block>
                  </li>
                ))}
              </ul>
              <button className="mt-3 w-full cursor-pointer rounded-md border border-dashed border-line py-2 text-sm text-muted hover:text-white" onClick={() => setAdding(month)}>+ Add plan</button>
            </section>
          );
        })}
      </div>
      {board && <RatesLine rates={rates.filter((rate, i) => rates.findIndex((r) => r.from === rate.from && r.to === rate.to) === i)} />}

      {drag && (
        <div className="pointer-events-none fixed z-50 rotate-1 rounded-lg shadow-2xl" data-testid="dragged" style={{ left: drag.left, top: drag.top, width: drag.width }}>
          <Block payment={drag.item} rates={[]} />
        </div>
      )}
      {adding && <ScheduleDialog month={adding} onClose={() => setAdding(null)} />}
      {limiting && (
        <BudgetDialog month={limiting} title={monthTitle(limiting)} scopes={[{ id: TOTAL, name: "All expenses" }]} onClose={() => setLimiting(null)} />
      )}
      {editing && (
        <ScheduleDialog
          schedule={editing}
          onClose={() => setEditing(null)}
          onDelete={() => {
            setDeleting(editing);
            setEditing(null);
          }}
        />
      )}
      {deleting && (
        <Confirm
          title="Delete payment"
          message={`${deleting.name}, ${EVERY_TEXT[deleting.every].toLowerCase()}. ${deleting.every === "once" ? "" : "All its planned payments go away. "}Expenses already saved stay.`}
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            remove.mutate(deleting.id);
            setDeleting(null);
          }}
        />
      )}
      {moving && (
        <MoveDialog
          {...moving}
          onClose={() => setMoving(null)}
          onChoose={(to) => {
            setMoving(null);
            drop(moving.payment, moving.from, to);
          }}
        />
      )}
      {asking && (
        <FollowingDialog
          {...asking}
          onClose={() => setAsking(null)}
          onChoose={(following) => {
            move.mutate({ ...asking, following });
            setAsking(null);
          }}
        />
      )}
    </div>
  );
}

// What is left of the total limit of a month.
function Left({ total, onLimit }: { total?: BudgetItem; onLimit: () => void }) {
  if (!total) {
    return (
      <div className="mt-1">
        <p className="text-xl font-bold text-muted">No limit</p>
        <button className="pill mt-2" onClick={onLimit}>Set budget</button>
      </div>
    );
  }
  const { amount, currency, spent, planned } = total;
  // Counted again: a payment being dragged changes the plan.
  const { remaining, status } = budgetState(spent, amount, planned);
  const [text, bar] = { ok: ["", "bg-accent"], warning: ["text-warning", "bg-warning"], short: ["text-warning", "bg-warning"], exceeded: ["text-danger", "bg-danger"] }[status];
  const money = (value: number) => formatAmount(value, currency);
  const width = (value: number) => `${Math.min((value * 100) / amount, 100)}%`;
  return (
    <>
      <p className={`mt-1 text-xl font-bold ${text}`} data-testid="plans-left">{remaining < 0 ? `${money(-remaining)} over` : `${money(remaining)} left`}</p>
      <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-field" aria-hidden="true">
        <div className={`h-full shrink-0 ${bar}`} style={{ width: width(spent) }} />
        <div className={`h-full opacity-45 ${bar}`} style={{ width: width(planned) }} />
      </div>
      <p className="mt-2 text-sm text-muted">{spent > 0 && `${money(spent)} spent, `}{money(planned)} planned of {money(amount)}</p>
    </>
  );
}

function Block(props: { payment: PlannedPayment; total?: BudgetItem; rates: Rate[]; onEdit?: () => void; children?: ReactNode }) {
  const { payment, total, rates } = props;
  const { colorOf } = useCategories();
  const { name, amount, currency, reserved } = payment;
  const converted = total && total.currency !== currency ? convert(amount, currency, total.currency, rates) : null;
  const own = formatAmount(amount, currency);
  return (
    <div
      className={`rounded-lg border border-line px-3 py-2.5 ${reserved ? "bg-field" : "border-dashed"}`}
      style={reserved ? { borderLeft: `3px solid ${colorOf(payment.category)}` } : undefined}
    >
      <div className="flex items-center gap-2">
        <svg className="-ml-1 size-3.5 shrink-0 text-muted" viewBox="0 0 8 12" fill="currentColor" aria-hidden="true">
          {[2, 6].flatMap((x) => [2, 6, 10].map((y) => <circle key={`${x} ${y}`} cx={x} cy={y} r="1" />))}
        </svg>
        <button data-grab className={`min-w-0 flex-1 cursor-pointer truncate text-left font-semibold ${reserved ? "" : "text-muted line-through"}`} aria-label={`Edit ${name}`} onClick={props.onEdit}>{name}</button>
        <span className={`shrink-0 text-sm ${reserved ? "font-semibold" : "text-muted"}`}>{converted === null ? own : formatAmount(converted, total!.currency)}</span>
      </div>
      <div className="mt-1.5 flex min-h-5 items-center gap-3 text-xs text-muted">
        <span className="flex-1">
          {shortDay(payment.due).replace(/, \d+$/, "")}, {EVERY_TEXT[payment.every].toLowerCase()}
          {converted !== null && <span className="block">{own}</span>}
        </span>
        {props.children}
      </div>
    </div>
  );
}

function Switch({ on, name, disabled, onChange }: { on: boolean; name: string; disabled: boolean; onChange: () => void }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={name}
      disabled={disabled}
      onClick={onChange}
      className={`relative h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors ${on ? "bg-accent" : "bg-line"}`}
    >
      <span className={`absolute top-0.5 left-0.5 size-4 rounded-full transition-transform ${on ? "translate-x-4 bg-page" : "bg-muted"}`} />
    </button>
  );
}

function MoveDialog({ payment, from, onChoose, onClose }: Omit<Move, "to"> & { onChoose: (to: string) => void; onClose: () => void }) {
  const current = today().slice(0, 7);
  const months = Array.from({ length: 13 }, (_, i) => shiftMonth(current, i)).filter((month) => isBudgetMonth(month, today()));
  return (
    <Dialog title={`Move ${payment.name}`} onClose={onClose}>
      <div className="grid grid-cols-2 gap-2">
        {months.map((month) => (
          <button key={month} className="pill disabled:opacity-40" disabled={month === from} onClick={() => onChoose(month)}>{monthTitle(month, "short")}</button>
        ))}
      </div>
      <div className="mt-4 flex justify-end"><button className="pill" onClick={onClose}>Cancel</button></div>
    </Dialog>
  );
}

function FollowingDialog({ payment, from, to, onChoose, onClose }: Move & { onChoose: (following: boolean) => void; onClose: () => void }) {
  const often = EVERY_TEXT[payment.every];
  const choices = [
    { following: true, title: "This and all following", text: to > from ? `Nothing to pay until ${monthTitle(to)}, then ${often.toLowerCase()}` : `${often} from ${monthTitle(to)}` },
    { following: false, title: "Only this payment", text: "The others stay as they are" },
  ];
  return (
    <Dialog title={`Move ${payment.name} to ${monthTitle(to)}`} onClose={onClose}>
      <p className="mb-4 text-sm text-muted">It repeats {often.toLowerCase()}. What should move?</p>
      <div className="space-y-2">
        {choices.map(({ following, title, text }) => (
          <button key={title} className="pill w-full !py-3 text-left" onClick={() => onChoose(following)}>
            <span className="block font-semibold">{title}</span>
            <span className="text-muted">{text}</span>
          </button>
        ))}
      </div>
      <div className="mt-4 flex justify-end"><button className="pill" onClick={onClose}>Cancel</button></div>
    </Dialog>
  );
}
