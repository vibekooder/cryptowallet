import type { NextRequest } from "next/server";
import { handler, json, limit } from "@/lib/server/http";
import { discover, type DiscoverView } from "@/lib/server/market";
import { PriceUnavailableError } from "@/lib/server/prices";

const VIEWS: DiscoverView[] = ["popular", "gainers", "losers", "trending", "new"];

export const GET = handler(async (req: NextRequest) => {
  await limit(req, "market", 60);
  const view = (req.nextUrl.searchParams.get("view") ?? "popular") as DiscoverView;
  const currency = req.nextUrl.searchParams.get("currency") === "eur" ? "eur" : "usd";
  if (!VIEWS.includes(view)) return json({ error: "Unknown view" }, { status: 400 });
  try {
    return json({ ...(await discover(view, currency)), asOf: Date.now(), source: "CoinGecko" });
  } catch (e) {
    return json({ error: e instanceof PriceUnavailableError ? e.message : "Market data unavailable", coins: [] }, { status: 503 });
  }
});
