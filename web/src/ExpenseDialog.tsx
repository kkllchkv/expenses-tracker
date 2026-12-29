import { useMutation, useQueryClient } from "@tanstack/react-query";
import { typedAmount } from "../../core/src/index.ts";
import { api } from "./api.ts";
import { Dialog } from "./Dialog.tsx";
import { CategoryField, CommentField, CurrencyField, Field, useExpenseForm } from "./ExpenseFields.tsx";
import { type Expense, type ExpenseForm } from "./logic.ts";

// The form of a saved record. A record without a category starts with an empty choice.
const formOf = ({ id: _, amount, category, ...rest }: Expense): ExpenseForm => ({
  ...rest,
  amount: typedAmount(amount, rest.currency),
  category: category === "other" ? "" : category,
});

// Adds an expense, or edits the given one.
export function ExpenseDialog({ expense, onClose }: { expense?: Expense; onClose: () => void }) {
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: (fields: object) => (expense ? api.change(expense.id, fields) : api.create(fields)),
    onSuccess: async () => {
      await client.invalidateQueries();
      onClose();
    },
  });
  const state = useExpenseForm(save.mutate, expense && formOf(expense));

  return (
    <Dialog title={expense ? "Edit expense" : "Add expense"} onClose={onClose}>
      <form className="space-y-3" onSubmit={state.submit} noValidate>
        <Field state={state} prefix="dialog" name="amount" label="Amount" inputMode="decimal" autoFocus />
        <CategoryField state={state} prefix="dialog" />
        <CommentField state={state} />
        <CurrencyField state={state} />
        <Field state={state} prefix="dialog" name="day" label="Date" type="date" />
        {save.error && <p className="error" role="alert">{save.error.message}</p>}
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" className="pill" onClick={onClose}>Cancel</button>
          <button className="button" disabled={save.isPending}>Save</button>
        </div>
      </form>
    </Dialog>
  );
}
