import { describe, expect, it, vi } from "vitest";
import { encodeFunctionData, erc20Abi, erc721Abi, maxUint256 } from "viem";
import { effectivePlan, entitlementsFor, hasFeature, PLANS, withinLimit } from "@/lib/billing/plans";
import { changeOver, computeInsights, unusualBalanceChanges, type Snapshot } from "@/lib/analytics/insights";
import { decodeApproval } from "@/lib/history/approvals";
import { generateAlerts, looksLikePoisoning, type ApprovalState } from "@/lib/security/alerts";
import { approvalCandidates, revokeCall } from "@/lib/security/approval-scan";
import { analyzeSite, editDistance } from "@/lib/security/phishing";
import { assessGoPlusAddress, assessGoPlusToken } from "@/lib/security/token-risk";
import { parseTrackableAddress, trackedOwner } from "@/lib/state/tracked";
import { recordSnapshot, snapshotStore, thin } from "@/lib/state/snapshots";
import { toggleWatch, watchlistStore } from "@/lib/state/watchlist";
import { discover, getCoinDetail, mapMarket, rankMovers } from "@/lib/server/market";
import { SecurityDataUnavailable, tokenSecurity, phishingSite } from "@/lib/server/security-data";
import { evmHistory } from "@/lib/server/history";
import type { HistoryItem } from "@/lib/history/types";

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
const ME = "0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266";
const SPENDER = "0x000000000022d473030f116ddee9f6b43ac78ba3";
const TOKEN = "0x1c7d4b196cb0c7b01d743fbc6116a902379c7238";

describe("subscription entitlements", () => {
  it("free plan has limits and no premium features", () => {
    const e = entitlementsFor("free");
    expect(e.limits).toEqual({ trackedWallets: 2, watchlist: 10 });
    expect(hasFeature(e, "analytics.advanced")).toBe(false);
    expect(withinLimit(e.limits.trackedWallets, 1)).toBe(true);
    expect(withinLimit(e.limits.trackedWallets, 2)).toBe(false);
  });
  it("pro and advanced unlock their features; unlimited is null", () => {
    expect(entitlementsFor("pro").limits.trackedWallets).toBeNull();
    expect(withinLimit(null, 10_000)).toBe(true);
    expect(hasFeature(entitlementsFor("pro"), "alerts.advanced")).toBe(true);
    expect(hasFeature(entitlementsFor("pro"), "reports.export")).toBe(false);
    expect(hasFeature(entitlementsFor("advanced"), "reports.export")).toBe(true);
    expect(PLANS.pro.monthlyUsd).toBe(9.99);
    expect(PLANS.advanced.monthlyUsd).toBe(19.99);
  });
  it("effective plan uses only entitling statuses and picks the highest", () => {
    expect(effectivePlan([])).toBe("free");
    expect(effectivePlan([{ plan: "pro", status: "canceled" }])).toBe("free");
    expect(effectivePlan([{ plan: "pro", status: "incomplete" }])).toBe("free");
    expect(effectivePlan([{ plan: "pro", status: "past_due" }])).toBe("pro");
    expect(effectivePlan([{ plan: "pro", status: "active" }, { plan: "advanced", status: "trialing" }])).toBe("advanced");
    expect(effectivePlan([{ plan: "enterprise", status: "active" }])).toBe("free");
  });
  it("no plan feature gates wallet (blockchain) functionality", () => {
    const all = Object.values(PLANS).flatMap((p) => p.features);
    for (const f of all) expect(f).not.toMatch(/send|receive|swap|import|create|connect|key|phrase/i);
  });
});

