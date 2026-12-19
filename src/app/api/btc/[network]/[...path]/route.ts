import type { NextRequest } from "next/server";
import { assertSameOrigin, handler, HttpError, limit } from "@/lib/server/http";
import { env } from "@/lib/server/env";

/**
 * Esplora proxy for Bitcoin. Only the read endpoints the wallet uses plus
 * transaction broadcast are forwarded; paths are strictly pattern-matched.
 */
const ALLOWED = [
  /^address\/(bc1|tb1)[02-9ac-hj-np-z]{8,87}$/,
  /^address\/(bc1|tb1)[02-9ac-hj-np-z]{8,87}\/(utxo|txs)$/,
  /^tx\/[0-9a-f]{64}\/status$/,
  /^fee-estimates$/,
];

type Ctx = { params: Promise<{ network: string; path: string[] }> };

async function target(ctx: Ctx) {
  const { network, path } = await ctx.params;
  const base = network === "mainnet" ? env().BTC_ESPLORA_MAINNET_URL : network === "testnet" ? env().BTC_ESPLORA_TESTNET_URL : null;
  if (!base) throw new HttpError(404, "Unknown network");
  return { base, sub: path.join("/") };
}

export const GET = handler(async (req: NextRequest, ctx: Ctx) => {
  await limit(req, "btc", 120);
  const { base, sub } = await target(ctx);
  if (!ALLOWED.some((r) => r.test(sub))) throw new HttpError(400, "Unsupported Bitcoin API path");
  const r = await fetch(`${base}/${sub}`, { signal: AbortSignal.timeout(15_000), cache: "no-store" }).catch(() => null);
  if (!r) throw new HttpError(502, "Bitcoin API unreachable");
  const body = await r.text();
  return new Response(body, { status: r.status, headers: { "content-type": r.headers.get("content-type") ?? "application/json", "cache-control": "no-store" } });
});

export const POST = handler(async (req: NextRequest, ctx: Ctx) => {
  assertSameOrigin(req);
  await limit(req, "btc-broadcast", 10);
  const { base, sub } = await target(ctx);
  if (sub !== "tx") throw new HttpError(404, "Not found");
  const hex = (await req.text()).trim();
  if (!/^[0-9a-f]{100,200000}$/i.test(hex)) throw new HttpError(400, "Invalid raw transaction");
  const r = await fetch(`${base}/tx`, { method: "POST", body: hex, headers: { "content-type": "text/plain" }, signal: AbortSignal.timeout(20_000) }).catch(() => null);
  if (!r) throw new HttpError(502, "Bitcoin API unreachable");
  return new Response(await r.text(), { status: r.status, headers: { "content-type": "text/plain", "cache-control": "no-store" } });
});
