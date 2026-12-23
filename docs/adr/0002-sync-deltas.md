# ADR 0002 — Sincronización por deltas, sin WebSockets

- **Estado:** aceptado (Fase 0); actualizado en la Fase 3 (3c)
- **Contexto:** la app es offline-first y debe sincronizar varios móviles con consumo de batería/datos contenido.
- **Decisión:** pull/push de cambios usando `updated_at`, `deleted_at` y un cursor opaco; sin WebSockets. La app sincroniza al iniciar sesión o cambiar de hogar, volver a primer plano, recuperar red, con debounce tras cambios locales y con refresco manual. El aviso silencioso FCM tras cada cambio se descartó en 3c; FCM se usa solo para notificaciones visibles generadas por el servidor.
- **Consecuencias:** no hay conexión persistente; el servidor es la única fuente de `updated_at` y gana la última modificación recibida. Los cambios de otros dispositivos se ven en el siguiente pull explícito.
