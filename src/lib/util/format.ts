import { formatUnits } from "viem";

export function toNumber(raw: bigint, decimals: number): number {
  return Number(formatUnits(raw, decimals));
}

/** Human amount with sensible precision; never rounds a non-zero balance to "0". */
export function formatAmount(raw: bigint, decimals: number, maxFraction = 6): string {
  const s = formatUnits(raw, decimals);
  const [int, frac = ""] = s.split(".");
  const intFmt = BigInt(int).toLocaleString("en-US");
  if (!frac || /^0+$/.test(frac)) return intFmt;
  const trimmed = frac.slice(0, maxFraction).replace(/0+$/, "");
  if (!trimmed) return raw > 0n && int === "0" ? `<0.${"0".repeat(maxFraction - 1)}1` : intFmt;
  return `${intFmt}.${trimmed}`;
}

export function formatFiat(value: number, currency: "USD" | "EUR", opts: { compact?: boolean } = {}) {
  return new Intl.NumberFormat(currency === "EUR" ? "de-DE" : "en-US", {
    style: "currency",
    currency,
    notation: opts.compact && Math.abs(value) >= 100_000 ? "compact" : "standard",
    maximumFractionDigits: Math.abs(value) < 1 && value !== 0 ? 4 : 2,
  }).format(value);
}

export function formatPct(v: number | null | undefined) {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
}

export function shortAddr(a: string, n = 4) {
  return a.length > 2 * n + 4 ? `${a.slice(0, n + 2)}…${a.slice(-n)}` : a;
}

export function relativeTime(ts: number) {
  if (!ts) return "Pending";
  const d = Date.now() - ts;
  const m = Math.round(d / 60000);
  if (m < 1) return "Just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(ts).toLocaleDateString(undefined, { day: "numeric", month: "short", year: new Date(ts).getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
}

/** Parses a user-entered decimal amount into base units; returns null when invalid. */
export function parseAmount(input: string, decimals: number): bigint | null {
  const v = input.trim().replace(/,/g, ".");
  if (!/^\d*\.?\d*$/.test(v) || v === "" || v === ".") return null;
  const [i, f = ""] = v.split(".");
  if (f.length > decimals) return null;
  return BigInt(i || "0") * 10n ** BigInt(decimals) + BigInt((f + "0".repeat(decimals)).slice(0, decimals) || "0");
}

/** Turns library errors (viem dumps request bodies) into a short user-facing line. */
export function friendlyError(e: unknown): string {
  const raw = e instanceof Error ? ((e as { details?: string }).details ?? e.message) : String(e);
  if (/All RPC providers are unavailable/i.test(raw)) return "RPC providers unavailable";
  if (/rate|429|Too many/i.test(raw)) return "Rate limited, retrying";
  if (/fetch failed|Failed to fetch|NetworkError|timeout|timed out/i.test(raw)) return "Network unreachable";
  if (/Bitcoin API error (\d+)/.test(raw)) return "Bitcoin API unavailable";
  return raw.split("\n")[0].slice(0, 100);
}
