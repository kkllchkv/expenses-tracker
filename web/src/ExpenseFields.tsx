import { useState, type FormEvent } from "react";
import { CURRENCY_CODES, type Currency } from "../../core/src/index.ts";
import { checkExpense, type ExpenseForm, type FormErrors } from "./logic.ts";
import { today } from "./today.ts";

const empty = (): ExpenseForm => ({ amount: "", category: "", currency: "VND", day: today(), note: "" });

// State and validation of an expense form.
export function useExpenseForm(onValid: (expense: object) => void) {
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState<FormErrors>({});

  return {
    form,
    errors,
    set: (name: keyof ExpenseForm, value: string) => setForm((current) => ({ ...current, [name]: value })),
    reset: () => setForm(empty()),
    submit(event: FormEvent) {
      event.preventDefault();
      const checked = checkExpense(form);
      setErrors(checked.errors ?? {});
      if (checked.expense) onValid(checked.expense);
    },
  };
}

type State = ReturnType<typeof useExpenseForm>;

interface FieldProps {
  state: State;
  name: "amount" | "category" | "day";
  label: string;
  // Makes error ids unique: the row and the window can be on screen together.
  prefix: string;
  type?: string;
  inputMode?: "decimal";
  autoFocus?: boolean;
  maxLength?: number;
}

export function Field({ state, name, label, prefix, ...input }: FieldProps) {
  const error = state.errors[name];
  const errorId = `${prefix}-${name}-error`;
  return (
    <div>
      <label className="block">
        <span className="label">{label}</span>
        <input
          className="input"
          value={state.form[name]}
          onChange={(event) => state.set(name, event.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          // The whole date field opens the calendar, not only its icon.
          onClick={input.type === "date" ? (event) => openPicker(event.currentTarget) : undefined}
          {...input}
        />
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
