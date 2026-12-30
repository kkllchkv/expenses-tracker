import { useEffect, useState } from "react";
import { CURRENCY_CODES, type Currency } from "../../core/src/index.ts";
import { AmountInput } from "./AmountInput.tsx";
import type { Sort } from "./api.ts";
import { checkAmountRange, periodRange, type Period } from "./logic.ts";
import { today } from "./today.ts";
import { useCategories } from "./useCategories.ts";

const PERIODS: [Period, string][] = [
  ["week", "This week"],
  ["month", "This month"],
  ["previous", "Previous month"],
  ["all", "All time"],
];
const SORTS: [Sort, string][] = [
  ["newest", "Newest first"],
  ["oldest", "Oldest first"],
  ["largest", "Largest first"],
  ["smallest", "Smallest first"],
];

const NO_FILTERS = { category: "", q: "", byAmount: false, from: "", to: "", currency: "VND" as Currency };

// Typing asks the server once, after a short pause.
function useSettled(value: string): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), 300);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}

// State of the filters and the request they make. "onChange" runs when the user changes any of them.
export function useHistoryFilters(onChange: () => void) {
  const [form, setForm] = useState({ period: "month" as Period, sort: "newest" as Sort, ...NO_FILTERS });
  const q = useSettled(form.q).trim();
  const amount = checkAmountRange(useSettled(form.from), useSettled(form.to), form.currency);
  const set = (changes: Partial<typeof form>) => {
    setForm((current) => ({ ...current, ...changes }));
    onChange();
  };
  return {
    form,
    set,
    clear: () => set(NO_FILTERS),
    errors: amount.errors,
    request: { ...periodRange(form.period, today()), sort: form.sort, category: form.category, q, ...amount.range },
    filtered: Boolean(form.category || q || amount.range.currency),
  };
}

type State = ReturnType<typeof useHistoryFilters>;

export function HistoryFilters({ state }: { state: State }) {
  const { form, set, filtered } = state;
  const { items, nameOf } = useCategories();
  return (
    <div className="mb-3 space-y-3">
      <input
        type="search"
        className="input"
        placeholder="Search"
        aria-label="Search"
        maxLength={100}
        value={form.q}
        onChange={(e) => set({ q: e.target.value })}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Select label="Period" value={form.period} options={PERIODS} onChange={(period) => set({ period })} />
        <Select
          label="Category"
          value={form.category}
          options={[["", "All categories"], ...items.map(({ id, name }): [string, string] => [id, name]), ["other", nameOf("other")]]}
          onChange={(category) => set({ category })}
        />
        <Select label="Sort" value={form.sort} options={SORTS} onChange={(sort) => set({ sort })} />
        <button
          className="pill"
          aria-expanded={form.byAmount}
          onClick={() => set({ byAmount: !form.byAmount, from: "", to: "" })}
        >
          Amount {form.byAmount ? "▴" : "▾"}
        </button>
        {filtered && <button className="px-2 text-sm text-muted underline" onClick={state.clear}>Clear filters</button>}
      </div>
      {form.byAmount && (
        <fieldset className="grid grid-cols-[1fr_1fr_auto] items-start gap-2">
          <legend className="sr-only">Amount</legend>
          <Border label="From" value={form.from} error={state.errors.from} onChange={(from) => set({ from })} />
          <Border label="To" value={form.to} error={state.errors.to} onChange={(to) => set({ to })} />
          <label>
            <span className="label">Currency</span>
            <select className="input select" value={form.currency} onChange={(e) => set({ currency: e.target.value as Currency })}>
              {CURRENCY_CODES.map((code) => <option key={code}>{code}</option>)}
            </select>
          </label>
        </fieldset>
      )}
    </div>
  );
}

function Select<T extends string>(props: { label: string; value: T; options: [T, string][]; onChange: (value: T) => void }) {
  return (
    <label className="max-w-full">
      <span className="sr-only">{props.label}</span>
      <select className="pill select max-w-52" value={props.value} onChange={(e) => props.onChange(e.target.value as T)}>
        {props.options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select>
    </label>
  );
}

function Border(props: { label: "From" | "To"; value: string; error?: string; onChange: (value: string) => void }) {
  const errorId = `amount-${props.label}-error`;
  return (
    <div className="min-w-0">
      <label>
        <span className="label">{props.label}</span>
        <AmountInput
          className="input"
          value={props.value}
          onChange={props.onChange}
          aria-invalid={Boolean(props.error)}
          aria-describedby={props.error ? errorId : undefined}
        />
      </label>
      {props.error && <span id={errorId} className="error">{props.error}</span>}
    </div>
  );
}
