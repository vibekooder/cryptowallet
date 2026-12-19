# Regulatory Notes (EU MiCA)

> DRAFT for legal review. This is an engineering summary of open questions, not a legal opinion.

## Starting position

Owlet is designed as **non-custodial software**: users hold their own keys, we never control their crypto-assets, and transactions are signed on the user's device. Pure self-hosted wallet software is generally outside the MiCA definition of "custody and administration of crypto-assets on behalf of clients". However, **non-custodial status does not automatically exempt every feature**.

## Features that need a specific assessment

| Feature | Question for counsel |
|---|---|
| Swaps via 0x with a configurable platform fee | Could charging a fee on swaps amount to "reception and transmission of orders" or "exchange of crypto-assets" services? Does fee configuration change the analysis? |
| Token discovery, trending lists, insights | Could this be viewed as "providing advice on crypto-assets" or marketing communications? Disclaimers and neutral presentation are implemented; confirm they are sufficient. |
| Premium subscriptions | Consumer law, digital-services VAT, and right of withdrawal. |
| WalletConnect dApp access | Responsibility for third-party dApps the user connects to. |
| Fiat on/off-ramps (not implemented) | Would require a licensed partner. |
| Travel rule (Regulation (EU) 2023/1113) | Applies to CASPs; confirm it does not apply to self-hosted software. |

## Controls already in place

- No custody, no pooled funds, no omnibus addresses.
- Fees are disclosed before signing; quotes are labelled as estimates.
- No "safe" labels: risk signals are clearly marked as heuristics.
- Testnet mode on by default during development.

## Before launch

1. Obtain a written legal opinion on the services above in each target market.
2. If any feature requires authorization, either remove it, partner with an authorized CASP, or apply for authorization.
3. Review marketing copy for MiCA Art. 7/66 fair, clear and not misleading requirements.
