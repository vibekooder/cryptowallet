import type { NextRequest } from "next/server";
import { assertSameOrigin, handler, HttpError, json, limit } from "@/lib/server/http";
import { env } from "@/lib/server/env";
import { forwardRpc } from "@/lib/server/rpc";

export const POST = handler(async (req: NextRequest, ctx: { params: Promise<{ chainId: string }> }) => {
  assertSameOrigin(req);
  await limit(req, "rpc", env().RATE_LIMIT_RPC_PER_MIN);
  const chainId = Number((await ctx.params).chainId);
  if (!Number.isInteger(chainId) || chainId <= 0) throw new HttpError(400, "Invalid chain id");
  const text = await req.text();
  if (text.length > 256_000) throw new HttpError(413, "Request too large");
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new HttpError(400, "Invalid JSON");
  }
  const r = await forwardRpc(chainId, payload);
  return json(r.body, { status: r.status });
});