describe("token discovery (market data)", () => {
  it("maps CoinGecko markets and drops non-https images", () => {
    const m = mapMarket({ id: "x", symbol: "abc", name: "Abc", image: "http://evil/x.png", current_price: 1, market_cap: 2, price_change_percentage_24h_in_currency: 3 });
    expect(m).toMatchObject({ symbol: "ABC", image: null, price: 1, change24h: 3, change7d: null });
  });
  it("ranks movers among liquid coins only", () => {
    const base = { symbol: "A", name: "A", image: null, price: 1, marketCap: 1, marketCapRank: 1, change7d: null, change30d: null, sparkline7d: null };
    const coins = [
      { ...base, id: "a", change24h: 50, volume24h: 10 }, // illiquid
      { ...base, id: "b", change24h: 10, volume24h: 5e6 },
      { ...base, id: "c", change24h: -20, volume24h: 5e6 },
      { ...base, id: "d", change24h: 2, volume24h: 5e6 },
    ];
    expect(rankMovers(coins, "gainers").map((c) => c.id)).toEqual(["b", "d", "c"]);
    expect(rankMovers(coins, "losers")[0].id).toBe("c");
  });
  it("keeps trending order and reports 'new' as unavailable without a Pro key", async () => {
    const fetcher = vi.fn(async (url: string) => {
      if (url.includes("/search/trending")) return ok({ coins: [{ item: { id: "zeta" } }, { item: { id: "alpha" } }] });
      if (url.includes("/coins/markets")) return ok([{ id: "alpha", symbol: "a", name: "Alpha" }, { id: "zeta", symbol: "z", name: "Zeta" }]);
      return new Response("nope", { status: 500 });
    });
    const t = await discover("trending", "usd", fetcher as unknown as typeof fetch);
    expect(t.coins.map((c) => c.id)).toEqual(["zeta", "alpha"]);
    const n = await discover("new", "usd", fetcher as unknown as typeof fetch);
    expect(n.coins).toEqual([]);
    expect(n.unavailable).toMatch(/Pro/);
  });
  it("token detail keeps only real contract addresses and https homepages", async () => {
    const fetcher = vi.fn(async () =>
      ok({ id: "tok", symbol: "tok", name: "Tok", platforms: { ethereum: "0xabc", "": "", base: null }, links: { homepage: ["http://insecure", "https://tok.example"] }, description: { en: "<b>Hi</b> there" }, market_data: { current_price: { usd: 2 } } }),
    );
    const c = await getCoinDetail("tok-detail-test", "usd", fetcher as unknown as typeof fetch);
    expect(c.platforms).toEqual({ ethereum: "0xabc" });
    expect(c.homepage).toBe("https://tok.example");
    expect(c.description).toBe("Hi there");
    await expect(getCoinDetail("../etc/passwd", "usd", fetcher as unknown as typeof fetch)).rejects.toThrow();
  });
});

describe("token and address security data", () => {
  it("never labels a token safe; flags honeypots and taxes", () => {
    expect(assessGoPlusToken({ is_open_source: "1", is_honeypot: "0" }).verdict).toBe("no_flags");
    expect(assessGoPlusToken(undefined).verdict).toBe("unknown");
    const bad = assessGoPlusToken({ is_honeypot: "1", sell_tax: "0.9", is_open_source: "0" });
    expect(bad.verdict).toBe("high_risk");
    expect(bad.findings.map((f) => f.title)).toEqual(expect.arrayContaining(["Honeypot", "Extreme sell tax", "Source code not verified"]));
    expect(assessGoPlusToken({ is_mintable: "1" }).verdict).toBe("caution");
    for (const r of [assessGoPlusToken({}), bad]) expect(JSON.stringify(r)).not.toMatch(/"safe"/i);
  });
  it("maps address flags", () => {
    expect(assessGoPlusAddress({ phishing_activities: "1", sanctioned: "1" })).toEqual({ flagged: true, labels: ["Phishing activity", "Sanctioned address"] });
    expect(assessGoPlusAddress({}).flagged).toBe(false);
  });
  it("refuses unsupported chains and reports provider errors as unavailable", async () => {
    await expect(tokenSecurity(11155111, TOKEN, vi.fn() as unknown as typeof fetch)).rejects.toBeInstanceOf(SecurityDataUnavailable);
    const down = vi.fn(async () => new Response("", { status: 502 }));
    await expect(tokenSecurity(1, "0x" + "2".repeat(40), down as unknown as typeof fetch)).rejects.toBeInstanceOf(SecurityDataUnavailable);
    const listed = vi.fn(async () => ok({ code: 1, result: { phishing_site: 1 } }));
    expect(await phishingSite("evil-test.example", listed as unknown as typeof fetch)).toMatchObject({ listed: true });
  });
  it("parses token security results keyed by lower-case address", async () => {
    const addr = "0x" + "A".repeat(40);
    const f = vi.fn(async () => ok({ code: 1, result: { [addr.toLowerCase()]: { is_honeypot: "1" } } }));
    expect((await tokenSecurity(1, addr, f as unknown as typeof fetch)).verdict).toBe("high_risk");
  });
});

