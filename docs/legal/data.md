# Data Collection Overview

> DRAFT. Technical inventory supporting the Privacy Policy.

| Data | Where stored | Sent to our servers? | Sent to third parties? |
|---|---|---|---|
| Recovery phrase, private keys | Encrypted vault in your browser | Never | Never |
| Vault password | Not stored | Never | Never |
| Public addresses | Your device; our DB only if you sync | Yes, for balance/history lookups (not stored unless you sync) | RPC providers, indexers |
| Transactions you sign | Broadcast to the blockchain | Via our RPC proxy | Blockchain network (public, permanent) |
| Watchlist, tracked wallets, snapshots | Your device | Token ids / addresses when fetching data | CoinGecko, RPC providers, indexers |
| Websites you check | Not stored | Yes | GoPlus Security |
| Contracts you inspect | Not stored | Yes | GoPlus Security |
| Account (if signed in) | PostgreSQL | Yes | No |
| Subscription | PostgreSQL (status only) | Yes | Stripe |
| IP address | Hashed in rate-limit keys and security events | Yes | Hosting provider |

No analytics or advertising SDKs are used.
