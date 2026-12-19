import type { NextRequest } from "next/server";
import { handler, json, limit } from "@/lib/server/http";
import { getMarkets } from "@/lib/server/market";
import { PriceUnavailableError } from "@/lib/server/prices";

export const GET = handler(async (req: NextRequest) => {
  await limit(req, "market", 60);
  const ids = (req.nextUrl.searchParams.get("ids") ?? "").split(",").filter(Boolean);
  const currency = req.nextUrl.searchParams.get("currency") === "eur" ? "eur" : "usd";
  const sparkline = req.nextUrl.searchParams.get("sparkline") === "1";
  try {
    return json({ coins: ids.length ? await getMarkets({ currency, ids, sparkline }) : [], asOf: Date.now() });
  } catch (e) {
    return json({ error: e instanceof PriceUnavailableError ? e.message : "Market data unavailable", coins: [] }, { status: 503 });
  }
});