describe("phishing heuristics", () => {
  it("flags look-alikes, punycode, IPs and secret-harvesting paths", () => {
    expect(analyzeSite("https://metamask-wallet-verify.xyz").verdict).toBe("danger");
    expect(analyzeSite("https://un1swap.org").findings.some((f) => f.title.includes("Uniswap"))).toBe(true);
    expect(analyzeSite("https://xn--80ak6aa92e.com").verdict).toBe("danger");
    expect(analyzeSite("https://unisw\u0430p.org").verdict).toBe("danger");
    expect(analyzeSite("http://192.168.1.10/claim").verdict).toBe("danger");
    expect(analyzeSite("https://example.org/enter-seed-phrase").verdict).toBe("danger");
    expect(analyzeSite("https://user@app.uniswap.org.evil.com").verdict).toBe("danger");
  });
  it("does not flag official domains and calls clean results 'no signs', not safe", () => {
    expect(analyzeSite("https://app.uniswap.org").verdict).toBe("no_signs");
    expect(analyzeSite("metamask.io").verdict).toBe("no_signs");
    expect(analyzeSite("not a url").verdict).toBe("invalid");
    expect(editDistance("opensea", "opensae")).toBe(2);
  });
});

describe("approval decoding and history", () => {
  const approveData = encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [SPENDER, maxUint256] });
  it("decodes approve, increaseAllowance and setApprovalForAll", () => {
    expect(decodeApproval(TOKEN, approveData)).toMatchObject({ kind: "erc20", spender: expect.stringMatching(/^0x0000000000/i), amount: maxUint256.toString() });
    const all = encodeFunctionData({ abi: erc721Abi, functionName: "setApprovalForAll", args: [SPENDER, true] });
    expect(decodeApproval(TOKEN, all)).toMatchObject({ kind: "all", approved: true });
    expect(decodeApproval(TOKEN, "0x39509351" + "0".repeat(24) + SPENDER.slice(2) + "0".repeat(63) + "5")).toMatchObject({ kind: "erc20", amount: "5" });
    expect(decodeApproval(TOKEN, "0xa9059cbb")).toBeNull();
    expect(decodeApproval(null, approveData)).toBeNull();
  });
  it("history marks outgoing approvals from indexer data", async () => {
    const fetcher = vi.fn(async (url: string) => {
      if (url.includes("action=txlist")) return ok({ status: "1", message: "OK", result: [{ hash: "0x" + "a".repeat(64), from: ME, to: TOKEN, value: "0", timeStamp: "1700000000", isError: "0", input: approveData, blockNumber: "9" }] });
      return ok({ status: "0", message: "No transactions found", result: [] });
    });
    const r = await evmHistory(11155111, ME, fetcher as unknown as typeof fetch);
    expect(r.items[0]).toMatchObject({ type: "approve", approval: { kind: "erc20", token: TOKEN } });
    expect(approvalCandidates(r.items)).toHaveLength(1);
  });
  it("builds revoke calls that zero the permission", () => {
    const r = revokeCall({ kind: "erc20", token: TOKEN, spender: SPENDER });
    expect(decodeApproval(r.to, r.data)).toMatchObject({ amount: "0" });
    const r2 = revokeCall({ kind: "all", token: TOKEN, spender: SPENDER });
    expect(decodeApproval(r2.to, r2.data)).toMatchObject({ approved: false });
  });
});

