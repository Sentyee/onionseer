# ADR 0001 — Modular monolith backend

- **Status:** Accepted
- **Context:** the domain has many related modules (inventory, shopping, nutrition, receipts, prices, statistics) sharing users and households.
- **Decision:** one Spring Boot application with a package per module (`api`, `domain`, `service`, `repository`, `mapper`, plus `client` when needed), with no microservices.
- **Consequences:** simple deployment and transactions; cross-module access goes through services or module-owned ports. Layer and module boundaries are enforced by ArchUnit.
