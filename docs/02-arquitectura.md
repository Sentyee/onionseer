# Arquitectura y stack

## Stack detallado
- **Backend:** Java 21, Spring Boot 4.1.4 (migrado desde 3.5.16 en el tramo 9a de la Fase 9), Spring Security 7 + JWT (JJWT 0.13.0), Jackson 3, Spring Data JPA, PostgreSQL 16, Flyway, MapStruct, Caffeine (caché en memoria de códigos de barras desde 5a), springdoc-openapi 3.2.0 (Swagger; deshabilitado en `prod`). Perfil `prod` con validación fail-fast de secretos y configuración.
- **App móvil:** React Native con Expo SDK 58 (managed workflow + development build) y TypeScript estricto. React Native Paper (Material 3), Expo Router, TanStack Query (datos del servidor), Zustand (estado local), expo-sqlite + Drizzle ORM (base local, fuente de verdad offline), expo-notifications (FCM), expo-camera (escáner de códigos de barras, Fase 5b), expo-image-picker y rn-mlkit-ocr / Google ML Kit Text Recognition con modelo latín empaquetado (OCR local de tickets, Fase 7a), expo-secure-store (tokens), i18next (es/en). `expo-background-task` no está instalada todavía.
- **Builds:** EAS Build en la nube (APK para pruebas, AAB para publicar). Sin Expo Go (no incluye código nativo). Las notificaciones push y demás librerías nativas requieren un development build propio. EAS tiene cola y cuota mensual limitada: compilar un development build nuevo solo al añadir una librería con código nativo o cambiar la configuración nativa, no en cada cambio.
- **Notificaciones:** Firebase Cloud Messaging (servidor con Firebase Admin SDK tras `PushSender`; app con `expo-notifications`).
- **Infra local:** Docker Compose (backend + PostgreSQL). CI: GitHub Actions (`backend.yml` y `mobile.yml`).
- **Plataforma:** solo Android. **Autenticación:** email y contraseña (BCrypt), sin login social.
- **Servicios externos** (siempre tras una interfaz propia): Open Food Facts (Fase 5: `BarcodeProductProvider` en `catalog/client`, implementación `OpenFoodFactsBarcodeProvider` sobre API v3 con `User-Agent` configurable, timeouts y caché Caffeine) y FCM (interfaz `PushSender` con implementación Firebase y `NoopPushSender` para tests y desarrollo local sin credenciales). No hay proveedor externo de recetas: la Fase 6 (dieta equilibrada) usa solo datos propios.

## Estructura del repositorio (monorepo)
```
onionseer/
├── backend/            # Spring Boot
├── mobile/             # Expo + TypeScript
├── docs/               # Documentación y ADRs
│   └── adr/            # ADRs 0001–0004
├── docker-compose.yml
├── .github/workflows/  # backend.yml y mobile.yml
├── AGENTS.md
└── README.md
```

## Backend: monolito modular
Paquete base `io.github.sentyee.despensa`. Un paquete por módulo: implementados `auth`, `users`, `households`, `catalog`, `inventory`, `shopping`, `notifications`, `sync`, `nutrition`, `receipts`, `prices` y `common` (config, error, security, i18n); reservado para fases posteriores `stats` (el paquete `recipes` se retiró del plan al descartar proveedores externos de recetas).