function tx(p: Partial<HistoryItem>): HistoryItem {
  return { id: Math.random().toString(36), networkId: "eip155:11155111", hash: "0x" + "1".repeat(64), from: ME, to: "0x" + "9".repeat(40), direction: "out", type: "send", value: "1000000000000000000", symbol: "ETH", decimals: 18, timestamp: Date.now(), status: "confirmed", ...p };
}

describe("security alerts", () => {
  it("detects address poisoning against previous recipients", () => {
    const real = "0x1234aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa5678";
    const fake = "0x1234bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb5678";
    expect(looksLikePoisoning(fake, real)).toBe(true);
    expect(looksLikePoisoning(real, real)).toBe(false);
    const alerts = generateAlerts({
      items: [tx({ to: real, timestamp: Date.now() - 2000 }), tx({ from: fake, to: ME, direction: "in", type: "receive", value: "0", tokenAddress: TOKEN, symbol: "USDC", timestamp: Date.now() - 1000 })],
      owners: [ME],
      knownTokens: new Set([TOKEN]),
    });
    const p = alerts.find((a) => a.category === "poisoning");
    expect(p).toMatchObject({ level: "danger", advanced: true });
  });
  it("flags unknown tokens, unusual transfers and failed transactions", () => {
    const items = [
      tx({ value: "1000000000000000000", timestamp: 1 * 1e12 }),
      tx({ value: "1000000000000000000", timestamp: 1.1e12 }),
      tx({ value: "1000000000000000000", timestamp: 1.2e12 }),
      tx({ value: "9000000000000000000" }),
      tx({ status: "failed", type: "contract", method: "swap" }),
      tx({ from: "0x" + "7".repeat(40), to: ME, direction: "in", type: "receive", tokenAddress: "0x" + "6".repeat(40), symbol: "FREE" }),
    ];
    const a = generateAlerts({ items, owners: [ME], knownTokens: new Set(), now: Date.now() });
    const cats = a.map((x) => x.category);
    expect(cats).toEqual(expect.arrayContaining(["unusual_transfer", "failed", "unknown_token", "new_contract"]));
    expect(a[0].level).not.toBe("info"); // sorted by severity
  });
  it("turns risky active approvals into alerts and ignores revoked ones", () => {
    const base: ApprovalState = { networkId: "eip155:1", kind: "erc20", token: TOKEN, tokenSymbol: "USDC", spender: SPENDER, spenderIsContract: true };
    const a = generateAlerts({
      items: [],
      owners: [ME],
      knownTokens: new Set(),
      approvals: [
        { ...base, allowance: maxUint256, unlimited: true },
        { ...base, spender: "0x" + "3".repeat(40), allowance: 5n, spenderIsContract: false },
        { ...base, spender: "0x" + "4".repeat(40), allowance: 0n, unlimited: false },
        { ...base, spender: "0x" + "5".repeat(40), allowance: 1n, spenderFlags: ["Phishing activity"] },
      ],
    });
    expect(a.filter((x) => x.category === "approval")).toHaveLength(3);
    expect(a.some((x) => x.title.includes("personal address") && x.level === "danger")).toBe(true);
    expect(a.some((x) => x.title.includes("flagged"))).toBe(true);
  });
});

describe("portfolio analytics", () => {
  const H = (symbol: string, value: number | undefined, change: number | null, net = "Ethereum", cg?: string) => ({ id: `${net}/${symbol}`, symbol, coingeckoId: cg ?? symbol.toLowerCase(), networkName: net, amount: 1, value, change24h: change });
  it("computes concentration, stablecoins, networks and movers", () => {
    const i = computeInsights([H("ETH", 800, 5), H("USDC", 100, 0, "Base", "usd-coin"), H("ARB", 100, -8, "Arbitrum"), H("SPAM", undefined, null)]);
    expect(i.total).toBe(1000);
    expect(i.concentration.top).toMatchObject({ key: "eth", share: 0.8 });
    expect(i.stablecoin.share).toBeCloseTo(0.1);
    expect(i.networks[0]).toMatchObject({ name: "Ethereum", share: 0.8 });
    expect(i.gainers[0].symbol).toBe("ETH");
    expect(i.losers[0].symbol).toBe("ARB");
    expect(i.unpriced).toBe(1);
    expect(i.risks.map((r) => r.title)).toEqual(expect.arrayContaining(["Highly concentrated"]));
  });
  it("changeOver returns null when the series is too short (no invented history)", () => {
    const day = 86_400_000;
    const pts: [number, number][] = [[0, 100], [7 * day, 110], [30 * day, 121]];
    expect(changeOver(pts, 30 * day)).toBeCloseTo(21);
    expect(changeOver(pts, 23 * day)).toBeCloseTo(10);
    expect(changeOver(pts, 365 * day)).toBeNull();
  });
  it("detects unusual balance changes between snapshots, not price moves", () => {
    const s = (t: number, eth: number, total: number): Snapshot => ({ t, total, currency: "USD", amounts: { "eip155:1/native": eth }, symbols: { "eip155:1/native": "ETH" } });
    const out = unusualBalanceChanges([s(1, 2, 6000), s(2, 2, 9000), s(3, 0.5, 1500)]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ symbol: "ETH", from: 2, to: 0.5 });
  });
});

