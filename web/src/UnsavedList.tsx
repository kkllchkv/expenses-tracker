import { MAX_BATCH } from "../../core/src/index.ts";
import { EditIcon } from "./EditIcon.tsx";
import { formatAmount, shortDayNear, sumText, type CheckedExpense } from "./logic.ts";
import { today } from "./today.ts";
import { useCategories } from "./useCategories.ts";

interface Props {
  list: CheckedExpense[];
  saving: boolean;
  error: Error | null;
  onEdit: (index: number) => void;
  onRemove: (index: number) => void;
  onSave: () => void;
}

export function UnsavedList({ list, saving, error, onEdit, onRemove, onSave }: Props) {
  const { nameOf } = useCategories();
  const icon = "cursor-pointer rounded-md p-2.5 text-muted disabled:cursor-default disabled:opacity-50";

  return (
    <section className="card space-y-3" aria-labelledby="unsaved-title">
      <div className="flex flex-wrap justify-between gap-x-3 font-bold">
        <h2 id="unsaved-title">Not saved yet: {list.length}</h2>
        <span data-testid="unsaved-total">{sumText(list)}</span>
      </div>
      <ul>
        {list.map((item, index) => {
          const name = nameOf(item.category);
          const label = `${name}, ${formatAmount(item.amount, item.currency)}`;
          return (
            <li key={index} className="flex items-center gap-1 border-t border-line py-2" data-testid="unsaved-row">
              <span className="min-w-0 flex-1">
                <span className="block truncate">{name}</span>
                <span className="flex gap-1 text-sm text-muted">
                  {item.note && <><span className="truncate">{item.note}</span><span aria-hidden="true">·</span></>}
                  <span className="whitespace-nowrap">{shortDayNear(item.day, today())}</span>
                </span>
              </span>
              <span className="font-semibold whitespace-nowrap">{formatAmount(item.amount, item.currency)}</span>
              <button type="button" className={icon} disabled={saving} aria-label={`Edit ${label}`} onClick={() => onEdit(index)}>
                <EditIcon />
              </button>
              <button type="button" className={icon} disabled={saving} aria-label={`Remove ${label}`} onClick={() => onRemove(index)}>
                <span aria-hidden="true">✕</span>
              </button>
            </li>
          );
        })}
      </ul>
      {list.length >= MAX_BATCH && <p className="text-sm text-muted">{MAX_BATCH} expenses at most. Save them to add more.</p>}
      {error && <p className="error" role="alert">{error.message}</p>}
      <button type="button" className="button w-full" disabled={saving} onClick={onSave}>
        {list.length > 1 ? `Save all ${list.length}` : "Save 1 expense"}
      </button>
    </section>
  );
}
