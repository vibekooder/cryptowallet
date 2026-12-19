import type { NextRequest } from "next/server";
import { isAddress } from "viem";
import { handler, HttpError, json, limit } from "@/lib/server/http";
import { evmHistory } from "@/lib/server/history";

export const GET = handler(async (req: NextRequest) => {
  await limit(req, "history", 60);
  const chainId = Number(req.nextUrl.searchParams.get("chainId"));
  const address = req.nextUrl.searchParams.get("address") ?? "";
  if (!Number.isInteger(chainId) || !isAddress(address, { strict: false })) throw new HttpError(400, "Invalid chainId or address");
  try {
    return json(await evmHistory(chainId, address));
  } catch (e) {
    return json({ available: false, reason: e instanceof Error ? `History provider failed: ${e.message}` : "History provider failed", items: [] }, { status: 502 });
  }
});
