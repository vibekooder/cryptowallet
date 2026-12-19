# Incident Response Plan

> DRAFT internal procedure. Assign named owners before launch.

## Severity levels

- **SEV-1**: possible key exposure, malicious code shipped to users, compromised build or hosting, or signing flow manipulated.
- **SEV-2**: data breach of account metadata, billing system compromise, outage of transaction broadcasting.
- **SEV-3**: degraded third-party data (prices, history), non-sensitive bugs.

## Roles

Incident lead: [name]. Engineering: [name]. Communications: [name]. Legal/DPO: [name].

## Procedure

1. **Detect and triage** (within 1 hour for SEV-1): confirm, assign severity, open an incident channel and log.
2. **Contain**: for suspected malicious code, immediately roll back to the last known-good build, rotate deploy credentials, and enable a maintenance banner telling users not to sign transactions. Revoke server secrets (Stripe, RPC, session secret) if exposed.
3. **Notify users**: for SEV-1, publish an in-app and website notice within 4 hours with clear actions (e.g. move funds to a new wallet created on a clean device).
4. **Regulatory notification**: personal-data breaches are reported to the supervisory authority within 72 hours where required (GDPR Art. 33), and to affected users without undue delay where high risk (Art. 34). Assess any MiCA or NIS2 reporting duties with counsel.
5. **Eradicate and recover**: fix the root cause, review dependencies and supply chain, redeploy from a clean pipeline.
6. **Post-mortem** within 5 business days: timeline, root cause, actions, owners.

## Preparedness

- Keep the last known-good build reproducible and deployable.
- Pin and audit dependencies; review lockfile changes.
- Test this plan at least twice a year.
