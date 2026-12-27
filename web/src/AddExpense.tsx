import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "./api.ts";
import { Dialog } from "./Dialog.tsx";
import { CurrencyField, Field, useExpenseForm } from "./ExpenseFields.tsx";

export function AddExpense({ onClose }: { onClose: () => void }) {
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: api.create,
    onSuccess: async () => {
      await client.invalidateQueries();
      onClose();
    },
  });
  const state = useExpenseForm(save.mutate);

  return (
    <Dialog title="Add expense" onClose={onClose}>
      <form className="space-y-3" onSubmit={state.submit} noValidate>
        <Field state={state} prefix="dialog" name="amount" label="Amount" inputMode="decimal" autoFocus />
        <Field state={state} prefix="dialog" name="category" label="Category" maxLength={100} />
        <CurrencyField state={state} />
        <Field state={state} prefix="dialog" name="day" label="Date" type="date" />
        <label className="block">
          <span className="label">Note</span>
          <input className="input" value={state.form.note} onChange={(e) => state.set("note", e.target.value)} maxLength={500} />
        </label>
        {save.error && <p className="error" role="alert">{save.error.message}</p>}
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" className="pill" onClick={onClose}>Cancel</button>
          <button className="button" disabled={save.isPending}>Save</button>
        </div>
      </form>
    </Dialog>
  );
}
