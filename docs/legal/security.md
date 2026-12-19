# Security Practices

> Public summary. Keep it accurate as the system changes.

## Key management

- Recovery phrases are generated with the browser's cryptographically secure random generator (BIP39), and keys are derived locally (BIP32/BIP44 for EVM, BIP84 for Bitcoin).
- The vault is encrypted with AES-256-GCM using a key derived from your password with PBKDF2-SHA256 (600,000 iterations) and stored in IndexedDB.
- Keys are decrypted only in memory while unlocked and are wiped on lock, auto-lock or reload.
- Transactions and messages are signed locally. Private keys and recovery phrases are never transmitted.
- Browser storage is **not** a secure element. Malware or malicious extensions on your device can compromise any browser wallet.

## Application security

- Strict nonce-based Content Security Policy, no framing, HSTS, no-referrer, nosniff.
- All blockchain, market and security data is proxied through our API with allow-lists, input validation (zod) and rate limits.
- Dangerous RPC methods (e.g. `eth_sign`) are refused. Transactions show decoded risk findings before you sign.
- Optional sessions use opaque random tokens stored hashed; cookies are httpOnly and SameSite=Strict; state-changing requests require a same-origin Origin header.
- Billing state changes only through signature-verified Stripe webhooks.
- Logs redact anything that looks like a key, phrase or secret.
- Dependencies are audited (`npm audit`) in CI.

## Reporting a vulnerability

Email [security contact email] with details. Please do not test against other users' wallets or funds. We aim to acknowledge reports within 72 hours.
