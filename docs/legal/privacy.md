# Privacy Policy

> DRAFT for legal review. Not legal advice. Fill in the bracketed operator details and have qualified counsel review this document before offering the service to the public.

_Last updated: 19 December 2026_

## Who we are

Owlet is self-custody wallet software operated by [Legal entity name], [registered address], [company registration number] ("we"). Contact: [privacy contact email]. If required, our Data Protection Officer can be reached at [DPO contact].

## The short version

- Your recovery phrase and private keys are generated, encrypted and used **only in your browser**. We never receive them and cannot recover them.
- The wallet works without an account. If you choose to sign in, we store public information only: wallet addresses, labels and preferences.
- Paid plans are billed by Stripe. We never see your full card number.

## Data we process

| Category | Examples | When | Legal basis (GDPR Art. 6) |
|---|---|---|---|
| Technical request data | IP address (hashed for rate limiting), user agent, request time | Every request to our servers | Legitimate interest: security and abuse prevention |
| Blockchain lookups | Public addresses and transaction hashes sent to our RPC, price and history proxies | When you view balances or history | Performance of contract |
| Optional account data | Sign-in address, wallet labels, public addresses, derivation paths, preferences, tracked transaction hashes | Only if you sign in and sync | Performance of contract |
| Billing data | Stripe customer id, subscription status, plan, period end | Only if you subscribe | Performance of contract; legal obligations (accounting) |
| Security events | Sign-in, sign-out, failed sign-in, revoked sessions | If you sign in | Legitimate interest: account security |

Data stored only on your device (encrypted vault, watchlist, tracked wallets, portfolio snapshots, settings) is not sent to us.

## Data we never collect

Recovery phrases, private keys, vault passwords, or any encrypted key material. Our database schema is tested to contain no such fields.

## Third parties (processors and independent services)

- **Blockchain infrastructure**: RPC providers (e.g. Alchemy, public endpoints), indexers (Blockscout, Etherscan), mempool.space — receive public addresses and transaction data.
- **Market and security data**: CoinGecko (token ids), GoPlus Security (contract addresses, website domains you check).
- **Swaps**: 0x (token amounts, your public address) when you request a quote.
- **WalletConnect / Reown**: relay of encrypted session messages with dApps you connect to.
- **Stripe**: payment processing for subscriptions.
- **Hosting**: [hosting provider, region].

Public blockchains are public: transactions you broadcast are permanently visible to anyone and cannot be deleted by us.

## International transfers

Some providers are located outside the EEA. Where required we rely on adequacy decisions or Standard Contractual Clauses. [List per provider.]

## Retention

- Rate-limit and cache entries: minutes to 24 hours.
- Account data: until you delete your account, then deleted within 30 days.
- Security events: 12 months.
- Billing records: as required by accounting law (typically [7–10] years).

## Your rights

Access, rectification, erasure, restriction, portability, objection, and complaint to a supervisory authority (in Estonia: Andmekaitse Inspektsioon). Contact [privacy contact email]. We may need you to sign a message with your address to verify ownership.

## Cookies

See the [Cookie Policy](/legal/cookies).

## Changes

We will announce material changes in the app before they take effect.
