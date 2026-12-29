import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "./api.ts";
import { CategoryField, CommentField, CurrencyField, Field, useExpenseForm } from "./ExpenseFields.tsx";

export function QuickAdd() {
  const client = useQueryClient();
  const add = useMutation({
    mutationFn: api.create,
    onSuccess: async () => {
      state.reset();
      await client.invalidateQueries();
    },
  });
  const state = useExpenseForm(add.mutate);

  return (
    <form className="card mb-4" aria-label="Quick add" onSubmit={state.submit} noValidate>
      <div className="grid grid-cols-2 items-start gap-3 lg:grid-cols-[1.4fr_1.4fr_1fr_5.5rem_10rem_auto]">
        <CategoryField state={state} prefix="quick" />
        <CommentField state={state} />
        <Field state={state} prefix="quick" name="amount" label="Amount" inputMode="decimal" />
        <CurrencyField state={state} />
        <Field state={state} prefix="quick" name="day" label="Date" type="date" />
        <button className="button col-span-2 lg:col-span-1 lg:mt-6" disabled={add.isPending}>Add</button>
      </div>
      {add.error && <p className="error mt-3" role="alert">{add.error.message}</p>}
    </form>
  );
}
