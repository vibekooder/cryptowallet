import "server-only";
import { z } from "zod";

/**
 * Server environment. Every external service is optional; features that need a
 * missing key report themselves as unavailable instead of failing silently.
 * See .env.example for documentation of each variable.
 */
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().url().optional(),
  REDIS_URL: z.string().optional(),
  SESSION_SECRET: z.string().min(32).optional(),
  APP_ORIGIN: z.string().url().optional(),
  ALCHEMY_API_KEY: z.string().optional(),
  ETHERSCAN_API_KEY: z.string().optional(),
  COINGECKO_API_KEY: z.string().optional(),
  COINGECKO_PLAN: z.enum(["demo", "pro"]).default("demo"),
  ZEROX_API_KEY: z.string().optional(),
  BTC_ESPLORA_MAINNET_URL: z.string().url().default("https://mempool.space/api"),
  BTC_ESPLORA_TESTNET_URL: z.string().url().default("https://mempool.space/testnet4/api"),
  LOCAL_RPC_URL: z.string().url().default("http://127.0.0.1:8545"),
  NEXT_PUBLIC_ENABLE_LOCAL_CHAIN: z.string().optional(),
  RATE_LIMIT_RPC_PER_MIN: z.coerce.number().default(600),
  TRUST_PROXY: z.string().optional(),
  // Billing (Stripe). All optional: without them the Premium page says billing is not configured.
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_PRICE_PRO: z.string().optional(),
  STRIPE_PRICE_ADVANCED: z.string().optional(),
  /** Live-mode Stripe keys are refused unless this is "true" (and NODE_ENV=production). */
  STRIPE_ALLOW_LIVE: z.string().optional(),
  /** Development only: pretend the signed-out/free user has this plan. Ignored when NODE_ENV=production. */
  BILLING_DEV_PLAN: z.enum(["free", "pro", "advanced"]).optional(),
  // Token / site security data (GoPlus Security). Works keyless with rate limits.
  GOPLUS_API_BASE: z.string().url().default("https://api.gopluslabs.io/api/v1"),
  SECURITY_DATA_DISABLED: z.string().optional(),
});

export type ServerEnv = z.infer<typeof schema>;

let cached: ServerEnv | null = null;
export function env(): ServerEnv {
  if (!cached) {
    const parsed = schema.safeParse(process.env);
    if (!parsed.success) {
      throw new Error(`Invalid server environment: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}`);
    }
    if (parsed.data.NODE_ENV === "production" && !parsed.data.SESSION_SECRET) {
      throw new Error("SESSION_SECRET is required in production");
    }
    cached = parsed.data;
  }
  return cached;
}

/** For tests only. */
export function resetEnvCache() {
  cached = null;
}
