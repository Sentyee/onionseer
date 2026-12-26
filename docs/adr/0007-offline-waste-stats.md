# ADR 0007 — Offline-first waste statistics with estimated value

- **Status:** Accepted
- **Context:** users need consumed vs. discarded insight without a network connection and without adding new synchronized tables; many products have no confirmed price.
- **Decision:** statistics are calculated in pure domain code from existing `CONSUME`/`DISCARD` movements, batches/products (including soft-deleted rows), catalog and the household's own price observations with `observed_on <= to`. Value is estimated from the latest applicable observation; prepared dishes and movements without a price are counted separately, and quantities are always shown. The app calculates from SQLite (`/stats`); the backend exposes `GET /households/{hid}/stats/waste` with identical rules (`WasteStatsCalculator`), its own ports and an ArchUnit isolation rule.
- **Consequences:** no table or migration; parity between Java and TypeScript is protected by tests. Displayed value is explicitly presented as an estimate, not exact accounting. Default period is the household's current natural month (maximum 366 days) in its timezone.
