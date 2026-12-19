import "server-only";
import { SECURITY_DATA_CHAINS } from "@/lib/market/platforms";
import { assessGoPlusAddress, assessGoPlusToken, type GoPlusAddressSecurity, type GoPlusTokenSecurity, type TokenRiskReport } from "@/lib/security/token-risk";
import { env } from "./env";
import { cacheGet, cacheSet } from "./redis";

/**
 * Third-party security intelligence (GoPlus Security public API, keyless).
 * Results are advisory. Unavailable data is reported as unavailable, never as safe.
 */
export class SecurityDataUnavailable extends Error {}

async function goplus<T>(path: string, ttl: number, fetcher: typeof fetch): Promise<T> {
  const e = env();
  if (e.SECURITY_DATA_DISABLED === "true") throw new SecurityDataUnavailable("Security data provider is disabled on this server.");
  const key = `gp:${path}`;
  const cached = await cacheGet<T>(key);
  if (cached) return cached;
  let r: Response;
  try {
    r = await fetcher(`${e.GOPLUS_API_BASE}${path}`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(10_000), cache: "no-store" });
  } catch {
    throw new SecurityDataUnavailable("Security data provider is unreachable.");
  }
  if (!r.ok) throw new SecurityDataUnavailable(r.status === 429 ? "Security data rate limit reached. Try again shortly." : `Security data unavailable (HTTP ${r.status}).`);
  const body = (await r.json()) as { code: number; message?: string; result: T };
  if (body.code !== 1) throw new SecurityDataUnavailable(`Security data provider error: ${body.message ?? body.code}`);
  await cacheSet(key, body.result, ttl);
  return body.result;
}

export async function tokenSecurity(chainId: number, address: string, fetcher: typeof fetch = fetch): Promise<TokenRiskReport> {
  if (!SECURITY_DATA_CHAINS.has(chainId)) throw new SecurityDataUnavailable("Security data is only available for supported mainnets.");
  const a = address.toLowerCase();
  const result = await goplus<Record<string, GoPlusTokenSecurity>>(`/token_security/${chainId}?contract_addresses=${a}`, 1800, fetcher);
  return assessGoPlusToken(result?.[a]);
}

export async function addressSecurity(chainId: number, address: string, fetcher: typeof fetch = fetch) {
  if (!SECURITY_DATA_CHAINS.has(chainId)) throw new SecurityDataUnavailable("Security data is only available for supported mainnets.");
  const result = await goplus<GoPlusAddressSecurity>(`/address_security/${address.toLowerCase()}?chain_id=${chainId}`, 1800, fetcher);
  return { ...assessGoPlusAddress(result), source: "GoPlus Security" };
}

export async function phishingSite(url: string, fetcher: typeof fetch = fetch): Promise<{ listed: boolean; source: string }> {
  const result = await goplus<{ phishing_site?: number }>(`/phishing_site?url=${encodeURIComponent(url)}`, 1800, fetcher);
  return { listed: result?.phishing_site === 1, source: "GoPlus Security" };
}
