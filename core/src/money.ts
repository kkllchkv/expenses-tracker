import type { Currency } from "./currencies.ts";

// Dong is stored as is, other currencies in hundredths. Depends only on the currency of the record.
export function scale(currency: Currency): number {
  return currency === "VND" ? 1 : 100;
}
