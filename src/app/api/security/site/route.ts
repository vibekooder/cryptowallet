import type { NextRequest } from "next/server";
import { analyzeSite } from "@/lib/security/phishing";
import { handler, HttpError, json, limit } from "@/lib/server/http";
import { phishingSite, SecurityDataUnavailable } from "@/lib/server/security-data";

/** Combines local heuristics with the provider's phishing list. */
export const GET = handler(async (req: NextRequest) => {
  await limit(req, "security", 30);
  const url = req.nextUrl.searchParams.get("url") ?? "";
  if (url.length > 2048) throw new HttpError(400, "URL too long");
  const local = analyzeSite(url);
  if (!local.host) return json({ local, provider: { available: false, reason: "Invalid address" } });
  try {
    return json({ local, provider: { available: true, ...(await phishingSite(local.host)) } });
  } catch (e) {
    if (e instanceof SecurityDataUnavailable) return json({ local, provider: { available: false, reason: e.message } });
    throw e;
  }
});
