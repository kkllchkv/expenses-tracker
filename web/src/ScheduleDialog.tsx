import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { EVERY, monthRange, typedAmount, type Every } from "../../core/src/index.ts";
import { api, type Schedule } from "./api.ts";
import { Dialog } from "./Dialog.tsx";
import { CategoryField, CurrencyField, Field, useExpenseForm } from "./ExpenseFields.tsx";
import { EVERY_TEXT, type ExpenseForm } from "./logic.ts";
import { today } from "./today.ts";

// Amount, category, currency and day are the same fields as in an expense.
const formOf = ({ amount, category, currency, next }: Schedule): ExpenseForm => ({
  amount: typedAmount(amount, currency), category, currency, day: next, note: "",
});

// The day of a plan is often not known yet: the end of the month.
const planFor = (month: string): ExpenseForm => ({
  amount: "", category: "", currency: "VND", day: monthRange(month, today())!.to, note: "",
});

interface Props {
  // The payment to edit.
  schedule?: Schedule;
  // A new one is a single payment of this month.
  month?: string;
  onDelete?: () => void;
  onClose: () => void;
}

// Adds a scheduled payment, or edits the given one.
export function ScheduleDialog({ schedule, month, onDelete, onClose }: Props) {
  const client = useQueryClient();
  const [name, setName] = useState(schedule?.name ?? "");
  const [nameWrong, setNameWrong] = useState(false);
  const [every, setEvery] = useState<Every>(schedule?.every ?? (month ? "once" : "month"));
  const save = useMutation({
    mutationFn: (fields: object) => (schedule ? api.changeSchedule(schedule.id, fields) : api.addSchedule(fields)),
    onSuccess: async () => {
      await client.invalidateQueries();
      onClose();
    },
  });
  const state = useExpenseForm(({ amount, category, currency, day }) => {
    if (name.trim()) save.mutate({ name: name.trim(), amount, category, currency, every, next: day });
  }, schedule ? formOf(schedule) : month ? planFor(month) : undefined);

  const submit = (event: FormEvent) => {
    setNameWrong(!name.trim());
    state.submit(event);
  };

  return (
    <Dialog title={schedule ? "Edit payment" : month ? "Add plan" : "Add payment"} onClose={onClose}>
      <form className="space-y-3" onSubmit={submit} noValidate>
        <div>
          <label className="block">
            <span className="label">Name</span>
            <input
              className="input"
              autoFocus
              maxLength={100}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setNameWrong(false);
              }}
              aria-required="true"
              aria-invalid={nameWrong}
              aria-describedby={nameWrong ? "schedule-name-error" : undefined}
            />
          </label>
          {nameWrong && <span id="schedule-name-error" className="error">Enter a name, for example Rent</span>}
        </div>
        <div className="grid grid-cols-2 items-start gap-3">
          <Field state={state} prefix="schedule" name="amount" label="Amount" />
          <CurrencyField state={state} />
          {/* Not lower: the calendar of the browser opens downwards and needs room. */}
          <Field state={state} prefix="schedule" name="day" label={every === "once" ? "Day" : "Next payment"} type="date" />
          <label className="block">
            <span className="label">Repeats</span>
            <select className="input select" value={every} onChange={(e) => setEvery(e.target.value as Every)}>
              {EVERY.map((value) => <option key={value} value={value}>{EVERY_TEXT[value]}</option>)}
            </select>
          </label>
        </div>
        <CategoryField state={state} prefix="schedule" />
        {save.error && <p className="error" role="alert">{save.error.message}</p>}
        <div className="flex justify-end gap-3 pt-2">
          {onDelete && <button type="button" className="pill mr-auto" onClick={onDelete}>Delete</button>}
          <button type="button" className="pill" onClick={onClose}>Cancel</button>
          <button className="button" disabled={save.isPending}>Save</button>
        </div>
      </form>
    </Dialog>
  );
}
