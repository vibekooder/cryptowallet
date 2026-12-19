# Vault — non-custodial crypto wallet (web)

Vault is a self-custody wallet for Ethereum, Base, Arbitrum, Optimism, Polygon, BNB Smart Chain and Bitcoin.
Keys are generated, encrypted and used **only in the browser**. The server never sees recovery phrases,
private keys or passwords.

> **Status:** working beta, not independently audited. Testnet mode is on by default. Do not hold significant
> funds in it until an external security review is done. See [`docs/IMPLEMENTATION_REPORT.md`](docs/IMPLEMENTATION_REPORT.md).

## Quick start (development)

```bash
cp .env.example .env              # fill in what you have; everything is optional
docker compose up -d db redis     # or use your own Postgres/Redis (both optional)
npm install                       # also runs `prisma generate`
npx prisma migrate deploy         # only if DATABASE_URL is set
npm run dev                       # http://localhost:3000
```

Production-like stack: `docker compose up --build` (app + Postgres + Redis + one-off migration job).

### Testing

```bash
curl -L https://foundry.paradigm.xyz | bash && foundryup   # installs anvil (local EVM chain)
npm test                    # 65 unit + integration tests; starts Anvil automatically
npm run typecheck && npm run lint
# Browser end-to-end (needs a running app with NEXT_PUBLIC_ENABLE_LOCAL_CHAIN=true and Anvil on :8545):
npm run build && npm start & node e2e/wallet-flow.mjs
```

Integration tests sign and broadcast **real transactions on a local Anvil chain** (native and ERC-20 transfers,
insufficient funds, nonce replay, status tracking). Nothing is mocked except third-party HTTP APIs in failure tests.

## Architecture

```
Browser (all key material lives here)                 Server (Next.js route handlers, no keys)
┌───────────────────────────────────────────┐        ┌───────────────────────────────────────────┐
│ UI (App Router, React 19, Tailwind 4)     │        │ /api/rpc/:chainId   JSON-RPC proxy         │
│ Keyring (memory only while unlocked)      │  JSON  │   method allow-list, failover, rate limit  │
│  ├ BIP39 phrase  (@scure/bip39)           │ ─────▶ │ /api/btc/:net/*     Esplora proxy          │
│  ├ BIP32/44 EVM  m/44'/60'/0'/0/i         │        │ /api/history        Etherscan V2/Blockscout│
│  ├ BIP84 BTC     m/84'/{0|1}'/0'/0/i      │        │ /api/prices         CoinGecko (cached)     │
│  └ local signing (viem, @scure/btc-signer)│        │ /api/swap/*         0x Swap API v2         │
│ Vault: AES-256-GCM, PBKDF2 600k → IndexedDB│       │ /api/auth/*         Sign-In with Ethereum  │
│ WalletConnect (Reown WalletKit)           │        │ /api/me/*           public metadata sync   │
└───────────────────────────────────────────┘        └──────────┬────────────────────────────────┘
                                                                 │ Prisma 7 → PostgreSQL, ioredis → Redis
```

- **Signing is local.** The server only ever receives *signed* raw transactions to relay.
- **Strict CSP.** Per-request nonce, `strict-dynamic`; `connect-src` is limited to this origin plus the
  WalletConnect relay, so injected script could not exfiltrate to arbitrary hosts. All chain/market traffic is proxied.
- **Backend is optional.** Without Postgres the wallet works fully; the DB only stores public addresses,
  labels, preferences, tracked tx hashes, sessions and security events.

### Source layout

| Path | Purpose |
|---|---|
| `src/lib/chains/registry.ts` | Networks, tokens, explorers, RPC defaults. **Add an EVM chain here.** |
| `src/lib/wallet/*` | Mnemonics, derivation, vault crypto, IndexedDB storage, keyring |
| `src/lib/evm/*` | Balances, transfers (build/estimate/sign/broadcast/track), validation, risk analysis |
| `src/lib/btc/*` | Esplora client, address validation, PSBT build + local signing |
| `src/lib/walletconnect/service.ts` | WalletKit session + request handling |
| `src/lib/server/*` | Env, RPC proxy, history, prices, swaps, sessions, rate limiting, redacting logger |
| `src/app/(wallet)/*` | Authenticated wallet pages (require an unlocked vault) |
| `src/proxy.ts` | Per-request Content Security Policy |
| `prisma/schema.prisma` | Database schema (no secret columns, enforced by a test) |
| `tests/`, `e2e/` | Vitest suites and the Playwright browser flow |

### Adding an EVM network

1. Add an entry (mainnet and testnet) to `EVM_NETWORKS` in `src/lib/chains/registry.ts` with a viem chain,
   explorer, public RPC URLs and optional Alchemy slug / Blockscout URL / tokens.
2. Run `npm test` — the registry consistency test checks chain ids, checksums and testnet pairing.

## Configuration

All variables are documented in [`.env.example`](.env.example). Summary:

| Variable | Needed for | Without it |
|---|---|---|
| `ALCHEMY_API_KEY` / `RPC_URL_<id>` | Reliable RPC | Public endpoints (rate limited) |
| `ETHERSCAN_API_KEY` | History on BNB Chain, Polygon Amoy; better limits elsewhere | Blockscout where available |
| `COINGECKO_API_KEY` | Reliable prices | Public API, low limits |
| `ZEROX_API_KEY` | Swaps (mainnets) | Swap page shows "unavailable" |
| `NEXT_PUBLIC_REOWN_PROJECT_ID` | WalletConnect | dApp page shows "not configured" |
| `DATABASE_URL` | Account sync | Wallet works; sync shows "not configured" |
| `REDIS_URL` | Shared rate limits/cache | In-memory per instance |
| `SESSION_SECRET` | Required in production | — |

## Security notes

- Browser storage, even encrypted, is **not equivalent to a hardware wallet**. Malware or malicious extensions on
  an unlocked device can read keys from memory.
- A full page reload locks the wallet (decrypted keys exist only in memory).
- Unlock attempts are throttled locally (exponential back-off after 5 failures).
- `eth_sign` and `eth_signTransaction` are refused for dApps; approvals, `setApprovalForAll`, Permit/Permit2 and
  binary messages are flagged before signing. Swaps approve the exact amount, never unlimited.
- Swap quotes are rejected unless the target is 0x's AllowanceHolder contract.
- Server logs pass through a redacting logger; API bodies are schema-validated with unknown fields rejected.
