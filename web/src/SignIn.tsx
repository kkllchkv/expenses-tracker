import { useState, type FormEvent } from "react";
import { api, ApiError, token } from "./api.ts";

export function SignIn({ onSignedIn }: { onSignedIn: () => void }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await api.check(value.trim());
      token.set(value.trim());
      onSignedIn();
    } catch (failure) {
      const wrong = failure instanceof ApiError && failure.status === 401;
      setError(wrong ? "Wrong access token" : "The server does not answer");
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <form className="card w-full max-w-sm space-y-4" onSubmit={submit}>
        <h1 className="text-2xl font-bold">Expenses</h1>
        <label className="block">
          <span className="label">Access token</span>
          <input className="input" type="password" value={value} onChange={(e) => setValue(e.target.value)} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="button w-full" disabled={!value.trim()}>Sign in</button>
      </form>
    </main>
  );
}
