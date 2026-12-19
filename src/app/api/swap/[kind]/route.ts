import type { NextRequest } from "next/server";
import { handler, HttpError, json, limit } from "@/lib/server/http";
import { swapAvailability, SwapUnavailableError, zeroExRequest } from "@/lib/server/swap";

export const GET = handler(async (req: NextRequest, ctx: { params: Promise<{ kind: string }> }) => {
  const { kind } = await ctx.params;
  const sp = req.nextUrl.searchParams;
  const chainId = Number(sp.get("chainId"));
  if (kind === "availability") return json(swapAvailability(chainId));
  if (kind !== "price" && kind !== "quote") throw new HttpError(404, "Not found");
  await limit(req, "swap", 30);
  try {
    const data = await zeroExRequest(kind, {
      chainId,
      sellToken: sp.get("sellToken") ?? "",
      buyToken: sp.get("buyToken") ?? "",
      sellAmount: sp.get("sellAmount") ?? "",
      taker: sp.get("taker") ?? "",
      slippageBps: Number(sp.get("slippageBps") ?? 50),
    });
    return json(data);
  } catch (e) {
    if (e instanceof SwapUnavailableError) return json({ error: e.message }, { status: 422 });
    throw e;
  }
});
