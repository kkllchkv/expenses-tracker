import { useIsMutating, useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type FormEvent } from "react";
import { MAX_BATCH, SYMBOLS } from "../../core/src/index.ts";
import { AmountInput } from "./AmountInput.tsx";
import { api } from "./api.ts";
import { CommentField, CurrencyField, Field, useExpenseForm } from "./ExpenseFields.tsx";
import { formatAmount, moveToForm, sumText } from "./logic.ts";
import { unsaved, useUnsaved } from "./unsaved.ts";
import { UnsavedList } from "./UnsavedList.tsx";
import { useCategories } from "./useCategories.ts";

const VISIBLE = 10;
const SAVE_ALL = ["save-all"];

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

  const list = useUnsaved();
  const amount = useRef<HTMLInputElement>(null);
  const saveAll = useMutation({
    mutationKey: SAVE_ALL,
    mutationFn: api.createMany,
    // Runs even when another page is open by then.
    onSuccess: async () => {
      unsaved.write([]);
      await client.invalidateQueries();
    },
  });
  // Also true when the page was left and opened again in the meantime.
  const saving = useIsMutating({ mutationKey: SAVE_ALL }) > 0;
  const forgetResults = () => {
    add.reset();
    saveAll.reset();
  };

  const addToList = () => {
    if (saving || add.isPending || list.length >= MAX_BATCH) return;
    const expense = state.check();
    if (!expense) return;
    unsaved.write([...list, expense]);
    state.next();
    setRestShown(false);
    forgetResults();
    amount.current?.focus();
  };
  const edit = (index: number) => {
    const filled = Boolean(form.amount || form.category || form.note);
    const current = filled ? state.check() : undefined;
    if (current === null) return;
    const moved = moveToForm(list, index, current);
    unsaved.write(moved.list);
    state.load(moved.form);
    forgetResults();
    amount.current?.focus();
  };
  const submit = (event: FormEvent) => {
    if (!list.length) {
      saveAll.reset();
      return state.submit(event);
    }
    event.preventDefault();
    addToList();
  };
  const listButton = {
    className: "pill py-2.5 text-base font-semibold disabled:cursor-default disabled:opacity-50",
    disabled: saving || add.isPending || list.length >= MAX_BATCH,
  };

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
    <div className="mx-auto max-w-2xl space-y-4">
      <form className="card space-y-5" aria-label="Quick add" onSubmit={submit} noValidate>
        <div>
          <label className="amount" data-invalid={Boolean(errors.amount)}>
            <span className="text-muted" data-testid="amount-symbol" aria-hidden="true">{SYMBOLS[form.currency]}</span>
            <AmountInput
              ref={amount}
              aria-label="Amount"
              placeholder="0"
              inputMode="decimal"
              value={form.amount}
              onChange={(value) => set("amount", value)}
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

        {list.length > 0 ? (
          <button {...listButton} className={`${listButton.className} w-full`}>+ Add to list</button>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <button type="button" {...listButton} onClick={addToList}>+ Add to list</button>
            <button className="button" disabled={add.isPending}>Save</button>
          </div>
        )}
        {add.error && <p className="error text-center" role="alert">{add.error.message}</p>}
        <p className="text-center text-sm text-muted empty:hidden" role="status">
          {add.data && `Saved: ${nameOf(add.data.category)}, ${formatAmount(add.data.amount, add.data.currency)}`}
          {saveAll.data && `Saved: ${saveAll.data.items.length} ${saveAll.data.items.length > 1 ? "expenses" : "expense"}, ${sumText(saveAll.data.items)}`}
        </p>
      </form>
      {list.length > 0 && (
        <UnsavedList
          list={list}
          saving={saving}
          error={saveAll.error}
          onEdit={edit}
          onRemove={(index) => unsaved.write(list.filter((_, i) => i !== index))}
          onSave={() => {
            forgetResults();
            saveAll.mutate(list);
          }}
        />
      )}
    </div>
  );
}
