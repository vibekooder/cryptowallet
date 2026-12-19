import "server-only";
import { env } from "./env";
import { cacheGet, cacheSet } from "./redis";
import { PriceUnavailableError } from "./prices";

/**
 * Token discovery data from CoinGecko. Everything here is market data for
 * information only; listing a token here says nothing about its safety.
 */
export interface MarketCoin {
  id: string;
  symbol: string;
  name: string;
  image: string | null;
  price: number | null;
  marketCap: number | null;
  marketCapRank: number | null;
  volume24h: number | null;
  change24h: number | null;
  change7d: number | null;
  change30d: number | null;
  sparkline7d: number[] | null;
}

export interface CoinDetail extends MarketCoin {
  description: string;
  homepage: string | null;
  categories: string[];
  /** CoinGecko platform key → contract address. */
  platforms: Record<string, string>;
  circulatingSupply: number | null;
  totalSupply: number | null;
  ath: number | null;
  athDate: string | null;
  genesisDate: string | null;
}

function base() {
  const e = env();
  if (e.COINGECKO_API_KEY && e.COINGECKO_PLAN === "pro") return { url: "https://pro-api.coingecko.com/api/v3", headers: { "x-cg-pro-api-key": e.COINGECKO_API_KEY }, pro: true };
  return { url: "https://api.coingecko.com/api/v3", headers: e.COINGECKO_API_KEY ? { "x-cg-demo-api-key": e.COINGECKO_API_KEY } : ({} as Record<string, string>), pro: false };
}

export const COIN_ID_RE = /^[a-z0-9-]{1,80}$/;

async function cg<T>(path: string, ttl: number, fetcher: typeof fetch): Promise<T> {
  const key = `cg:${path}`;
  const cached = await cacheGet<T>(key);
  if (cached) return cached;
  const b = base();
  const r = await fetcher(`${b.url}${path}`, { headers: { accept: "application/json", ...b.headers }, signal: AbortSignal.timeout(12_000), cache: "no-store" });
  if (!r.ok) {
    const stale = await cacheGet<T>(`stale:${key}`);
    if (stale) return stale;
    if (r.status === 404) throw new PriceUnavailableError("Token not found");
    throw new PriceUnavailableError(r.status === 429 ? "Market data rate limit reached. Try again in a minute or configure COINGECKO_API_KEY." : `Market data unavailable (HTTP ${r.status})`);
  }
  const data = (await r.json()) as T;
  await cacheSet(key, data, ttl);
  await cacheSet(`stale:${key}`, data, 86_400);
  return data;
}

interface CgMarket {
  id: string;
  symbol: string;
  name: string;
  image?: string;
  current_price?: number | null;
  market_cap?: number | null;
  market_cap_rank?: number | null;
  total_volume?: number | null;
  price_change_percentage_24h_in_currency?: number | null;
  price_change_percentage_24h?: number | null;
  price_change_percentage_7d_in_currency?: number | null;
  price_change_percentage_30d_in_currency?: number | null;
  sparkline_in_7d?: { price: number[] } | null;
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function mapMarket(m: CgMarket): MarketCoin {
  return {
    id: m.id,
    symbol: (m.symbol ?? "").toUpperCase(),
    name: m.name,
    image: typeof m.image === "string" && m.image.startsWith("https://") ? m.image : null,
    price: num(m.current_price),
    marketCap: num(m.market_cap),
    marketCapRank: num(m.market_cap_rank),
    volume24h: num(m.total_volume),
    change24h: num(m.price_change_percentage_24h_in_currency ?? m.price_change_percentage_24h),
    change7d: num(m.price_change_percentage_7d_in_currency),
    change30d: num(m.price_change_percentage_30d_in_currency),
    sparkline7d: m.sparkline_in_7d?.price?.length ? m.sparkline_in_7d.price.filter((x) => Number.isFinite(x)) : null,
  };
}

export async function getMarkets(opts: { currency: "usd" | "eur"; ids?: string[]; perPage?: number; sparkline?: boolean }, fetcher: typeof fetch = fetch): Promise<MarketCoin[]> {
  const params = new URLSearchParams({
    vs_currency: opts.currency,
    order: "market_cap_desc",
    per_page: String(Math.min(opts.perPage ?? 100, 250)),
    page: "1",
    sparkline: opts.sparkline ? "true" : "false",
    price_change_percentage: "24h,7d,30d",
  });
  if (opts.ids) {
    const ids = [...new Set(opts.ids.filter((i) => COIN_ID_RE.test(i)))].sort().slice(0, 100);
    if (!ids.length) return [];
    params.set("ids", ids.join(","));
  }
  const data = await cg<CgMarket[]>(`/coins/markets?${params}`, 90, fetcher);
  return data.map(mapMarket);
}

export type DiscoverView = "popular" | "gainers" | "losers" | "trending" | "new";

/** Gainers/losers are computed from the top 250 by market cap to avoid illiquid micro-caps dominating. */
export function rankMovers(coins: MarketCoin[], view: "gainers" | "losers", minVolume = 1_000_000) {
  const liquid = coins.filter((c) => c.change24h != null && (c.volume24h ?? 0) >= minVolume);
  return liquid.sort((a, b) => (view === "gainers" ? b.change24h! - a.change24h! : a.change24h! - b.change24h!)).slice(0, 25);
}

export async function discover(view: DiscoverView, currency: "usd" | "eur", fetcher: typeof fetch = fetch): Promise<{ coins: MarketCoin[]; note?: string; unavailable?: string }> {
  if (view === "popular") return { coins: await getMarkets({ currency, perPage: 50 }, fetcher) };
  if (view === "gainers" || view === "losers") {
    const top = await getMarkets({ currency, perPage: 250 }, fetcher);
    return { coins: rankMovers(top, view), note: "Among the top 250 tokens by market cap with at least $1M 24h volume." };
  }
  if (view === "trending") {
    const t = await cg<{ coins: { item: { id: string } }[] }>(`/search/trending`, 300, fetcher);
    const ids = t.coins.map((c) => c.item.id).filter((i) => COIN_ID_RE.test(i));
    const markets = await getMarkets({ currency, ids }, fetcher);
    const order = new Map(ids.map((id, i) => [id, i]));
    return { coins: markets.sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99)), note: "Most searched on CoinGecko in the last 24 hours. Popularity is not an endorsement." };
  }
  // Newly listed coins: CoinGecko exposes this on paid plans only.
  if (!base().pro) return { coins: [], unavailable: "Newly listed tokens need a CoinGecko Pro API key (COINGECKO_PLAN=pro). New tokens are also the highest-risk category." };
  const list = await cg<{ id: string }[]>(`/coins/list/new`, 600, fetcher);
  const ids = list.slice(0, 50).map((c) => c.id);
  return { coins: await getMarkets({ currency, ids }, fetcher), note: "Recently listed on CoinGecko. New tokens carry very high risk." };
}

