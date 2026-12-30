import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { NavLink } from "react-router";
import { api, type Schedule } from "./api.ts";
import { Confirm } from "./Dialog.tsx";
import { EditIcon } from "./EditIcon.tsx";
import { dueText, EVERY_TEXT, formatAmount, shortDay } from "./logic.ts";
import { ScheduleDialog } from "./ScheduleDialog.tsx";
import { today } from "./today.ts";
import { useCategories } from "./useCategories.ts";

const COLOR = { overdue: "text-danger", today: "text-warning", soon: "text-warning", later: "text-muted" };

// The day is in the key: the statuses change at midnight.
export const useSchedules = () => useQuery({ queryKey: ["schedules", today()], queryFn: api.schedules });

const amountOf = (item: Schedule) => formatAmount(item.amount, item.currency);

export function Schedules() {
  const client = useQueryClient();
  const schedules = useSchedules();
  const [editing, setEditing] = useState<Schedule | "new" | null>(null);
  const [deleting, setDeleting] = useState<Schedule | null>(null);
  // Returned, so a mutation stays pending until the list is fresh.
  const onSettled = () => client.invalidateQueries();
  const handle = useMutation({
    mutationFn: ({ item, action }: { item: Schedule; action: "pay" | "skip" }): Promise<unknown> =>
      api.handleSchedule(item.id, action, item.next),
    onSettled,
  });
  const remove = useMutation({ mutationFn: api.removeSchedule, onSettled });

  const items = schedules.data?.items ?? [];
  const error = schedules.error ?? handle.error ?? remove.error;
  const done = handle.isSuccess ? handle.variables : null;

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="min-w-0 text-sm text-muted" role="status">
          {done && (done.action === "pay" ? `Saved: ${done.item.name}, ${amountOf(done.item)}` : `Skipped: ${done.item.name}`)}
        </p>
        <button className="button" onClick={() => setEditing("new")}>Add payment</button>
      </div>
      {error && <p className="error mb-4" role="alert">{error.message}</p>}
      {schedules.isPending && <p className="text-muted">Loading…</p>}
      {schedules.data && !items.length && (
        <div className="card py-10 text-center">
          <p className="font-bold">No scheduled payments</p>
          <p className="mt-1 text-sm text-muted">Add rent, a subscription or a single payment to be reminded about it.</p>
        </div>
      )}

      <ul className="space-y-3">
        {items.map((item) => (
          <Card
            key={item.id}
            item={item}
            busy={handle.isPending}
            onHandle={(action) => handle.mutate({ item, action })}
            onEdit={() => setEditing(item)}
            onDelete={() => setDeleting(item)}
          />
        ))}
      </ul>

      {editing && <ScheduleDialog schedule={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <Confirm
          title="Delete payment"
          message={`${deleting.name}, ${amountOf(deleting)}. Expenses already saved stay.`}
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            remove.mutate(deleting.id);
            setDeleting(null);
          }}
        />
      )}
    </div>
  );
}

function Card(props: {
  item: Schedule;
  busy: boolean;
  onHandle: (action: "pay" | "skip") => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { item, busy, onHandle } = props;
  const { nameOf } = useCategories();
  return (
    <li className="card" data-testid={`schedule-${item.id}`}>
      <div className="flex items-center gap-2">
        <h2 className="min-w-0 flex-1 truncate font-bold">{item.name}</h2>
        <button className="pill" aria-label={`Edit ${item.name}`} onClick={props.onEdit}><EditIcon /></button>
        <button className="pill" aria-label={`Delete ${item.name}`} onClick={props.onDelete}>✕</button>
      </div>
      <p className="mt-2 text-xl font-bold" data-testid="schedule-amount">{amountOf(item)}</p>
      <p className="text-sm text-muted">{nameOf(item.category)}, {EVERY_TEXT[item.every].toLowerCase()}</p>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm">
          <span className={`font-semibold ${COLOR[item.status]}`} data-testid="schedule-status">{dueText(item.next, today())}</span>
          <span className="text-muted" data-testid="schedule-next">, {shortDay(item.next)}</span>
        </p>
        <div className="ml-auto flex gap-2">
          <button className="pill" aria-label={`Skip ${item.name}`} disabled={busy} onClick={() => onHandle("skip")}>Skip</button>
          <button className="button !py-2 text-sm" aria-label={`Paid ${item.name}`} disabled={busy} onClick={() => onHandle("pay")}>Paid</button>
        </div>
      </div>
    </li>
  );
}

// For Home. Silent when nothing is close or the list cannot be loaded: Scheduled shows the error.
export function ScheduleNotice() {
  const close = (useSchedules().data?.items ?? []).filter((item) => item.status !== "later");
  if (!close.length) return null;
  return (
    <NavLink to="/scheduled" className="card mb-4 block !py-3" data-testid="schedule-notice">
      {close.map((item) => (
        <span key={item.id} className="flex justify-between gap-3 py-1 text-sm">
          <span className="min-w-0 truncate">{item.name}, {amountOf(item)}</span>
          <span className={`shrink-0 ${COLOR[item.status]}`}>{dueText(item.next, today())}</span>
        </span>
      ))}
    </NavLink>
  );
}
