/** CoinGecko asset-platform keys for the EVM networks this wallet supports (mainnets). */
export const COINGECKO_PLATFORMS: Record<string, { chainId: number; name: string }> = {
  ethereum: { chainId: 1, name: "Ethereum" },
  base: { chainId: 8453, name: "Base" },
  "arbitrum-one": { chainId: 42161, name: "Arbitrum" },
  "optimistic-ethereum": { chainId: 10, name: "Optimism" },
  "polygon-pos": { chainId: 137, name: "Polygon" },
  "binance-smart-chain": { chainId: 56, name: "BNB Chain" },
};

/** Chains covered by the token-security data provider (GoPlus). Testnets are not covered. */
export const SECURITY_DATA_CHAINS = new Set([1, 8453, 42161, 10, 137, 56]);
