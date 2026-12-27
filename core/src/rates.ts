import type { Currency } from "./currencies.ts";
import type { Rates } from "./report.ts";

// Fetches a URL and returns parsed JSON. Passed in, so tests need no network.
export type LoadJson = (url: string) => Promise<any>;

export const loadJson: LoadJson = async (url) => {
  // "cf" is the Cloudflare cache option: keep the answer for an hour.
  const init = { signal: AbortSignal.timeout(5000), cf: { cacheTtl: 3600, cacheEverything: true } };
  const response = await fetch(url, init as RequestInit);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
};

// Null when the rate of any source is unavailable. Frankfurter first, ExchangeRate-API as a backup.
export async function getRates(target: Currency, sources: Currency[], load: LoadJson = loadJson): Promise<Rates | null> {
  const invert = (pairs: [Currency, number][]): Rates | null => {
    const rates: Rates = Object.fromEntries(pairs.filter(([, rate]) => rate > 0).map(([code, rate]) => [code, 1 / rate]));
    return sources.every((code) => rates[code]) ? rates : null;
  };

  try {
    const data = await load(`https://api.frankfurter.dev/v2/rates?base=${target}&quotes=${sources.join(",")}`);
    const rates = invert(data.map((item: { quote: Currency; rate: number }) => [item.quote, item.rate]));
    if (rates) return rates;
  } catch {}
  try {
    const data = await load(`https://open.er-api.com/v6/latest/${target}`);
    return invert(sources.map((code) => [code, data.rates?.[code]]));
  } catch {
    return null;
  }
}