describe("local stores", () => {
  it("records at most one snapshot per interval and thins old data", () => {
    const now = Date.now();
    expect(recordSnapshot("k", { t: now, total: 1, currency: "USD", amounts: {}, symbols: {} })).toBe(true);
    expect(recordSnapshot("k", { t: now + 1000, total: 2, currency: "USD", amounts: {}, symbols: {} })).toBe(false);
    expect(snapshotStore.get().series.k).toHaveLength(1);
    const day = 86_400_000;
    const many = Array.from({ length: 30 * 24 }, (_, i) => ({ t: now - 30 * day + i * 3_600_000, total: i, currency: "USD" as const, amounts: {}, symbols: {} }));
    const thinned = thin(many, now);
    expect(thinned.length).toBeLessThan(250);
    expect(thinned.at(-1)!.t).toBe(many.at(-1)!.t);
  });
  it("enforces the watchlist limit", () => {
    watchlistStore.set({ ids: [] });
    expect(toggleWatch("a", 1)).toEqual({ ok: true, added: true });
    expect(toggleWatch("b", 1)).toEqual({ ok: false });
    expect(toggleWatch("b", null)).toEqual({ ok: true, added: true });
    expect(toggleWatch("a", 1)).toEqual({ ok: true, added: false });
  });
  it("parses trackable addresses without ever accepting secrets", () => {
    expect(parseTrackableAddress(ME)).toMatchObject({ ok: true, family: "evm", address: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266" });
    expect(parseTrackableAddress("0xF39fd6e51aad88f6f4ce6ab8827279cfffb92266")).toMatchObject({ ok: false });
    expect(parseTrackableAddress("tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx")).toMatchObject({ ok: true, family: "btc", btcNetwork: "testnet" });
    expect(parseTrackableAddress("bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4")).toMatchObject({ ok: true, family: "btc", btcNetwork: "mainnet" });
    expect(parseTrackableAddress("test test test test test test test test test test test junk")).toMatchObject({ ok: false });
    expect(parseTrackableAddress("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80")).toMatchObject({ ok: false });
    expect(parseTrackableAddress("vitalik.eth")).toMatchObject({ ok: false, error: expect.stringMatching(/ENS/) });
    const o = trackedOwner({ id: "1", label: "x", family: "btc", address: "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4", btcNetwork: "mainnet", addedAt: 0 });
    expect(o.evmAddress).toBeNull();
    expect(o.btc).toEqual({ mainnet: "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4", testnet: "" });
  });
});

describe("alert grouping", () => {
  it("reports repeated airdrops of the same unknown token once", () => {
    const spam = "0x" + "6".repeat(40);
    const items = [1, 2, 3].map((i) => tx({ id: `s${i}`, from: "0x" + "7".repeat(40), to: ME, direction: "in", type: "receive", tokenAddress: spam, symbol: "SPAM", timestamp: Date.now() - i }));
    const a = generateAlerts({ items, owners: [ME], knownTokens: new Set() });
    expect(a.filter((x) => x.category === "unknown_token")).toHaveLength(1);
  });
});
