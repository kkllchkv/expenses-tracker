// The limit of an account, and the tokens of the owner that take it off (REQ-ACCOUNT-006).
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { api, type Me } from "./api.ts";

export function LimitSection({ limit, used }: { limit: number; used: Me["used"] }) {
  const client = useQueryClient();
  const [text, setText] = useState("");
  const remove = useMutation({
    mutationFn: () => api.useAccessToken(text.trim()),
    onSuccess: () => client.invalidateQueries({ queryKey: ["me"] }),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    remove.mutate();
  };
  return (
    <section className="card space-y-4" data-testid="limit">
      <div>
        <h2 className="font-bold">Limit of the account</h2>
        <p className="mt-1 text-sm text-muted">Everything works, but only a few things can be kept at a time. Deleting makes room again.</p>
      </div>
      <dl className="space-y-1 text-sm">
        {([["Records", used.records], ["Scheduled payments", used.payments], ["Own categories", used.categories]] as const).map(([name, count]) => (
          <div key={name} className="flex justify-between gap-3">
            <dt>{name}</dt>
            <dd className={count >= limit ? "text-warning" : "text-muted"}>{count} of {limit}</dd>
          </div>
        ))}
      </dl>
      <form className="flex flex-wrap items-end gap-3" onSubmit={submit}>
        <label className="min-w-0 flex-1 basis-48">
          <span className="label">Access token</span>
          <input
            className="input"
            autoComplete="off"
            spellCheck={false}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              remove.reset();
            }}
          />
        </label>
        <button className="button" disabled={!text.trim() || remove.isPending}>Remove the limit</button>
      </form>
      {remove.error && <p className="error" role="alert">{remove.error.message}</p>}
    </section>
  );
}

// For the owner only.
export function AccessTokens() {
  const make = useMutation({ mutationFn: api.makeAccessToken });
  const copy = useMutation({ mutationFn: (text: string) => navigator.clipboard.writeText(text) });
  return (
    <section className="card space-y-4" data-testid="access-tokens">
      <div>
        <h2 className="font-bold">Access tokens</h2>
        <p className="mt-1 text-sm text-muted">
          Other accounts keep 10 records at most. A token takes the limit off one of them and works once. It does not open your data.
        </p>
      </div>
      {make.data && (
        <div className="space-y-2">
          <div className="flex gap-3">
            <input className="input min-w-0 flex-1" readOnly aria-label="New access token" value={make.data.token} onFocus={(e) => e.target.select()} />
            <button className="pill" onClick={() => copy.mutate(make.data.token)}>{copy.isSuccess ? "Copied" : "Copy"}</button>
          </div>
          <p className="text-sm text-muted">Send it to the person now: it is not shown again.</p>
          {copy.error && <p className="error" role="alert">Copying is not allowed here, select the token by hand</p>}
        </div>
      )}
      {make.error && <p className="error" role="alert">{make.error.message}</p>}
      <button
        className="pill"
        disabled={make.isPending}
        onClick={() => {
          copy.reset();
          make.mutate();
        }}
      >
        {make.data ? "Create another one" : "Create access token"}
      </button>
    </section>
  );
}
