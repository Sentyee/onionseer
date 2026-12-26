# ADR 0006 — Prices only from the household's confirmed receipts

- **Status:** Accepted
- **Context:** price comparison must be reliable, offline-first and independent of scraping or third-party price APIs.
- **Decision:** price observations are created only when a household's own receipt is `CONFIRMED`, one per line, normalized per base unit (`KG`, `L`, `UNIT`) using integer/`BigInt` arithmetic and `HALF_UP` to 4 decimals. The app computes monthly spending, store comparison and history in pure TypeScript from SQLite; the backend mirrors the rules (`PriceInsightsCalculator`) for API parity. Monthly spending is the sum of confirmed line totals, not the receipt's printed total.
- **Consequences:** deterministic and private insights, but only for products with confirmed receipts. Drafts, pending/rejected receipts and other households never affect results. Soft-deleted products retain their history and group resolution is catalog → product → `SIN_CLASIFICAR`.
