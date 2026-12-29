import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { api } from "./api.ts";
import { useCategories } from "./useCategories.ts";

export function Categories() {
  const client = useQueryClient();
  const { items, error, colorOf } = useCategories();
  const [name, setName] = useState("");
  const [missing, setMissing] = useState(false);
  const refresh = () => client.invalidateQueries({ queryKey: ["categories"] });
  const add = useMutation({
    mutationFn: api.addCategory,
    onSuccess: async () => {
      setName("");
      await refresh();
    },
  });
  const remove = useMutation({ mutationFn: api.removeCategory, onSettled: refresh });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    remove.reset();
    setMissing(!name.trim());
    if (name.trim()) add.mutate(name.trim());
  };
  const nameError = missing ? "Enter a name" : add.error?.message;
  const own = items.filter((category) => category.custom);
  const dot = (id: string) => <span className="size-2.5 shrink-0 rounded-full" style={{ background: colorOf(id) }} />;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <form className="card" aria-label="New category" onSubmit={submit} noValidate>
        <label className="label" htmlFor="category-name">New category</label>
        <div className="flex gap-3">
          <input
            id="category-name"
            className="input"
            maxLength={40}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setMissing(false);
              add.reset();
            }}
            aria-required="true"
            aria-invalid={Boolean(nameError)}
            aria-describedby={nameError ? "category-name-error" : undefined}
          />
          <button className="button" disabled={add.isPending}>Add</button>
        </div>
        {nameError && <span id="category-name-error" className="error mt-1" role="alert">{nameError}</span>}
      </form>
      {error && <p className="error" role="alert">{error.message}</p>}

      <section className="card" aria-labelledby="own-title">
        <h2 id="own-title" className="font-bold">Yours</h2>
        {!own.length && <p className="mt-2 text-sm text-muted">Nothing here yet. New categories come first in the expense form.</p>}
        <ul className="divide-y divide-line">
          {own.map(({ id, name }) => (
            <li key={id} className="flex items-center gap-3 py-2.5" data-testid={`category-${id}`}>
              {dot(id)}
              <span className="min-w-0 flex-1 truncate">{name}</span>
              <button className="pill" aria-label={`Delete ${name}`} disabled={remove.isPending} onClick={() => remove.mutate(id)}>✕</button>
            </li>
          ))}
        </ul>
        {remove.error && <p className="error mt-2" role="alert">{remove.error.message}</p>}
      </section>

      <section className="card" aria-labelledby="built-in-title">
        <h2 id="built-in-title" className="mb-3 font-bold">Built in</h2>
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {items.filter((category) => !category.custom).map(({ id, name }) => (
            <li key={id} className="flex items-center gap-3">{dot(id)}{name}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
