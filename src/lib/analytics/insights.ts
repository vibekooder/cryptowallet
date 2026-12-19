/**
 * Portfolio intelligence from current holdings and real market data.
 * Pure functions: no fetching, easy to test.
 */
export interface InsightHolding {
  id: string;
  symbol: string;
  coingeckoId?: string;
  networkName: string;
  amount: number;
  value?: number;
  change24h?: number | null;
}

export const STABLECOIN_IDS = new Set(["tether", "usd-coin", "dai", "first-digital-usd", "true-usd", "paypal-usd", "frax", "ethena-usde", "usds", "euro-coin", "stasis-eurs", "binance-usd", "gemini-dollar", "liquity-usd"]);

export interface RiskIndicator {
  level: "danger" | "warning" | "info";
  title: string;
  detail: string;
}

export function computeInsights(holdings: InsightHolding[]) {
  const priced = holdings.filter((h) => (h.value ?? 0) > 0);
  const total = priced.reduce((s, h) => s + h.value!, 0);
  const bySymbol = new Map<string, number>();
  for (const h of priced) {
    const k = h.coingeckoId ?? h.symbol;
    bySymbol.set(k, (bySymbol.get(k) ?? 0) + h.value!);
  }
  const shares = [...bySymbol.entries()].map(([k, v]) => ({ key: k, value: v, share: total ? v / total : 0 })).sort((a, b) => b.value - a.value);
  const hhi = shares.reduce((s, x) => s + x.share * x.share, 0);
  const stable = priced.filter((h) => h.coingeckoId && STABLECOIN_IDS.has(h.coingeckoId)).reduce((s, h) => s + h.value!, 0);
  const byNet = new Map<string, number>();
  for (const h of priced) byNet.set(h.networkName, (byNet.get(h.networkName) ?? 0) + h.value!);
  const networks = [...byNet.entries()].map(([name, value]) => ({ name, value, share: total ? value / total : 0 })).sort((a, b) => b.value - a.value);
  const withChange = priced.filter((h) => h.change24h != null);
  const gainers = [...withChange].sort((a, b) => b.change24h! - a.change24h!).filter((h) => h.change24h! > 0).slice(0, 3);
  const losers = [...withChange].sort((a, b) => a.change24h! - b.change24h!).filter((h) => h.change24h! < 0).slice(0, 3);
  const unpriced = holdings.filter((h) => h.amount > 0 && h.value === undefined).length;

  const risks: RiskIndicator[] = [];
  const top = shares[0];
  if (top && top.share >= 0.8 && shares.length > 0) risks.push({ level: "warning", title: "Highly concentrated", detail: `${(top.share * 100).toFixed(0)}% of your portfolio is in one asset. A drop in that asset affects almost everything.` });
  else if (top && top.share >= 0.5) risks.push({ level: "info", title: "Concentrated", detail: `Your largest asset is ${(top.share * 100).toFixed(0)}% of the portfolio.` });
  if (networks.length === 1 && total > 0) risks.push({ level: "info", title: "Single network", detail: `All priced assets are on ${networks[0].name}. Network outages or bridge issues would affect all of them.` });
  if (total > 0 && stable / total < 0.05 && shares.length > 0) risks.push({ level: "info", title: "Little stablecoin buffer", detail: "Under 5% in stablecoins. Volatility affects nearly all of your value." });
  if (unpriced > 0) risks.push({ level: "info", title: `${unpriced} asset${unpriced > 1 ? "s" : ""} without a price`, detail: "Unpriced tokens are excluded from totals. Unknown tokens may be spam." });
  const bigMove = withChange.find((h) => Math.abs(h.change24h!) >= 15 && (h.value ?? 0) / (total || 1) >= 0.1);
  if (bigMove) risks.push({ level: "warning", title: `High volatility in ${bigMove.symbol}`, detail: `${bigMove.symbol} moved ${bigMove.change24h!.toFixed(1)}% in 24h and is a meaningful part of your portfolio.` });

  return {
    total,
    concentration: { top: top ? { key: top.key, share: top.share } : null, hhi, diversification: hhi > 0 ? 1 / hhi : 0 },
    stablecoin: { value: stable, share: total ? stable / total : 0 },
    networks,
    largest: priced.slice().sort((a, b) => b.value! - a.value!).slice(0, 5),
    gainers,
    losers,
    unpriced,
    risks,
  };
}

/** Value change over a lookback, from a time series of [ms, value]. null when the series does not reach back far enough. */
export function changeOver(points: [number, number][], ms: number, now = points.at(-1)?.[0] ?? 0): number | null {
  if (points.length < 2) return null;
  const target = now - ms;
  if (points[0][0] > target + ms * 0.1) return null;
  let base = points[0];
  for (const p of points) {
    if (p[0] <= target) base = p;
    else break;
  }
  const last = points.at(-1)![1];
  return base[1] ? ((last - base[1]) / base[1]) * 100 : null;
}

export interface Snapshot {
  t: number;
  total: number;
  currency: "USD" | "EUR";
  /** asset id → amount (units, not fiat) */
  amounts: Record<string, number>;
  symbols: Record<string, string>;
}

/** Balance changes (not price moves) between consecutive local snapshots. */
export function unusualBalanceChanges(snaps: Snapshot[], threshold = 0.25) {
  const out: { assetId: string; symbol: string; from: number; to: number; pct: number; t: number }[] = [];
  for (let i = 1; i < snaps.length; i++) {
    const a = snaps[i - 1];
    const b = snaps[i];
    for (const id of new Set([...Object.keys(a.amounts), ...Object.keys(b.amounts)])) {
      const x = a.amounts[id] ?? 0;
      const y = b.amounts[id] ?? 0;
      if (x === 0 && y === 0) continue;
      const pct = x === 0 ? Infinity : (y - x) / x;
      if (Math.abs(pct) >= threshold) out.push({ assetId: id, symbol: b.symbols[id] ?? a.symbols[id] ?? id, from: x, to: y, pct, t: b.t });
    }
  }
  return out.sort((p, q) => q.t - p.t);
}
