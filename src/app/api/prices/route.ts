import type { NextRequest } from "next/server";
import { handler, json, limit } from "@/lib/server/http";
import { getPrices, PriceUnavailableError } from "@/lib/server/prices";

export const GET = handler(async (req: NextRequest) => {
  await limit(req, "prices", 120);
  const ids = (req.nextUrl.searchParams.get("ids") ?? "").split(",").filter(Boolean);
  try {
    return json({ prices: await getPrices(ids), asOf: Date.now() });
  } catch (e) {
    if (e instanceof PriceUnavailableError) return json({ error: e.message, prices: {} }, { status: 503 });
    return json({ error: "Market data unavailable", prices: {} }, { status: 503 });
  }
});
