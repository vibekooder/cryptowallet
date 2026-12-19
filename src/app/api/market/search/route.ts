import type { NextRequest } from "next/server";
import { handler, json, limit } from "@/lib/server/http";
import { searchCoins } from "@/lib/server/market";
import { PriceUnavailableError } from "@/lib/server/prices";

export const GET = handler(async (req: NextRequest) => {
  await limit(req, "market-search", 30);
  try {
    return json({ results: await searchCoins(req.nextUrl.searchParams.get("q") ?? "") });
  } catch (e) {
    return json({ error: e instanceof PriceUnavailableError ? e.message : "Search unavailable", results: [] }, { status: 503 });
  }
});