export async function searchCoins(q: string, fetcher: typeof fetch = fetch) {
  const query = q.trim().slice(0, 60);
  if (query.length < 2) return [];
  const r = await cg<{ coins: { id: string; name: string; symbol: string; market_cap_rank: number | null; large?: string; thumb?: string }[] }>(`/search?query=${encodeURIComponent(query)}`, 300, fetcher);
  return r.coins.slice(0, 20).map((c) => ({ id: c.id, name: c.name, symbol: c.symbol.toUpperCase(), marketCapRank: c.market_cap_rank, image: c.large?.startsWith("https://") ? c.large : c.thumb?.startsWith("https://") ? c.thumb : null }));
}

interface CgCoin {
  id: string;
  symbol: string;
  name: string;
  image?: { large?: string };
  description?: { en?: string };
  links?: { homepage?: string[] };
  categories?: (string | null)[];
  platforms?: Record<string, string | null>;
  genesis_date?: string | null;
  market_cap_rank?: number | null;
  market_data?: {
    current_price?: Record<string, number>;
    market_cap?: Record<string, number>;
    total_volume?: Record<string, number>;
    price_change_percentage_24h_in_currency?: Record<string, number>;
    price_change_percentage_7d_in_currency?: Record<string, number>;
    price_change_percentage_30d_in_currency?: Record<string, number>;
    circulating_supply?: number | null;
    total_supply?: number | null;
    ath?: Record<string, number>;
    ath_date?: Record<string, string>;
  };
}

function stripHtml(s: string) {
  return s.replace(/<[^>]*>/g, "").replace(/\s+\n/g, "\n").trim();
}

export async function getCoinDetail(id: string, currency: "usd" | "eur", fetcher: typeof fetch = fetch): Promise<CoinDetail> {
  if (!COIN_ID_RE.test(id)) throw new PriceUnavailableError("Invalid token id");
  const c = await cg<CgCoin>(`/coins/${id}?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=false`, 300, fetcher);
  const md = c.market_data ?? {};
  const platforms: Record<string, string> = {};
  for (const [k, v] of Object.entries(c.platforms ?? {})) if (k && typeof v === "string" && v.trim()) platforms[k] = v.trim();
  const home = c.links?.homepage?.find((h) => typeof h === "string" && /^https:\/\//.test(h)) ?? null;
  return {
    id: c.id,
    symbol: c.symbol.toUpperCase(),
    name: c.name,
    image: c.image?.large?.startsWith("https://") ? c.image.large : null,
    price: num(md.current_price?.[currency]),
    marketCap: num(md.market_cap?.[currency]),
    marketCapRank: num(c.market_cap_rank),
    volume24h: num(md.total_volume?.[currency]),
    change24h: num(md.price_change_percentage_24h_in_currency?.[currency]),
    change7d: num(md.price_change_percentage_7d_in_currency?.[currency]),
    change30d: num(md.price_change_percentage_30d_in_currency?.[currency]),
    sparkline7d: null,
    description: stripHtml(c.description?.en ?? "").slice(0, 1200),
    homepage: home,
    categories: (c.categories ?? []).filter((x): x is string => Boolean(x)).slice(0, 8),
    platforms,
    circulatingSupply: num(md.circulating_supply),
    totalSupply: num(md.total_supply),
    ath: num(md.ath?.[currency]),
    athDate: md.ath_date?.[currency] ?? null,
    genesisDate: c.genesis_date ?? null,
  };
}