Cada módulo se organiza en:
```
api/         # Controladores REST y DTOs (records de Java)
domain/      # Entidades JPA, enums y reglas de negocio
service/     # Casos de uso (lógica y transacciones)
repository/  # Interfaces Spring Data JPA
mapper/      # Entidad <-> DTO (MapStruct)
client/      # Solo si usa servicios externos: interfaz propia + implementación
```
- Servicios externos: p. ej. `BarcodeProductProvider` (interfaz) y `OpenFoodFactsBarcodeProvider` (implementación), o `PushSender` con `FirebasePushSender`/`NoopPushSender`. El resto del código solo conoce la interfaz.
- Tickets: interfaz `ReceiptParser` con una implementación por cadena y un `GenericParser` de respaldo; un selector elige según el texto.
- Reglas de dependencia (comprobadas con ArchUnit): `api` -> `service`, nunca al revés; `domain` sin dependencias de Spring; un módulo no usa los repositorios de otro, solo sus servicios. `nutrition` accede al inventario mediante `NutritionLedgerPort` (movimientos de la semana y stock activo), implementado por `InventoryNutritionLedgerAdapter` en `inventory`, y al catálogo por `CatalogService`; el motor de equilibrio y el de sugerencias son dominio Java puro (`NutritionBalanceCalculator`/`NutritionCalendar` y `DietSuggestionCalculator`). `receipts` accede al inventario mediante `ReceiptInventoryPort`, implementado por `ReceiptInventoryAdapter`/`inventory` (productos y lotes con UUID de cliente y movimiento `ADD` idempotente), y registra precios con `PriceObservationService` de `prices`; ambos módulos quedan aislados de los repositorios ajenos (`prices` ni siquiera depende de `receipts`).
- Recursos: `db/migration` (Flyway; el seed del catálogo y las reglas de vida útil vive en `V5__catalog_and_shelf_life.sql`), `messages_es/en.properties`.
- Fechas de auditoría y caducidad: `DatabaseClock` (`clock_timestamp()` de PostgreSQL) fija `updated_at`/`created_at` y los timestamps de acciones; el bloqueo de la fila del hogar serializa las escrituras para el cursor de sync.

## App móvil
Proyecto Expo único en `mobile/`, con rutas finas en `app/` (expo-router) y código por funcionalidad y capa en `src/`:
```
mobile/src/
├── core/        # database (Drizzle), network, i18n, ui
├── features/
│   ├── auth/{data,domain,ui}
│   ├── household/{data,domain,ui}
│   ├── catalog/{data,domain,ui}
│   ├── inventory/
│   │   ├── ui/       # Pantallas y hooks de estado
│   │   ├── domain/   # Modelos, casos de uso y expiry/ (TypeScript puro)
│   │   └── data/     # Repositorio SQLite y sync/ (cliente, motor, scheduler)
│   ├── notifications/{data,domain,ui}
│   ├── receipts/{data,domain,ui}  # OCR local, borradores, revisión y confirmación offline-first
│   ├── prices/{data,domain,ui}      # Dominio puro, lectura SQLite y pantallas de precios
│   └── shopping/{data,domain,ui}
└── services.ts  # Raíz de composición (une core y features)
```
- Las pantallas leen solo de SQLite local; la sincronización escribe en SQLite y la UI se actualiza desde ahí.
- Una acción del usuario (p. ej. congelar) la ejecuta un caso de uso: calcula la caducidad con las reglas locales, guarda en SQLite y marca el cambio como pendiente de sincronizar.
- La lógica de caducidad vive en `features/inventory/domain/expiry/` como TypeScript puro, sin dependencias de React ni Expo.
- El motor de sync vive en `features/inventory/data/sync/`; la lista de la compra comparte transacciones SQLite con inventario mediante `AppStore`/`runInTransaction`.
- Textos en recursos de i18next (es/en), nunca escritos en el código.
- Las estadísticas de desperdicio quedan para fases posteriores; el dominio, la lectura y las pantallas de precios viven en `features/prices` (`domain/types.ts`, `domain/normalization.ts`, `domain/calendar.ts`, `domain/insights.ts`, `domain/format.ts`, `data/pricesLocalRepository.ts`, `ui/usePricesData.ts`, `ui/PricesScreen.tsx` y `ui/PriceDetailScreen.tsx`): cálculo puro offline desde tickets `CONFIRMED` (con `BigInt`/`HALF_UP`, productos borrados lógicamente y resolución de grupo catálogo → producto → `SIN_CLASIFICAR`) con paridad con el backend, lectura SQLite de solo lectura y refresco de la caché de tickets con `ReceiptService.refreshCache` sin pintar nunca desde la red; rutas `/prices` y `/prices/[productId]`. El análisis de dieta vive en `features/nutrition` (dominio puro semanal en `domain/nutritionCalendar.ts` y `domain/nutritionBalance.ts`, detalle y avisos locales en `domain/nutritionHistory.ts`, `domain/nutritionWarnings.ts` y `domain/nutritionFormat.ts`, sugerencias deterministas en `domain/dietSuggestions.ts`, lectura SQLite —incluidos catálogo y lista de la compra— en `data/nutritionLocalRepository.ts`, caché local de la configuración en `app_settings`, servicio/suscripción en `data/nutritionTargetsService.ts` y UI en `ui/NutritionScreen.tsx` y `ui/useNutritionTargets.ts`); se calcula offline desde SQLite y se muestra en la cuarta pestaña Dieta, donde se añaden sugerencias a la lista (`features/shopping/domain/dietSuggestions.ts`, `source = DIET_SUGGESTION`). El escáner de códigos de barras vive en `features/scanner` (`domain/barcode.ts`, `data/barcodeApi.ts`, `ui/ScannerScreen.tsx`) y solo precarga el formulario de lote; el guardado sigue siendo local + sync. Los tickets viven en `features/receipts` (`domain/ocr.ts`, `data/receiptOcr.ts`, `ui/ReceiptScanScreen.tsx`, `ui/ReceiptListScreen.tsx`, `ui/ReceiptReviewScreen.tsx`): el OCR local nunca sube la imagen, los borradores se guardan en SQLite (`data/receiptRepository.ts`, Drizzle `0006`), la revisión valida y la confirmación ejecuta una transacción SQLite compartida con inventario (`data/receiptConfirmationStore.ts`/`domain/confirmation.ts`) que crea productos, lotes `INGREDIENTE`/`SEALED` y movimientos `ADD` con UUID de cliente, y encola el `POST /confirm` hasta que haya red.

