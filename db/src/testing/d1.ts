// In-memory stand-in for D1 on top of node:sqlite, built from the real migrations.
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const MIGRATIONS = new URL("../../../migrations/", import.meta.url);

export function createDatabase(migrations = Infinity) {
  const sqlite = new DatabaseSync(":memory:");
  const files = readdirSync(MIGRATIONS).sort();
  const apply = (list: string[]) => {
    for (const file of list) sqlite.exec(readFileSync(new URL(file, MIGRATIONS), "utf8"));
  };
  apply(files.slice(0, migrations));
  return {
    // Applies the migrations left out above.
    migrate: () => apply(files.slice(migrations)),
    // D1 runs a batch as one transaction. Here nothing can get in between: it has no awaits.
    batch: async (statements: any[]) => {
      sqlite.exec("BEGIN");
      try {
        const answers = statements.map((statement) => ({ results: statement.rows() }));
        sqlite.exec("COMMIT");
        return answers;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
    prepare(sql: string) {
      const statement = sqlite.prepare(sql);
      let values: any[] = [];
      const prepared = {
        bind(...args: any[]) {
          values = args;
          return prepared;
        },
        rows: () => statement.all(...values).map((row) => ({ ...row })),
        all: async () => ({ results: prepared.rows() }),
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
