import { useState, type FormEvent } from "react";
import { CURRENCY_CODES, type Currency } from "../../core/src/index.ts";
import { AmountInput } from "./AmountInput.tsx";
import { checkExpense, type CheckedExpense, type ExpenseForm, type FormErrors } from "./logic.ts";
import { today } from "./today.ts";
import { useCategories } from "./useCategories.ts";

const empty = (): ExpenseForm => ({ amount: "", category: "", currency: "VND", day: today(), note: "" });

// State and validation of an expense form.
export function useExpenseForm(onValid: (expense: CheckedExpense) => void, initial?: ExpenseForm) {
  const [form, setForm] = useState(initial ?? empty);
  const [errors, setErrors] = useState<FormErrors>({});

  // Null when something is wrong, the errors are shown.
  const check = (): CheckedExpense | null => {
    const checked = checkExpense(form);
    setErrors(checked.errors ?? {});
    return checked.expense ?? null;
  };

  return {
    form,
    errors,
    check,
    // A changed field loses its error, the next check happens on submit.
    set: (name: keyof ExpenseForm, value: string) => {
      setForm((current) => ({ ...current, [name]: value }));
      setErrors((current) => ({ ...current, [name]: undefined }));
    },
    reset: () => setForm(empty()),
    // The next expense is often of the same day and currency.
    next: () => setForm(({ day, currency }) => ({ ...empty(), day, currency })),
    load: (values: ExpenseForm) => {
      setForm(values);
      setErrors({});
    },
    submit(event: FormEvent) {
      event.preventDefault();
      const expense = check();
      if (expense) onValid(expense);
    },
  };
}

type State = ReturnType<typeof useExpenseForm>;

interface FieldProps {
  state: State;
  name: "amount" | "day";
  label: string;
  // Makes error ids unique: the row and the window can be on screen together.
  prefix: string;
  type?: string;
  autoFocus?: boolean;
  maxLength?: number;
}

export function Field({ state, name, label, prefix, ...input }: FieldProps) {
  const error = state.errors[name];
  const errorId = `${prefix}-${name}-error`;
  const shared = {
    className: "input",
    value: state.form[name],
    "aria-required": true,
    "aria-invalid": Boolean(error),
    "aria-describedby": error ? errorId : undefined,
    ...input,
  };
  return (
    <div>
      <label className="block">
        <span className="label">{label}</span>
        {name === "amount" ? (
          <AmountInput {...shared} onChange={(value) => state.set(name, value)} />
        ) : (
          <input
            {...shared}
            onChange={(event) => state.set(name, event.target.value)}
            // The whole date field opens the calendar, not only its icon.
            onClick={input.type === "date" ? (event) => openPicker(event.currentTarget) : undefined}
          />
        )}
      </label>
      {error && <span id={errorId} className="error">{error}</span>}
    </div>
  );
}

function openPicker(input: HTMLInputElement) {
  try {
    input.showPicker();
  } catch {
    // Not supported: the browser's own behaviour stays.
  }
}

export function CategoryField({ state, prefix }: { state: State; prefix: string }) {
  const { items } = useCategories();
  const error = state.errors.category;
  const errorId = `${prefix}-category-error`;
  return (
    <div>
      <label className="block">
        <span className="label">Category</span>
        <select
          className="input select"
          value={state.form.category}
          onChange={(event) => state.set("category", event.target.value)}
          aria-required="true"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
        >
          <option value="" disabled>Choose…</option>
          {items.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      {error && <span id={errorId} className="error">{error}</span>}
    </div>
  );
}

export function CommentField({ state }: { state: State }) {
  return (
    <label className="block">
      <span className="label">Comment (optional)</span>
      <input
        className="input"
        value={state.form.note}
        onChange={(event) => state.set("note", event.target.value)}
        maxLength={500}
      />
    </label>
  );
}

export function CurrencyField({ state }: { state: State }) {
  return (
    <label className="block">
      <span className="label">Currency</span>
      <select
        className="input select"
        value={state.form.currency}
        onChange={(event) => state.set("currency", event.target.value as Currency)}
      >
        {CURRENCY_CODES.map((code) => <option key={code}>{code}</option>)}
      </select>
    </label>
  );
}
