import type { NextRequest } from "next/server";
import { handler, json, limit } from "@/lib/server/http";
import { getPriceHistory } from "@/lib/server/prices";

export const GET = handler(async (req: NextRequest) => {
  await limit(req, "prices", 120);
  const sp = req.nextUrl.searchParams;
  const currency = sp.get("currency") === "eur" ? "eur" : "usd";
  try {
    return json({ prices: await getPriceHistory(sp.get("id") ?? "", currency, Number(sp.get("days") ?? 30)) });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "Unavailable", prices: [] }, { status: 503 });
  }
});
