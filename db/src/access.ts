// The limit of an account and the tokens that take it off (REQ-ACCOUNT-006).
import type { Database } from "./expenses.ts";
import { OWNER } from "./users.ts";

// Of records, of scheduled payments and of own categories.
export const LIMIT = 10;

type Limited = "expenses" | "schedules" | "categories";

const UNLIMITED = `(? = ${OWNER} OR EXISTS (SELECT 1 FROM access_tokens WHERE user_id = ?))`;

// A condition for adding rows. It is a part of the INSERT, so parallel requests cannot get around the limit.
export const roomIn = (table: Limited): string =>
  `(${UNLIMITED} OR (SELECT COUNT(*) FROM ${table} WHERE user_id = ?) + ? <= ${LIMIT})`;

// The values of the condition, for the given number of new rows.
export const roomValues = (user: number, count: number): number[] => [user, user, user, count];

export async function hasRoom(db: Database, user: number, table: Limited, count: number): Promise<boolean> {
  return Boolean((await db.prepare(`SELECT ${roomIn(table)} AS room`).bind(...roomValues(user, count)).first()).room);
}

export interface Usage {
  // Null for an account without the limit.
  limit: number | null;
  used: { records: number; payments: number; categories: number };
}

export async function usageOf(db: Database, user: number): Promise<Usage> {
  const count = (table: Limited) => `(SELECT COUNT(*) FROM ${table} WHERE user_id = ?)`;
  const { unlimited, ...used } = await db
    .prepare(
      `SELECT ${UNLIMITED} AS unlimited, ${count("expenses")} AS records, ${count("schedules")} AS payments, ${count("categories")} AS categories`,
    )
    .bind(user, user, user, user, user)
    .first();
  return { limit: unlimited ? null : LIMIT, used };
}

export async function addAccessToken(db: Database, tokenHash: string): Promise<void> {
  await db.prepare("INSERT INTO access_tokens (token_hash) VALUES (?)").bind(tokenHash).run();
}

export async function isFreeToken(db: Database, tokenHash: string): Promise<boolean> {
  return Boolean(await db.prepare("SELECT 1 AS free FROM access_tokens WHERE token_hash = ? AND user_id IS NULL").bind(tokenHash).first());
}

// False when the token is wrong or used.
export async function spendToken(db: Database, tokenHash: string, user: number): Promise<boolean> {
  const { meta } = await db
    .prepare("UPDATE OR IGNORE access_tokens SET user_id = ? WHERE token_hash = ? AND user_id IS NULL")
    .bind(user, tokenHash)
    .run();
  return meta.changes > 0;
}

// For the test environment only.
export async function deleteAllTokens(db: Database): Promise<void> {
  await db.prepare("DELETE FROM access_tokens").run();
}
