import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { api, token } from "./api.ts";

const MIN_PASSWORD = 8;

// Signs in, or makes an account.
export function SignIn({ onSignedIn }: { onSignedIn: () => void }) {
  const [creating, setCreating] = useState(false);
  const [asOwner, setAsOwner] = useState(false);
  const [problem, setProblem] = useState("");
  const [form, setForm] = useState({ email: "", password: "", ownerToken: "" });
  const enter = useMutation({
    mutationFn: () => {
      const { email, password } = form;
      if (!creating) return api.login({ email, password });
      return api.register({ email, password, ...(asOwner && { ownerToken: form.ownerToken.trim() }) });
    },
    onSuccess: (session) => {
      token.set(session.token);
      onSignedIn();
    },
  });

  const clearErrors = () => {
    setProblem("");
    enter.reset();
  };
  const set = (name: keyof typeof form) => (value: string) => {
    setForm((current) => ({ ...current, [name]: value }));
    clearErrors();
  };
  const switchMode = () => {
    setCreating(!creating);
    setAsOwner(false);
    clearErrors();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    clearErrors();
    // The browser would say it in its own language.
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) setProblem("Enter a correct email");
    else if (creating && form.password.length < MIN_PASSWORD) setProblem(`The password is shorter than ${MIN_PASSWORD} characters`);
    else enter.mutate();
  };
  const ready = form.email.trim() && form.password && (!asOwner || form.ownerToken.trim());

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <form className="card w-full max-w-sm space-y-4" onSubmit={submit} noValidate>
        <h1 className="text-2xl font-bold">{creating ? "Create account" : "Sign in"}</h1>
        <Input label="Email" type="email" autoComplete="email" value={form.email} onChange={set("email")} />
        <Input
          label="Password"
          type="password"
          autoComplete={creating ? "new-password" : "current-password"}
          maxLength={128}
          hint={creating ? `At least ${MIN_PASSWORD} characters. It cannot be recovered yet, so keep it safe.` : undefined}
          value={form.password}
          onChange={set("password")}
        />
        {asOwner && (
          <Input label="Access token" type="password" autoComplete="off" value={form.ownerToken} onChange={set("ownerToken")} />
        )}
        {(problem || enter.error) && <p className="error" role="alert">{problem || enter.error!.message}</p>}
        <button className="button w-full" disabled={!ready || enter.isPending}>{creating ? "Create account" : "Sign in"}</button>
        <div className="flex flex-wrap justify-between gap-3 text-sm text-muted">
          <button type="button" className="cursor-pointer underline" onClick={switchMode}>
            {creating ? "I have an account" : "Create account"}
          </button>
          {creating && !asOwner && (
            <button type="button" className="cursor-pointer underline" onClick={() => setAsOwner(true)}>I have an access token</button>
          )}
        </div>
      </form>
    </main>
  );
}

function Input(props: {
  label: string;
  type: "email" | "password";
  autoComplete: string;
  maxLength?: number;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const { label, hint, onChange, ...input } = props;
  const hintId = `${label.toLowerCase().replace(" ", "-")}-hint`;
  return (
    <div>
      <label className="block">
        <span className="label">{label}</span>
        <input className="input" required aria-describedby={hint && hintId} {...input} onChange={(e) => onChange(e.target.value)} />
      </label>
      {hint && <span id={hintId} className="mt-1 block text-sm text-muted">{hint}</span>}
    </div>
  );
}
