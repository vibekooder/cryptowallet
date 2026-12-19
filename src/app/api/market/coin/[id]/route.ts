import type { NextRequest } from "next/server";
import { handler, json, limit } from "@/lib/server/http";
import { getCoinDetail } from "@/lib/server/market";
import { PriceUnavailableError } from "@/lib/server/prices";

export const GET = handler(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  await limit(req, "market", 60);
  const { id } = await ctx.params;
  const currency = req.nextUrl.searchParams.get("currency") === "eur" ? "eur" : "usd";
  try {
    return json({ coin: await getCoinDetail(id, currency) });
  } catch (e) {
    const msg = e instanceof PriceUnavailableError ? e.message : "Market data unavailable";
    return json({ error: msg }, { status: msg === "Token not found" ? 404 : 503 });
  }
});
