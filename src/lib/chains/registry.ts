/**
 * Network & asset registry.
 *
 * Single source of truth for every network the wallet supports. To add another
 * EVM-compatible chain, add one entry to EVM_NETWORKS (and optionally its tokens);
 * every page (balances, send, receive, history, network management) picks it up.
 *
 * Network ids follow CAIP-2: "eip155:<chainId>" for EVM, "bip122:<name>" for Bitcoin.
 */
import type { Chain } from "viem";
import {
  anvil,
  arbitrum,
  arbitrumSepolia,
  base,
  baseSepolia,
  bsc,
  bscTestnet,
  mainnet,
  optimism,
  optimismSepolia,
  polygon,
  polygonAmoy,
  sepolia,
} from "viem/chains";

export type ChainFamily = "evm" | "btc";

export interface TokenConfig {
  symbol: string;
  name: string;
  decimals: number;
  address: `0x${string}`;
  /** CoinGecko id used for market prices (mainnet asset). */
  coingeckoId?: string;
  /** Faucet hint for testnet tokens. */
  faucet?: string;
}

interface BaseNetwork {
  id: string;
  family: ChainFamily;
  /** Groups mainnet and its testnet ("ethereum", "base", ...). */
  group: string;
  name: string;
  shortName: string;
  isTestnet: boolean;
  nativeSymbol: string;
  nativeName: string;
  nativeDecimals: number;
  /** CoinGecko id of the native asset (its mainnet price is used as a reference on testnets). */
  nativeCoingeckoId: string;
  explorerUrl: string;
  /** Brand colour used for small network badges only. */
  color: string;
  faucet?: string;
  /** True only for the local development chain. */
  isLocal?: boolean;
}

export interface EvmNetwork extends BaseNetwork {
  family: "evm";
  chainId: number;
  viemChain: Chain;
  tokens: TokenConfig[];
  /** Default public RPC endpoints, used server-side when no provider key is configured. */
  publicRpcUrls: string[];
  /** Alchemy subdomain, used when ALCHEMY_API_KEY is configured. */
  alchemySlug?: string;
  /** Blockscout instance with Etherscan-compatible API (keyless history fallback). */
  blockscoutUrl?: string;
  /** DEX aggregator swaps available (0x Swap API supports mainnets only). */
  swapSupported: boolean;
}

export interface BtcNetwork extends BaseNetwork {
  family: "btc";
  btcNetwork: "mainnet" | "testnet";
  /** BIP44 coin type: 0 for mainnet, 1 for all test networks. */
  coinType: 0 | 1;
  /** bech32 human readable part. */
  bech32: "bc" | "tb";
}

export type Network = EvmNetwork | BtcNetwork;

const NATIVE_DECIMALS = 18;

