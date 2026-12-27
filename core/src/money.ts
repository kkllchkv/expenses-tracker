import { SYMBOLS, type Currency } from "./currencies.ts";

// Dong is stored as is, other currencies in hundredths. Depends only on the currency of the record.
export function scale(currency: Currency): number {
  return currency === "VND" ? 1 : 100;
}

export function formatMoney(amount: number, currency: Currency): string {
  const value = amount / scale(currency);
  const [int, fraction] = (Number.isInteger(value) ? String(value) : value.toFixed(2)).split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${grouped}${fraction ? `,${fraction}` : ""} ${SYMBOLS[currency] ?? currency}`;
}
