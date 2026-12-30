import { useQuery } from "@tanstack/react-query";
import { AccessTokens, LimitSection } from "./Access.tsx";
import { api } from "./api.ts";
import { CsvSection } from "./Csv.tsx";

export function Account({ onSignOut }: { onSignOut: () => void }) {
  const me = useQuery({ queryKey: ["me"], queryFn: api.me });
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <section className="card flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 truncate font-semibold" data-testid="account-email">
          {me.data && (me.data.email ?? "Owner, signed in with the access token")}
          {me.error && <span className="error" role="alert">{me.error.message}</span>}
        </p>
        <button className="pill" onClick={onSignOut}>Sign out</button>
      </section>
      {me.data && me.data.limit !== null && <LimitSection limit={me.data.limit} used={me.data.used} />}
      {me.data?.owner && <AccessTokens />}
      <CsvSection />
    </div>
  );
}
