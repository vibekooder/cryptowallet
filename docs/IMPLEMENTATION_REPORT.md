# Implementation report

_Date: 2026-12-19 · Version 0.1 · Not independently security audited_

Legend: ✅ works and is verified by automated tests or a browser run · 🔑 works once an external key/service is configured · ⚠️ partial / limitation · ❌ not implemented

## How it was verified

| Check | Result |
|---|---|
| Unit + integration tests (`npm test`) | **66/66 pass**. EVM tests sign and broadcast real transactions on a local Anvil chain. |
| Browser end-to-end (`e2e/wallet-flow.mjs`, headless Chrome, production build) | **17/17 steps pass**: create → verify phrase → lock/unlock → import → live balance → receive/QR → address validation → send 1.5 ETH → confirmed in Activity → all other pages → mobile layout. **0 CSP violations.** |
| `tsc --noEmit`, ESLint (incl. React Compiler rules) | Clean |
| `next build` (standalone output) | Passes |
| `npm audit --omit=dev` | 0 vulnerabilities in production dependencies (one dev-only advisory in `solc`'s `tmp`, used only to compile the test token) |

**Live checks (2026-12-19), through the running app:** Ethereum Sepolia RPC (chain id, real balances), Blockscout
Sepolia history (99 real ETH + USDC transactions parsed), CoinGecko prices in USD/EUR with 24h change and price
history, and Bitcoin testnet4 via mempool.space (fee estimates, real address balance). The live run found and fixed
one bug: testnet4 fee estimates below 1 sat/vB, which are now raised to the 1 sat/vB relay minimum.

**Still not verified live:** RPC endpoints for Base/Arbitrum/OP Sepolia, Amoy and BSC testnet (hosts not allowed in
the build sandbox), a live testnet *send* (needs faucet funds), Bitcoin broadcast, 0x swaps and WalletConnect (need API keys).

## Features

### Wallet engine
| Feature | Status | Notes |
|---|---|---|
| Secure wallet generation (BIP39, 12/24 words) | ✅ | `@scure/bip39`, WebCrypto CSPRNG |
| Recovery phrase verification | ✅ | 3 random positions, 4 choices each; skip allowed but flagged "not backed up" until verified |
| BIP32/BIP44 EVM derivation | ✅ | `m/44'/60'/0'/0/i`, matches MetaMask/Hardhat vectors |
| Bitcoin (separate module) | ✅ | BIP84 native SegWit, `m/84'/0'|1'/0'/0/i`, verified against official BIP84 vectors; separate keys, addresses and signing |
| Import by phrase (+ optional BIP39 passphrase) | ✅ | |
| Import by private key | ✅ | EVM only (Bitcoin needs a phrase) |
| Multiple wallets / accounts / addresses | ✅ | Add accounts per phrase, rename, remove, switch |
| Encrypted local storage | ✅ | AES-256-GCM, PBKDF2-SHA256 600k, IndexedDB; non-extractable session key |
| Auto-lock, manual lock, brute-force throttling | ✅ | Keys wiped from memory on lock; reload also locks |
| Reveal phrase / export key / change password / reset device | ✅ | Password re-check required |

### Blockchain
| Feature | Status | Notes |
|---|---|---|
| Networks: Ethereum, Base, Arbitrum, Optimism, Polygon, BNB Chain (+ testnets) | ✅ (local) / ⚠️ (live) | Registry-driven; one entry adds a chain. Live RPC needs testing outside sandbox. |
| RPC provider abstraction | ✅ | Server proxy: allow-list, batching, failover across custom → Alchemy 🔑 → public endpoints, rate limits |
| Live native + ERC-20 balances | ✅ | Multicall where available |
| Send native / ERC-20 | ✅ | Address checks (checksum, BTC/EVM mix-ups, zero address, contract recipient), balance + fee checks, EIP-1559 / legacy fees, review, local signing, broadcast |
| Send Bitcoin | ✅ (signing) / ⚠️ (live) | UTXO selection, fee targets from Esplora, local signing; broadcast via proxy. Change returns to the same address (privacy trade-off). |
| Transaction status tracking | ✅ | Pending → confirmed/failed/dropped, toasts, balance refresh |
| Receive (address, QR, copy, network info) | ✅ | Network-specific warnings, faucet links on testnets |
| Transaction history | ✅ (local) / 🔑 | Blockscout keyless for Ethereum/Base/Arbitrum/Optimism/Polygon; **BNB Chain and Polygon Amoy need `ETHERSCAN_API_KEY`**; Bitcoin via Esplora; latest 50 per network |
| Custom ERC-20 tokens | ✅ | Metadata read on-chain; hide tokens |
| Custom RPC networks from the UI | ❌ | Deliberately disabled (would weaken CSP); operators add chains in the registry |
| ENS names | ❌ | Clear error message tells users to paste the 0x address |

### Portfolio
| Feature | Status | Notes |
|---|---|---|
| Total balance USD/EUR, 24h change, per-asset values | 🔑 | CoinGecko public API works with low limits; key recommended |
| Allocation, network overview, recent activity | ✅ | |
| Performance chart | ⚠️ | Current holdings × historical prices (labelled). True historical balances need an indexer. |
| Testnet values | ⚠️ by design | Shown as "reference only" using mainnet prices, clearly labelled |
| Estimated vs spendable | ✅ | Fiat marked as estimates; on-chain amounts are spendable; unconfirmed BTC shown separately |

### Web3
| Feature | Status | Notes |
|---|---|---|
| DEX swaps | 🔑 | 0x Swap API v2 (AllowanceHolder); quote/price, slippage, exact-amount approval, review, local signing. Mainnets only; disabled in testnet mode. Quote target address pinned. Not tested live. |
| WalletConnect v2 | 🔑 | Pair by URI, session approval, `personal_sign`, `eth_signTypedData(_v4)`, `eth_sendTransaction`, `wallet_switchEthereumChain`; Verify API scam flag; `eth_sign` refused. Needs `NEXT_PUBLIC_REOWN_PROJECT_ID`; not tested live. QR scanning by camera not implemented (paste link). |
| Malicious request protection | ✅ | Decodes approvals, unlimited approvals, setApprovalForAll, Permit/Permit2, chain mismatches, binary messages |

### Backend & security
| Feature | Status | Notes |
|---|---|---|
| PostgreSQL + Prisma schema (Users, Sessions, WalletMetadata, WalletAccounts, SupportedNetworks, Assets, Transactions, UserPreferences, SecurityEvents) | ✅ | No secret columns (enforced by test). `SupportedNetwork`/`Asset` tables exist but the app reads networks from the code registry. |
| Optional sign-in (SIWE) + metadata sync | ✅ (API) | Nonces single-use; session token hashed in DB; httpOnly SameSite=Strict cookie; session list + revoke |
| Rate limiting | ✅ | Redis fixed window, in-memory fallback |
| Input validation | ✅ | zod, strict objects (unknown fields rejected) |
| CSRF | ✅ | Origin + Sec-Fetch-Site checks + SameSite=Strict |
| XSS / CSP / headers | ✅ | Nonce CSP, `frame-ancestors 'none'`, HSTS, nosniff, COOP, no-referrer |
| No secret logging | ✅ | Redacting logger (tested) |
| Dependency checks | ✅ | `npm audit` in CI |
| Docker / deployment | ✅ | Multi-stage Dockerfile (non-root), compose with Postgres/Redis/migrations, healthcheck, GitHub Actions CI |

### Wallet intelligence (v0.2, 2026-12-19)
| Feature | Status | Notes |
|---|---|---|
| Token discovery (trending, popular, gainers, losers, search, token details) | ✅ live | CoinGecko; verified live through the running app. Gainers/losers limited to top 250 with ≥$1M volume. |
| Newly listed tokens | 🔑 | CoinGecko Pro key only; otherwise the tab says so. |
| Contract addresses per network + malicious-token check | ✅ / ⚠️ live | GoPlus token security (honeypot, taxes, owner powers, counterfeit, airdrop scam…). Never shows "safe": best verdict is "no known red flags". Unit-tested; provider host was blocked in the build sandbox, so not verified live. Mainnets only. |
| Watchlist | ✅ | Local; Free 10 tokens, Pro unlimited + 7D/30D + sparklines. |
| Public wallet tracking (EVM + Bitcoin) | ✅ | Watch-only, addresses only. Balances + history reuse the wallet engine. Free 2, Pro unlimited, Advanced combined dashboard. Verified in the browser e2e. |
| Security center: token approvals | ✅ | Decodes approve / increaseAllowance / setApprovalForAll from history, reads live allowance, flags unlimited, personal-address and provider-flagged spenders, **revoke with local signing**. Verified on Anvil (unit + browser). Coverage = last 50 txs per network. |
| Security alerts | ✅ | Unknown token airdrops, failed txs, first-time contract calls; Pro: address poisoning, unusually large transfers. Heuristic, labelled as such. |
| Phishing website check | ✅ / ⚠️ live | Local heuristics (look-alike brands, punycode, IPs, bait words, secret-asking paths) + GoPlus phishing list when reachable. |
| Portfolio analytics | ✅ | 24H/7D free; 30D/90D/1Y, insights (concentration, stablecoins, networks, gainers/losers) on Pro; risk indicators + unusual balance changes on Advanced. |
| Recorded portfolio history | ✅ | Real hourly snapshots on this device from first use; nothing back-filled. |
| CSV reports | ✅ | Holdings and activity (Advanced); formula-injection safe. |
| Subscriptions (Stripe Checkout, Portal, webhooks) + entitlements | ✅ code / 🔑 | Signature-verified, idempotent webhooks; tested in memory and against real Postgres. **Not run against Stripe yet: needs test keys.** Live keys refused outside production. |
| Help page, legal drafts | ✅ | 8 drafts in docs/legal, rendered at /legal/*; need legal review. |

Verification for v0.2: 104/104 Vitest tests (incl. Anvil approval→revoke and Postgres billing), 25/25 browser steps on a
production build (0 CSP violations), tsc and ESLint clean, `next build` passes.

## Known limitations / next steps

1. **Live testnet smoke test** of every integration (RPC, history, prices, BTC testnet4, WalletConnect, 0x on mainnet with a tiny amount).
2. **Independent security audit** before any real-funds use. Browser key storage is not hardware-wallet grade.
3. Bitcoin: single address per account (no gap-limit scanning, change to same address), no RBF/fee bumping.
4. EVM: no speed-up/cancel for stuck transactions, no ENS, no NFT display.
5. Performance chart does not reflect historical balances (recorded snapshots start when the user first opens the app).
8. Premium gates for browser-computed features are UI-level; server-side gate exists for future premium APIs.
9. Approval scan covers approvals in the indexer's recent window only; a full scan needs an Approval-log indexer.
10. Tracked wallets and watchlist stay on the device (not yet synced to the account).
6. Account sync uploads metadata but does not yet restore it on a new device (restore is via recovery phrase).
7. Hardware wallet support (Ledger/Trezor), passkeys, and mobile/extension clients are future work; the
   `lib/` layer is framework-agnostic to make that possible.
