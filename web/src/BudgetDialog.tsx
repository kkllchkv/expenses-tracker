import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { CURRENCY_CODES, readAmount, typedAmount, type Budget, type Currency } from "../../core/src/index.ts";
import { AmountInput } from "./AmountInput.tsx";
import { api } from "./api.ts";
import { Dialog } from "./Dialog.tsx";

interface Props {
  // The first month of the limit, and its name.
  month: string;
  title: string;
  // The budget to edit. Without it a new one is made for one of the scopes.
  budget?: Budget;
  scopes: { id: string; name: string }[];
  onClose: () => void;
}

export function BudgetDialog({ month, title, budget, scopes, onClose }: Props) {
  const client = useQueryClient();
  const [category, setCategory] = useState(budget?.category ?? scopes[0]?.id ?? "");
  const [currency, setCurrency] = useState<Currency>(budget?.currency ?? "VND");
  const [limit, setLimit] = useState(budget ? typedAmount(budget.amount, budget.currency) : "");
  const [wrong, setWrong] = useState(false);
  const save = useMutation({
    mutationFn: api.saveBudget,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["budgets"] });
      onClose();
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const amount = readAmount(limit, currency);
    setWrong(amount === null);
    if (amount !== null) save.mutate({ month, category, amount, currency });
  };

  return (
    <Dialog title={budget ? "Edit budget" : "Set budget"} onClose={onClose}>
      <form className="space-y-3" onSubmit={submit} noValidate>
        <label className="block">
          <span className="label">For</span>
          <select className="input select" value={category} disabled={Boolean(budget)} onChange={(e) => setCategory(e.target.value)}>
            {scopes.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <div>
          <label className="block">
            <span className="label">Monthly limit</span>
            <AmountInput
              className="input"
              autoFocus
              value={limit}
              onChange={(value) => {
                setLimit(value);
                setWrong(false);
              }}
              aria-required="true"
              aria-invalid={wrong}
              aria-describedby={wrong ? "budget-limit-error" : undefined}
            />
          </label>
          {wrong && <span id="budget-limit-error" className="error">Enter an amount, for example 5000000 or 5000k</span>}
        </div>
        <label className="block">
          <span className="label">Currency</span>
          <select className="input select" value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>
            {CURRENCY_CODES.map((code) => <option key={code}>{code}</option>)}
          </select>
        </label>
        <p className="text-sm text-muted">Works from {title} until the next change.</p>
        {save.error && <p className="error" role="alert">{save.error.message}</p>}
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" className="pill" onClick={onClose}>Cancel</button>
          <button className="button" disabled={save.isPending}>Save</button>
        </div>
      </form>
    </Dialog>
  );
}