## Sincronización offline-first
- Pull/push por deltas, sin WebSockets. Cada entidad sincronizada lleva `updated_at` y `deleted_at` (los movimientos son append-only); el cursor es opaco con tupla `(timestamp, entidad, id)`.
- La app hace pull/push al iniciar sesión o entrar/cambiar de hogar, volver a primer plano, recuperar red, con debounce tras cambios locales y con refresco manual. El catálogo global y las reglas se sincronizan aparte por REST con `since` incremental.
- El aviso FCM silencioso tras un cambio se descartó en la Fase 3: `expo-notifications` en Android no garantiza ejecutar código propio en segundo plano con la app cerrada y el pull explícito ya cubre la sincronización. Las notificaciones FCM se usan solo para avisos visibles de caducidad/resumen generados por el servidor.
- No hay subida en segundo plano (`expo-background-task` no está instalado); las notificaciones de caducidad las envía el servidor (job programado con la zona horaria del hogar), no el móvil.
- Conflictos: gana la última modificación según el orden de llegada al servidor.

## Seguridad
- Toda petición a `/households/{hid}/...` verifica la pertenencia al hogar; un recurso ajeno devuelve 404.
- Tokens en `expo-secure-store`, nunca en AsyncStorage.
- Contraseñas con BCrypt; refresh token rotatorio con detección de reuso; invitaciones de un solo uso con caducidad.
- Secretos fuera de git: `.env`, variables de entorno o secretos de EAS. `google-services.json` y `.env` están ignorados. En producción `JWT_SECRET`, `DB_PASSWORD` y las credenciales FCM (`FIREBASE_*`) deben venir del entorno; los valores por defecto de `application.yml`/`docker-compose.yml` son solo de desarrollo local. Desde el tramo 9a, `application-prod.yml` + `ProductionConfigValidator` hacen fallar el arranque en `prod` si faltan secretos reales (JWT, BD, FCM, `OPENFOODFACTS_USER_AGENT` y SMTP de recuperación), deshabilitan Swagger/OpenAPI y exponen solo `health` en actuator.
- Rate limiting en `/auth/*` y en llamadas a APIs externas: pendiente (no implementado; previsto para la Fase 9). La consulta a Open Food Facts se protege mientras tanto con caché en memoria (positiva y negativa), timeouts, `User-Agent` obligatorio y sin reintentos agresivos; en el despliegue de un solo backend es suficiente para el límite de OFF (≈15 lecturas/min por IP).
