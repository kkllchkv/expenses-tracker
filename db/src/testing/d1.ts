// In-memory stand-in for D1 on top of node:sqlite, built from the real migrations.
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const MIGRATIONS = new URL("../../../migrations/", import.meta.url);

export function createDatabase(migrations = Infinity) {
  const sqlite = new DatabaseSync(":memory:");
  for (const file of readdirSync(MIGRATIONS).sort().slice(0, migrations)) sqlite.exec(readFileSync(new URL(file, MIGRATIONS), "utf8"));
  return {
    prepare(sql: string) {
      const statement = sqlite.prepare(sql);
      let values: any[] = [];
      const prepared = {
        bind(...args: any[]) {
          values = args;
          return prepared;
        },
        all: async () => ({ results: statement.all(...values).map((row) => ({ ...row })) }),
        first: async () => {
          const row = statement.get(...values);
          return row ? { ...row } : null;
        },
        run: async () => ({ meta: { changes: Number(statement.run(...values).changes) } }),
      };
      return prepared;
    },
  };
}
