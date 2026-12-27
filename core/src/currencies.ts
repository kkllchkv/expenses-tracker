export const CURRENCY_CODES = ["VND", "RUB", "USD", "EUR", "THB"] as const;
export type Currency = (typeof CURRENCY_CODES)[number];

export const SYMBOLS: Record<Currency, string> = { VND: "₫", RUB: "₽", USD: "$", EUR: "€", THB: "฿" };

// Every spelling a user may type, mapped to the stored code.
const ALIASES = new Map<string, Currency>();
const SPELLINGS: Record<Currency, string> = {
  VND: "₫ донг донгов донга vnd dong",
  RUB: "₽ руб руб. рубль рубля рублей р rub",
  USD: "$ usd юсд дол дол. долл долл. dol dollar dollars доллар доллара долларов бакс баксов баксы",
  EUR: "€ eur евро",
  THB: "฿ thb бат бата батов",
};
for (const [code, words] of Object.entries(SPELLINGS)) {
  for (const word of words.split(" ")) ALIASES.set(word, code as Currency);
}

export function findCurrency(word: string): Currency | null {
  return ALIASES.get(word.toLowerCase()) ?? null;
}
