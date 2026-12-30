// Accounts, their sessions and the limits on signing in (REQ-ACCOUNT).
import type { Database } from "./expenses.ts";

// The account of everything saved before accounts.
export const OWNER = 1;

export interface User {
  id: number;
  email: string | null;
  password: string | null;
}

const COLUMNS = "id, email, password";

export async function findUser(db: Database, email: string): Promise<User | null> {
  return db.prepare(`SELECT ${COLUMNS} FROM users WHERE email = ?`).bind(email).first();
}

export async function emailOf(db: Database, user: number): Promise<string | null> {
  return (await db.prepare("SELECT email FROM users WHERE id = ?").bind(user).first())?.email ?? null;
}

// Accounts with the limit, of all people together (REQ-ACCOUNT-006).
const MAX_LIMITED = 5;

// "anyway" adds the account without looking for room. The check is a part of the INSERT, so parallel requests cannot get around it.
export async function addUser(db: Database, email: string, password: string, anyway: boolean): Promise<User | "taken" | "full"> {
  const added = await db
    .prepare(
      `INSERT INTO users (email, password) SELECT ?, ? WHERE ? OR (SELECT COUNT(*) FROM users WHERE id <> ${OWNER} AND id NOT IN (SELECT user_id FROM access_tokens WHERE user_id IS NOT NULL)) < ${MAX_LIMITED} ON CONFLICT(email) DO NOTHING RETURNING ${COLUMNS}`,
    )
    .bind(email, password, anyway ? 1 : 0)
    .first();
  return added ?? ((await findUser(db, email)) ? "taken" : "full");
}

// Null when the owner has an email already or this one is taken.
export async function claimOwner(db: Database, email: string, password: string): Promise<User | null> {
  return db
    .prepare(`UPDATE OR IGNORE users SET email = ?, password = ? WHERE id = ${OWNER} AND email IS NULL RETURNING ${COLUMNS}`)
    .bind(email, password)
    .first();
}

export async function addSession(db: Database, user: number, tokenHash: string, now: number, expiresAt: number) {
  await db.batch([
    db.prepare("DELETE FROM sessions WHERE user_id = ? AND expires_at <= ?").bind(user, now),
    db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").bind(tokenHash, user, expiresAt),
  ]);
}

export async function userOfSession(db: Database, tokenHash: string, now: number): Promise<number | null> {
  const row = await db
    .prepare("SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > ?")
    .bind(tokenHash, now)
    .first();
  return row?.user_id ?? null;
}

export async function removeSession(db: Database, tokenHash: string): Promise<void> {
  await db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
}

const HOUR = 3600;

// Counts an attempt before it is made, so parallel ones cannot get around the limit. False when there are too many.
export async function takeAttempt(db: Database, key: string, now: number, limit: number, seconds: number): Promise<boolean> {
  const [, added] = await db.batch([
    db.prepare("DELETE FROM attempts WHERE at <= ?").bind(now - HOUR),
    db
      .prepare(
        "INSERT INTO attempts (key, at) SELECT ?, ? WHERE (SELECT COUNT(*) FROM attempts WHERE key = ? AND at > ?) < ? RETURNING at",
      )
      .bind(key, now, key, now - seconds, limit),
  ]);
  return added!.results.length > 0;
}

export async function clearAttempts(db: Database, key: string): Promise<void> {
  await db.prepare("DELETE FROM attempts WHERE key = ?").bind(key).run();
}

// For the test environment only. The owner stays, without an email.
export async function resetUsers(db: Database): Promise<void> {
  await db.batch([
    db.prepare("DELETE FROM sessions"),
    db.prepare("DELETE FROM attempts"),
    db.prepare(`DELETE FROM users WHERE id <> ${OWNER}`),
    db.prepare(`UPDATE users SET email = NULL, password = NULL WHERE id = ${OWNER}`),
  ]);
}
