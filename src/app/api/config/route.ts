import { env } from "@/lib/server/env";
import { json } from "@/lib/server/http";

/** Tells the UI which optional integrations are configured (never returns the keys). */
export async function GET() {
  const e = env();
  return json({
    accounts: Boolean(e.DATABASE_URL),
    swaps: Boolean(e.ZEROX_API_KEY),
    historyProvider: e.ETHERSCAN_API_KEY ? "etherscan" : "blockscout",
    premiumRpc: Boolean(e.ALCHEMY_API_KEY),
    marketDataKey: Boolean(e.COINGECKO_API_KEY),
    walletConnect: Boolean(process.env.NEXT_PUBLIC_REOWN_PROJECT_ID),
  });
}
