import "server-only";
import { env } from "./env";
import { cacheGet, cacheSet } from "./redis";

/**
 * Market data from CoinGecko. Works keyless on the public API (low rate limits);
 * set COINGECKO_API_KEY (demo or pro, see COINGECKO_PLAN) for reliable use.
 */
export interface PriceQuote {
  usd: number;
  eur: number;
  usd_24h_change: number | null;
  eur_24h_change: number | null;
}

export class PriceUnavailableError extends Error {}

function base() {
  const e = env();
  if (e.COINGECKO_API_KEY && e.COINGECKO_PLAN === "pro") return { url: "https://pro-api.coingecko.com/api/v3", headers: { "x-cg-pro-api-key": e.COINGECKO_API_KEY } };
  return { url: "https://api.coingecko.com/api/v3", headers: e.COINGECKO_API_KEY ? { "x-cg-demo-api-key": e.COINGECKO_API_KEY } : ({} as Record<string, string>) };
}

const ID_RE = /^[a-z0-9-]{1,64}$/;

export async function getPrices(ids: string[], fetcher: typeof fetch = fetch): Promise<Record<string, PriceQuote>> {
  const clean = [...new Set(ids.filter((i) => ID_RE.test(i)))].sort().slice(0, 50);
  if (!clean.length) return {};
  const key = `px:${clean.join(",")}`;
  const cached = await cacheGet<Record<string, PriceQuote>>(key);
  if (cached) return cached;
  const b = base();
  const r = await fetcher(`${b.url}/simple/price?ids=${clean.join(",")}&vs_currencies=usd,eur&include_24hr_change=true`, {
    headers: { accept: "application/json", ...b.headers },
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  });
  if (!r.ok) {
    const stale = await cacheGet<Record<string, PriceQuote>>(`stale:${key}`);
    if (stale) return stale;
    throw new PriceUnavailableError(r.status === 429 ? "Market data rate limit reached. Configure COINGECKO_API_KEY." : `Market data unavailable (HTTP ${r.status})`);
  }
  const data = (await r.json()) as Record<string, Partial<PriceQuote>>;
  const out: Record<string, PriceQuote> = {};
  for (const id of clean) {
    const d = data[id];
    if (d && typeof d.usd === "number" && typeof d.eur === "number") {
      out[id] = { usd: d.usd, eur: d.eur, usd_24h_change: d.usd_24h_change ?? null, eur_24h_change: d.eur_24h_change ?? null };
    }
  }
  await cacheSet(key, out, 60);
  await cacheSet(`stale:${key}`, out, 86_400);
  return out;
}

export async function getPriceHistory(id: string, currency: "usd" | "eur", days: number, fetcher: typeof fetch = fetch): Promise<[number, number][]> {
  if (!ID_RE.test(id)) throw new PriceUnavailableError("Invalid asset");
  const d = [1, 7, 30, 90, 365].includes(days) ? days : 30;
  const key = `pxh:${id}:${currency}:${d}`;
  const cached = await cacheGet<[number, number][]>(key);
  if (cached) return cached;
  const b = base();
  const r = await fetcher(`${b.url}/coins/${id}/market_chart?vs_currency=${currency}&days=${d}`, {
    headers: { accept: "application/json", ...b.headers },
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  });
  if (!r.ok) throw new PriceUnavailableError(r.status === 429 ? "Market data rate limit reached. Configure COINGECKO_API_KEY." : `Price history unavailable (HTTP ${r.status})`);
  const data = (await r.json()) as { prices: [number, number][] };
  const prices = (data.prices ?? []).filter((p) => Array.isArray(p) && p.length === 2);
  await cacheSet(key, prices, d <= 1 ? 300 : 1800);
  return prices;
}
