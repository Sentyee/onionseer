# ADR 0002 — Sincronización por deltas, sin WebSockets

- **Estado:** aceptado (Fase 0)
- **Contexto:** la app es offline-first y debe sincronizar varios móviles con consumo de batería/datos contenido.
- **Decisión:** pull/push de cambios usando `updated_at` y `deleted_at`; un aviso silencioso FCM dispara el pull en los demás móviles.
- **Consecuencias:** no hay conexión persistente; el servidor es la única fuente de `updated_at` y gana la última modificación recibida.
