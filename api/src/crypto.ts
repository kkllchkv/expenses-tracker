// Passwords, session tokens and their hashes.
const bytesOf = (text: string) => new TextEncoder().encode(text);
const hex = (bytes: ArrayBuffer | Uint8Array) =>
  [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");

// A request may use about 10 ms of processor time on the free plan of Cloudflare, so there are fewer rounds
// than usually advised. The pepper makes up for it: without it a stolen database is useless for guessing.
const ROUNDS = 20_000;

async function derive(password: string, salt: string, rounds: number, pepper: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", bytesOf(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: bytesOf(salt), iterations: rounds }, key, 256,
  );
  const mac = await crypto.subtle.importKey("raw", bytesOf(pepper), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", mac, bits));
}

export const randomToken = (): string => hex(crypto.getRandomValues(new Uint8Array(32)));

export const sha256 = async (text: string): Promise<string> => hex(await crypto.subtle.digest("SHA-256", bytesOf(text)));

// Compares digests, so the time does not depend on how much of the text matches.
export async function sameText(given: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([sha256(given), sha256(expected)]);
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

// "rounds$salt$hash": the number of rounds can be raised later without breaking saved passwords.
export async function hashPassword(password: string, pepper: string): Promise<string> {
  const salt = randomToken();
  return `${ROUNDS}$${salt}$${await derive(password, salt, ROUNDS, pepper)}`;
}

// Without a saved password it still does the work, so the time does not tell which emails exist.
export async function checkPassword(password: string, saved: string | null, pepper: string): Promise<boolean> {
  const [rounds, salt, hash] = (saved ?? `${ROUNDS}$none$none`).split("$");
  return sameText(await derive(password, salt!, Number(rounds), pepper), hash!);
}
