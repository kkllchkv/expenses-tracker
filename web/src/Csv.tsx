import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { api, type Imported } from "./api.ts";
import { Dialog } from "./Dialog.tsx";
import { today } from "./today.ts";

const MAX_ERRORS = 10;

const records = (count: number) => `${count} ${count === 1 ? "record" : "records"}`;

// Excel in Russian saves CSV in its old encoding, which is not valid UTF-8.
async function textOf(file: File): Promise<string> {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1251").decode(bytes);
  }
}

function download(blob: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  // Later: Safari starts the download after this function ends.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

export function CsvSection() {
  const client = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const exported = useMutation({
    mutationFn: api.exportCsv,
    onSuccess: (blob) => download(blob, `expenses-${today()}.csv`),
  });
  const check = useMutation({
    mutationFn: async (file: File) => {
      const text = await textOf(file);
      return { name: file.name, text, result: await api.importCsv(text, true) };
    },
  });
  const add = useMutation({
    mutationFn: (text: string) => api.importCsv(text, false),
    onSuccess: async () => {
      await client.invalidateQueries();
      check.reset();
    },
  });
  const error = exported.error ?? check.error;

  return (
    <section className="card space-y-4" aria-labelledby="csv-title">
      <div>
        <h2 id="csv-title" className="font-bold">Your data</h2>
        <p className="mt-1 text-sm text-muted">
          A CSV file opens in Excel and Google Sheets. A file to import needs the columns date and amount; currency,
          category and comment are optional.
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <button className="pill" disabled={exported.isPending} onClick={() => exported.mutate()}>Export CSV</button>
        <button className="pill" disabled={check.isPending} onClick={() => input.current?.click()}>Import CSV</button>
        <input
          ref={input}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          aria-label="CSV file"
          onChange={(e) => {
            const file = e.target.files?.[0];
            // Without this the same file could not be chosen again.
            e.target.value = "";
            add.reset();
            if (file) check.mutate(file);
          }}
        />
      </div>
      {error && <p className="error" role="alert">{error.message}</p>}
      {add.data && <p className="text-sm" role="status">Added {records(add.data.added)}</p>}

      {check.data && (
        <Dialog title="Import CSV" onClose={check.reset}>
          <Preview name={check.data.name} result={check.data.result} />
          {add.error && <p className="error mt-3" role="alert">{add.error.message}</p>}
          <div className="mt-6 flex justify-end gap-3">
            <button className="pill" onClick={check.reset}>{check.data.result.added ? "Cancel" : "Close"}</button>
            {check.data.result.added > 0 && (
              <button className="button" disabled={add.isPending} onClick={() => add.mutate(check.data.text)}>
                Add {records(check.data.result.added)}
              </button>
            )}
          </div>
        </Dialog>
      )}
    </section>
  );
}

function Preview({ name, result }: { name: string; result: Imported }) {
  const { added, duplicates, unknownCategories, errors } = result;
  return (
    <div className="space-y-3 text-sm" data-testid="import-preview">
      <p className="truncate text-muted">{name}</p>
      <ul className="space-y-1">
        <li>New: {added}</li>
        <li>Already saved: {duplicates}</li>
        <li>With errors: {errors.length}</li>
      </ul>
      {unknownCategories.length > 0 && (
        <p className="text-warning">
          Unknown categories become Uncategorized: {unknownCategories.join(", ")}. To keep them, cancel and add them on
          the Categories page first.
        </p>
      )}
      {errors.length > 0 && (
        <ul className="text-danger">
          {errors.slice(0, MAX_ERRORS).map(({ line, message }) => <li key={line}>Line {line}: {message}</li>)}
          {errors.length > MAX_ERRORS && <li>and {errors.length - MAX_ERRORS} more</li>}
        </ul>
      )}
    </div>
  );
}
