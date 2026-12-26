# ADR 0003 — Expiry calculated on the client

- **Status:** Accepted
- **Context:** expiry depends on food/group rules and actions such as moving, opening or thawing, and the app must work offline.
- **Decision:** expiry calculation lives in pure TypeScript under `mobile/src/features/inventory/domain/expiry/` (and domain logic generally under `features/*/domain`). Shelf-life rules are synced to SQLite; the server stores the result and validates it is reasonable.
- **Consequences:** exhaustive unit tests without native frameworks; the same calculation runs offline and online. Missing rules or timestamps never invent a date — the user is asked for one.
