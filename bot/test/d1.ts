// In-memory stand-in for D1 on top of node:sqlite.
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

export function createDatabase() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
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
