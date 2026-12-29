import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { SYMBOLS } from "../../core/src/index.ts";
import { api } from "./api.ts";
import { CommentField, CurrencyField, Field, useExpenseForm } from "./ExpenseFields.tsx";
import { formatAmount } from "./logic.ts";
import { useCategories } from "./useCategories.ts";

const VISIBLE = 10;

export function QuickAdd() {
  const client = useQueryClient();
  const { items, nameOf } = useCategories();
  const [restShown, setRestShown] = useState(false);
  const add = useMutation({
    mutationFn: api.create,
    onSuccess: async () => {
      state.reset();
      setRestShown(false);
      await client.invalidateQueries();
    },
  });
  const state = useExpenseForm(add.mutate);
  const { form, errors, set } = state;

  const rest = items.slice(VISIBLE);
  // The chosen category never disappears from the screen.
  const restOpen = restShown || rest.some(({ id }) => id === form.category);
  const chip = ({ id, name }: { id: string; name: string }) => (
    <label key={id} className="chip">
      <input type="radio" name="category" className="sr-only" checked={form.category === id} onChange={() => set("category", id)} />
      <span className="block max-w-56 truncate">{name}</span>
    </label>
  );

  return (
    <form className="card mx-auto max-w-2xl space-y-5" aria-label="Quick add" onSubmit={state.submit} noValidate>
      <div>
        <label className="amount" data-invalid={Boolean(errors.amount)}>
          <span className="text-muted" data-testid="amount-symbol" aria-hidden="true">{SYMBOLS[form.currency]}</span>
          <input
            className="min-w-0 bg-transparent outline-none placeholder:text-muted"
            // As wide as its text, so the symbol stays next to the number.
            style={{ width: `${Math.max(form.amount.length, 1) + 0.5}ch` }}
            aria-label="Amount"
            placeholder="0"
            inputMode="decimal"
            value={form.amount}
            onChange={(e) => set("amount", e.target.value)}
            aria-required="true"
            aria-invalid={Boolean(errors.amount)}
            aria-describedby={errors.amount ? "quick-amount-error" : undefined}
          />
        </label>
        {errors.amount && <span id="quick-amount-error" className="error mt-1 text-center">{errors.amount}</span>}
      </div>

      <fieldset aria-describedby={errors.category ? "quick-category-error" : undefined}>
        <legend className="label">Category</legend>
        <div className="flex flex-wrap gap-2">
          {items.slice(0, VISIBLE).map(chip)}
          {rest.length > 0 && (
            <button type="button" className="chip text-muted" aria-expanded={restOpen} onClick={() => setRestShown(!restOpen)}>
              {restOpen ? "Less" : `More (${rest.length})`}
            </button>
          )}
        </div>
        {restOpen && rest.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2 rounded-2xl border border-line p-3" data-testid="more-categories">
            {rest.map(chip)}
          </div>
        )}
        {errors.category && <span id="quick-category-error" className="error mt-1">{errors.category}</span>}
      </fieldset>

      <CommentField state={state} />
      <div className="grid grid-cols-2 items-start gap-3">
        <Field state={state} prefix="quick" name="day" label="Date" type="date" />
        <CurrencyField state={state} />
      </div>

      <button className="button w-full" disabled={add.isPending}>Add</button>
      {add.error && <p className="error text-center" role="alert">{add.error.message}</p>}
      <p className="text-center text-sm text-muted empty:hidden" role="status">
        {add.data && `Added: ${nameOf(add.data.category)}, ${formatAmount(add.data.amount, add.data.currency)}`}
      </p>
    </form>
  );
}
