# ADR 0003 — Caducidad calculada en el cliente

- **Estado:** aceptado (Fase 0)
- **Contexto:** la fecha de caducidad depende de reglas por alimento y de acciones como congelar o descongelar, y la app debe funcionar sin red.
- **Decisión:** el módulo de caducidad vive en TypeScript puro dentro de `mobile/src/features/inventory/domain/expiry/` (y, en general, `features/*/domain`); el servidor guarda y valida el resultado.
- **Consecuencias:** tests exhaustivos sin frameworks nativos; el mismo cálculo se aplica offline y online.