export const EVM_NETWORKS: EvmNetwork[] = [
  // ───────────── Ethereum ─────────────
  {
    id: "eip155:1",
    family: "evm",
    group: "ethereum",
    name: "Ethereum",
    shortName: "Ethereum",
    chainId: 1,
    isTestnet: false,
    nativeSymbol: "ETH",
    nativeName: "Ether",
    nativeDecimals: NATIVE_DECIMALS,
    nativeCoingeckoId: "ethereum",
    explorerUrl: "https://etherscan.io",
    color: "#627EEA",
    viemChain: mainnet,
    publicRpcUrls: ["https://ethereum-rpc.publicnode.com", "https://eth.drpc.org"],
    alchemySlug: "eth-mainnet",
    blockscoutUrl: "https://eth.blockscout.com",
    swapSupported: true,
    tokens: [
      { symbol: "USDC", name: "USD Coin", decimals: 6, address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", coingeckoId: "usd-coin" },
      { symbol: "USDT", name: "Tether USD", decimals: 6, address: "0xdAC17F958D2ee523a2206206994597C13D831ec7", coingeckoId: "tether" },
    ],
  },
  {
    id: "eip155:11155111",
    family: "evm",
    group: "ethereum",
    name: "Ethereum Sepolia",
    shortName: "Sepolia",
    chainId: 11155111,
    isTestnet: true,
    nativeSymbol: "ETH",
    nativeName: "Sepolia Ether",
    nativeDecimals: NATIVE_DECIMALS,
    nativeCoingeckoId: "ethereum",
    explorerUrl: "https://sepolia.etherscan.io",
    color: "#627EEA",
    faucet: "https://cloud.google.com/application/web3/faucet/ethereum/sepolia",
    viemChain: sepolia,
    publicRpcUrls: ["https://ethereum-sepolia-rpc.publicnode.com", "https://sepolia.drpc.org"],
    alchemySlug: "eth-sepolia",
    blockscoutUrl: "https://eth-sepolia.blockscout.com",
    swapSupported: false,
    tokens: [
      { symbol: "USDC", name: "USD Coin (testnet)", decimals: 6, address: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238", coingeckoId: "usd-coin", faucet: "https://faucet.circle.com" },
    ],
  },
  // ───────────── Base ─────────────
  {
    id: "eip155:8453",
    family: "evm",
    group: "base",
    name: "Base",
    shortName: "Base",
    chainId: 8453,
    isTestnet: false,
    nativeSymbol: "ETH",
    nativeName: "Ether",
    nativeDecimals: NATIVE_DECIMALS,
    nativeCoingeckoId: "ethereum",
    explorerUrl: "https://basescan.org",
    color: "#0052FF",
    viemChain: base,
    publicRpcUrls: ["https://mainnet.base.org", "https://base-rpc.publicnode.com"],
    alchemySlug: "base-mainnet",
    blockscoutUrl: "https://base.blockscout.com",
    swapSupported: true,
    tokens: [
      { symbol: "USDC", name: "USD Coin", decimals: 6, address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", coingeckoId: "usd-coin" },
    ],
  },
  {
    id: "eip155:84532",
    family: "evm",
    group: "base",
    name: "Base Sepolia",
    shortName: "Base Sepolia",
    chainId: 84532,
    isTestnet: true,
    nativeSymbol: "ETH",
    nativeName: "Sepolia Ether",
    nativeDecimals: NATIVE_DECIMALS,
    nativeCoingeckoId: "ethereum",
    explorerUrl: "https://sepolia.basescan.org",
    color: "#0052FF",
    faucet: "https://docs.base.org/chain/network-faucets",
    viemChain: baseSepolia,
    publicRpcUrls: ["https://sepolia.base.org", "https://base-sepolia-rpc.publicnode.com"],
    alchemySlug: "base-sepolia",
    blockscoutUrl: "https://base-sepolia.blockscout.com",
    swapSupported: false,
    tokens: [
      { symbol: "USDC", name: "USD Coin (testnet)", decimals: 6, address: "0x036CbD53842c5426634e7929541eC2318f3dCF7e", coingeckoId: "usd-coin", faucet: "https://faucet.circle.com" },
    ],
  },
  // ───────────── Arbitrum ─────────────
  {
    id: "eip155:42161",
    family: "evm",
    group: "arbitrum",
    name: "Arbitrum One",
    shortName: "Arbitrum",
    chainId: 42161,
    isTestnet: false,
    nativeSymbol: "ETH",
    nativeName: "Ether",
    nativeDecimals: NATIVE_DECIMALS,
    nativeCoingeckoId: "ethereum",
    explorerUrl: "https://arbiscan.io",
    color: "#28A0F0",
    viemChain: arbitrum,
    publicRpcUrls: ["https://arb1.arbitrum.io/rpc", "https://arbitrum-one-rpc.publicnode.com"],
    alchemySlug: "arb-mainnet",
    blockscoutUrl: "https://arbitrum.blockscout.com",
    swapSupported: true,
    tokens: [
      { symbol: "USDC", name: "USD Coin", decimals: 6, address: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", coingeckoId: "usd-coin" },
      { symbol: "USDT", name: "Tether USD", decimals: 6, address: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9", coingeckoId: "tether" },
    ],
  },
  {
    id: "eip155:421614",
    family: "evm",
    group: "arbitrum",
    name: "Arbitrum Sepolia",
    shortName: "Arb Sepolia",
    chainId: 421614,
    isTestnet: true,
    nativeSymbol: "ETH",
    nativeName: "Sepolia Ether",
    nativeDecimals: NATIVE_DECIMALS,
    nativeCoingeckoId: "ethereum",
    explorerUrl: "https://sepolia.arbiscan.io",
    color: "#28A0F0",
    viemChain: arbitrumSepolia,
    publicRpcUrls: ["https://sepolia-rollup.arbitrum.io/rpc", "https://arbitrum-sepolia-rpc.publicnode.com"],
    alchemySlug: "arb-sepolia",
    blockscoutUrl: "https://arbitrum-sepolia.blockscout.com",
    swapSupported: false,
    tokens: [
      { symbol: "USDC", name: "USD Coin (testnet)", decimals: 6, address: "0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d", coingeckoId: "usd-coin", faucet: "https://faucet.circle.com" },
    ],
  },
  // ───────────── Optimism ─────────────
  {
    id: "eip155:10",
    family: "evm",
    group: "optimism",
    name: "OP Mainnet",
    shortName: "Optimism",
    chainId: 10,
    isTestnet: false,
    nativeSymbol: "ETH",
    nativeName: "Ether",
    nativeDecimals: NATIVE_DECIMALS,
    nativeCoingeckoId: "ethereum",
    explorerUrl: "https://optimistic.etherscan.io",
    color: "#FF0420",
    viemChain: optimism,
    publicRpcUrls: ["https://mainnet.optimism.io", "https://optimism-rpc.publicnode.com"],
    alchemySlug: "opt-mainnet",
    blockscoutUrl: "https://optimism.blockscout.com",
    swapSupported: true,
    tokens: [
      { symbol: "USDC", name: "USD Coin", decimals: 6, address: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85", coingeckoId: "usd-coin" },
      { symbol: "USDT", name: "Tether USD", decimals: 6, address: "0x94b008aA00579c1307B0EF2c499aD98a8ce58e58", coingeckoId: "tether" },
    ],
  },
  {
    id: "eip155:11155420",
    family: "evm",
    group: "optimism",
    name: "OP Sepolia",
    shortName: "OP Sepolia",
    chainId: 11155420,
    isTestnet: true,
    nativeSymbol: "ETH",
    nativeName: "Sepolia Ether",
    nativeDecimals: NATIVE_DECIMALS,
    nativeCoingeckoId: "ethereum",
    explorerUrl: "https://sepolia-optimism.etherscan.io",
    color: "#FF0420",
    viemChain: optimismSepolia,
    publicRpcUrls: ["https://sepolia.optimism.io", "https://optimism-sepolia-rpc.publicnode.com"],
    alchemySlug: "opt-sepolia",
    blockscoutUrl: "https://optimism-sepolia.blockscout.com",
    swapSupported: false,
    tokens: [
      { symbol: "USDC", name: "USD Coin (testnet)", decimals: 6, address: "0x5fd84259d66Cd46123540766Be93DFE6D43130D7", coingeckoId: "usd-coin", faucet: "https://faucet.circle.com" },
    ],
  },
  // ───────────── Polygon ─────────────
  {
    id: "eip155:137",
    family: "evm",
    group: "polygon",
    name: "Polygon PoS",
    shortName: "Polygon",
    chainId: 137,
    isTestnet: false,
    nativeSymbol: "POL",
    nativeName: "POL",
    nativeDecimals: NATIVE_DECIMALS,
    nativeCoingeckoId: "polygon-ecosystem-token",
    explorerUrl: "https://polygonscan.com",
    color: "#8247E5",
    viemChain: polygon,
    publicRpcUrls: ["https://polygon-bor-rpc.publicnode.com", "https://polygon.drpc.org"],
    alchemySlug: "polygon-mainnet",
    blockscoutUrl: "https://polygon.blockscout.com",
    swapSupported: true,
    tokens: [
      { symbol: "USDC", name: "USD Coin", decimals: 6, address: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", coingeckoId: "usd-coin" },
      { symbol: "USDT", name: "Tether USD", decimals: 6, address: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F", coingeckoId: "tether" },
    ],
  },
  {
    id: "eip155:80002",
    family: "evm",
    group: "polygon",
    name: "Polygon Amoy",
    shortName: "Amoy",
    chainId: 80002,
    isTestnet: true,
    nativeSymbol: "POL",
    nativeName: "Amoy POL",
    nativeDecimals: NATIVE_DECIMALS,
    nativeCoingeckoId: "polygon-ecosystem-token",
    explorerUrl: "https://amoy.polygonscan.com",
    color: "#8247E5",
    faucet: "https://faucet.polygon.technology",
    viemChain: polygonAmoy,
    publicRpcUrls: ["https://rpc-amoy.polygon.technology", "https://polygon-amoy-bor-rpc.publicnode.com"],
    alchemySlug: "polygon-amoy",
    swapSupported: false,
    tokens: [
      { symbol: "USDC", name: "USD Coin (testnet)", decimals: 6, address: "0x41E94Eb019C0762f9Bfcf9Fb1E58725BfB0e7582", coingeckoId: "usd-coin", faucet: "https://faucet.circle.com" },
    ],
  },
  // ───────────── BNB Smart Chain ─────────────
  {
    id: "eip155:56",
    family: "evm",
    group: "bsc",
    name: "BNB Smart Chain",
    shortName: "BNB Chain",
    chainId: 56,
    isTestnet: false,
    nativeSymbol: "BNB",
    nativeName: "BNB",
    nativeDecimals: NATIVE_DECIMALS,
    nativeCoingeckoId: "binancecoin",
    explorerUrl: "https://bscscan.com",
    color: "#F0B90B",
    viemChain: bsc,
    publicRpcUrls: ["https://bsc-rpc.publicnode.com", "https://bsc-dataseed.bnbchain.org"],
    alchemySlug: "bnb-mainnet",
    swapSupported: true,
    tokens: [
      // Note: BSC-pegged USDC/USDT use 18 decimals.
      { symbol: "USDC", name: "USD Coin (BSC)", decimals: 18, address: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", coingeckoId: "usd-coin" },
      { symbol: "USDT", name: "Tether USD (BSC)", decimals: 18, address: "0x55d398326f99059fF775485246999027B3197955", coingeckoId: "tether" },
    ],
  },
  {
    id: "eip155:97",
    family: "evm",
    group: "bsc",
    name: "BNB Smart Chain Testnet",
    shortName: "BSC Testnet",
    chainId: 97,
    isTestnet: true,
    nativeSymbol: "tBNB",
    nativeName: "Test BNB",
    nativeDecimals: NATIVE_DECIMALS,
    nativeCoingeckoId: "binancecoin",
    explorerUrl: "https://testnet.bscscan.com",
    color: "#F0B90B",
    faucet: "https://www.bnbchain.org/en/testnet-faucet",
    viemChain: bscTestnet,
    publicRpcUrls: ["https://bsc-testnet-rpc.publicnode.com", "https://data-seed-prebsc-1-s1.bnbchain.org:8545"],
    alchemySlug: "bnb-testnet",
    swapSupported: false,
    tokens: [],
  },
];

/**
 * Local development chain (Anvil/Hardhat). Only registered when
 * NEXT_PUBLIC_ENABLE_LOCAL_CHAIN=true. Used by integration tests.
 */
export const LOCAL_NETWORK: EvmNetwork = {
  id: "eip155:31337",
  family: "evm",
  group: "local",
  name: "Local Anvil",
  shortName: "Anvil",
  chainId: 31337,
  isTestnet: true,
  isLocal: true,
  nativeSymbol: "ETH",
  nativeName: "Local Ether",
  nativeDecimals: NATIVE_DECIMALS,
  nativeCoingeckoId: "ethereum",
  explorerUrl: "",
  color: "#71717A",
  viemChain: anvil,
  publicRpcUrls: ["http://127.0.0.1:8545"],
  swapSupported: false,
  tokens: [],
};

export const BTC_NETWORKS: BtcNetwork[] = [
  {
    id: "bip122:mainnet",
    family: "btc",
    group: "bitcoin",
    name: "Bitcoin",
    shortName: "Bitcoin",
    isTestnet: false,
    btcNetwork: "mainnet",
    coinType: 0,
    bech32: "bc",
    nativeSymbol: "BTC",
    nativeName: "Bitcoin",
    nativeDecimals: 8,
    nativeCoingeckoId: "bitcoin",
    explorerUrl: "https://mempool.space",
    color: "#F7931A",
  },
  {
    id: "bip122:testnet",
    family: "btc",
    group: "bitcoin",
    name: "Bitcoin Testnet4",
    shortName: "BTC Testnet4",
    isTestnet: true,
    btcNetwork: "testnet",
    coinType: 1,
    bech32: "tb",
    nativeSymbol: "tBTC",
    nativeName: "Testnet Bitcoin",
    nativeDecimals: 8,
    nativeCoingeckoId: "bitcoin",
    explorerUrl: "https://mempool.space/testnet4",
    color: "#F7931A",
    faucet: "https://mempool.space/testnet4/faucet",
  },
];

export function localChainEnabled(): boolean {
  return process.env.NEXT_PUBLIC_ENABLE_LOCAL_CHAIN === "true";
}

export function allEvmNetworks(): EvmNetwork[] {
  return localChainEnabled() ? [...EVM_NETWORKS, LOCAL_NETWORK] : EVM_NETWORKS;
}

export function allNetworks(): Network[] {
  return [...allEvmNetworks(), ...BTC_NETWORKS];
}

export function getNetwork(id: string): Network | undefined {
  return allNetworks().find((n) => n.id === id);
}

export function getEvmNetworkByChainId(chainId: number): EvmNetwork | undefined {
  return allEvmNetworks().find((n) => n.chainId === chainId);
}

export function networksForMode(testnet: boolean): Network[] {
  return allNetworks().filter((n) => n.isTestnet === testnet);
}

export function explorerTxUrl(network: Network, hash: string): string | null {
  if (!network.explorerUrl) return null;
  return `${network.explorerUrl}/tx/${hash}`;
}

export function explorerAddressUrl(network: Network, address: string): string | null {
  if (!network.explorerUrl) return null;
  return `${network.explorerUrl}/address/${address}`;
}

/** Stable asset id: "<networkId>/native" or "<networkId>/erc20:<lowercased address>". */
export function assetId(networkId: string, tokenAddress?: string): string {
  return tokenAddress ? `${networkId}/erc20:${tokenAddress.toLowerCase()}` : `${networkId}/native`;
}

export function parseAssetId(id: string): { networkId: string; tokenAddress?: `0x${string}` } {
  const [networkId, asset] = id.split("/");
  if (asset?.startsWith("erc20:")) return { networkId, tokenAddress: asset.slice(6) as `0x${string}` };
  return { networkId };
}
