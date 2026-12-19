import type { NextRequest } from "next/server";
import { isAddress } from "viem";
import { handler, HttpError, json, limit } from "@/lib/server/http";
import { addressSecurity, SecurityDataUnavailable } from "@/lib/server/security-data";

export const GET = handler(async (req: NextRequest) => {
  await limit(req, "security", 60);
  const chainId = Number(req.nextUrl.searchParams.get("chainId"));
  const address = req.nextUrl.searchParams.get("address") ?? "";
  if (!Number.isInteger(chainId) || !isAddress(address, { strict: false })) throw new HttpError(400, "Invalid chainId or address");
  try {
    return json({ available: true, ...(await addressSecurity(chainId, address)) });
  } catch (e) {
    if (e instanceof SecurityDataUnavailable) return json({ available: false, reason: e.message });
    throw e;
  }
});
