# Architecture

## Stack

- **Backend:** Java 21, Spring Boot 4.1.4, Spring Security 7 + JWT (JJWT 0.13.0), Jackson 3, Spring Data JPA/Hibernate 7, PostgreSQL 16, Flyway, MapStruct, Caffeine caches, `spring-boot-starter-mail` and springdoc-openapi 3.2.0 (Swagger UI is disabled in `prod`). Testcontainers 2.0.5, ArchUnit and Spotless are used for verification.
- **Mobile app:** React Native + Expo SDK 58 with TypeScript in strict mode, React Native Paper (Material 3), Expo Router, TanStack Query, Zustand, expo-sqlite + Drizzle ORM, expo-notifications (FCM), expo-camera, expo-image-picker, `rn-mlkit-ocr` (Google ML Kit Text Recognition v2, bundled Latin model), expo-secure-store, i18next and `expo-build-properties`. `expo-background-task` is not installed.
- **Infrastructure:** Docker Compose (PostgreSQL 16, backend, Mailpit), EAS Build in the cloud (`development`, `preview`, `production` profiles), GitHub Actions CI and Firebase Cloud Messaging.

## Repository layout

```text
onionseer/
├── backend/                 # Spring Boot modular monolith (Maven)
├── mobile/                  # Expo app + TypeScript sources
├── docs/                    # Project documentation and ADRs
│   ├── adr/                 # ADRs 0001–0008
│   └── screenshots/         # Light/dark emulator screenshots
├── docker-compose.yml       # Local PostgreSQL + Mailpit + backend
├── .env.example             # Development environment template
├── .github/workflows/       # backend.yml and mobile.yml
├── AGENTS.md                # Contributor guide and invariants
└── README.md
```

## Backend: modular monolith

Package root: `io.github.sentyee.despensa`. Each module is organized into `api` (controllers and request/response records), `domain` (JPA entities, enums and pure domain logic), `service` (use cases and transactions), `repository` (Spring Data JPA repositories), `mapper` (MapStruct) and optionally `client` (external integrations behind project-owned interfaces).

Implemented modules:

`auth`, `users`, `households`, `catalog`, `inventory`, `shopping`, `notifications`, `nutrition`, `receipts`, `prices`, `stats` and `common` (config, errors, security, i18n).

### Dependency rules (enforced with ArchUnit)

- `api` may depend on `service`, never the reverse.
- `domain` has no Spring dependencies.
- A module never accesses another module's repositories; cross-module needs go through services or module-owned ports:
  - `nutrition` reads inventory movements/stock through `NutritionLedgerPort` (implemented by `InventoryNutritionLedgerAdapter` in `inventory`) and the catalog through `CatalogService`.
  - `receipts` creates products/batches/movements through `ReceiptInventoryPort` (implemented by `ReceiptInventoryAdapter` in `inventory`) and registers price observations through `prices` (`PriceObservationService`).
  - `prices` reads products/groups through `PriceProductPort` (in `inventory`) and stores through `PriceStorePort` (in `receipts`); `prices` does not depend on `receipts`.
  - `stats` reads inventory and prices through `WasteInventoryPort` (implemented by `InventoryWasteAdapter`) and `WastePricePort` (implemented by `PriceWasteAdapter`).
- Pure calculators (`WasteStatsCalculator`, `PriceInsightsCalculator`, `PriceNormalizer`, `NutritionBalanceCalculator`, `NutritionCalendar`, `DietSuggestionCalculator`) hold business rules and are unit-tested without Spring.

### External integrations

- `BarcodeProductProvider` → `OpenFoodFactsBarcodeProvider` (API v3 with `RestClient`, configurable `User-Agent`, connect/read timeouts and no aggressive retries) plus `BarcodeCache` (Caffeine, positive/negative TTLs, errors are not cached). Category mapping to `food_group` and optional catalog-food matching are deterministic (`OffCategoryMapper`, `CatalogFoodMatcher`).
- `PushSender` → `FirebasePushSender` (Firebase Admin credentials from environment) or `NoopPushSender` outside `prod`/when unconfigured. Invalid FCM tokens returned by Firebase are removed.
- `PasswordResetSender` → `SmtpPasswordResetSender` (Spring Mail), `LoggingPasswordResetSender` (development only, never `prod`) or `NoopPasswordResetSender` (tests). `PasswordResetConfiguration` selects the implementation from `password-reset.mode` (`auto`, `smtp`, `log`, `noop`).
- Receipt OCR runs entirely on-device in the app; the backend only receives the recognized text and parses it with Java parsers (`MercadonaReceiptParser`, `LidlReceiptParser`, `GenericReceiptParser`).

### Data and auditing

Flyway owns the PostgreSQL schema (migrations `V1`–`V12` under `backend/src/main/resources/db/migration`). `DatabaseClock` (`clock_timestamp()` in PostgreSQL) sets server-side `created_at`/`updated_at` and action timestamps; the household row is locked to serialize writes for the sync cursor. See [Data model and domain rules](03-data-model.md).

### Security and production profile

- Stateless JWT auth (`Authorization: Bearer <JWT>`, ~15 min) with rotating refresh tokens stored hashed. `expo-secure-store` keeps mobile tokens.
- `RateLimitFilter` after JWT authentication applies fixed-window limits stored in bounded Caffeine caches. Defaults: login 10/min, register 5/min, password forgot 5/min, password reset 10/min, refresh/logout 60/min per IP; authenticated `GET /barcodes/**` 30/min per user (IP fallback). `X-Forwarded-For` is only honored when `security.rate-limit.trust-forwarded-for=true` behind a trusted proxy that overwrites the header. Exceeding a limit returns `429` `application/problem+json` with `Retry-After`, `code: error.rate.limit` and a localized message. The store is per instance; horizontal scaling needs a shared store.
- Password reset creates a 32-byte random token whose SHA-256 hash is stored in `password_reset_tokens`; it expires after 30 minutes by default, can be used once, invalidates previous reset tokens and revokes all refresh tokens on success. The public forgot endpoint always returns `202` to avoid account enumeration.
- Account deletion runs in one transaction, detaching the user from households with last-admin/sole-member rules (`409` on conflict) and cascading deletes of sessions, devices, dietary profile and memberships. The app only clears local data after a `204`.
- `application-prod.yml` + `ProductionConfigValidator` fail fast at startup if `JWT_SECRET` (≥32 bytes, non-development), `DB_URL`, `DB_PASSWORD` (non-development), FCM credentials (`NOTIFICATIONS_PUSH_MODE=firebase` and credentials path or `FIREBASE_*`), `OPENFOODFACTS_USER_AGENT` (real `App/Version (contact)` value) or SMTP reset settings (`PASSWORD_RESET_MODE=smtp`, `SPRING_MAIL_HOST`, real `PASSWORD_RESET_FROM`) are missing or still development defaults.
- In `prod`, Springdoc/OpenAPI and Swagger UI are disabled, actuator exposes only `health` (no details), errors include no messages/stack traces and routes not found return `404` `ProblemDetail`. Security headers (`X-Content-Type-Options`, `X-Frame-Options`, cache-control) are enabled; HSTS is delegated to the TLS proxy. Do not expose the backend directly without the `prod` profile and real secrets.

## Mobile app

Routes live in `mobile/app/` and screens/domain/data live under `mobile/src/`:

```text
mobile/src/
├── core/          # database (Drizzle), network, i18n, ui (tokens, theme, primitives)
├── features/
│   ├── auth/          # API, session store, validation, recovery/account UI
│   ├── household/     # household cache/API and screens
│   ├── catalog/       # catalog and shelf-life rules cache
│   ├── inventory/     # inventory screens, pure expiry domain, SQLite repo and sync engine
│   ├── shopping/      # shopping list domain/UI and diet-suggestion integration
│   ├── nutrition/     # weekly balance, history, warnings, suggestions
│   ├── scanner/       # barcode scanning and Open Food Facts prefill flow
│   ├── receipts/      # OCR, drafts, review, offline-first confirmation
│   ├── prices/        # price analytics domain, SQLite read model and screens
│   ├── stats/         # waste analytics domain, SQLite read model and screen
│   ├── notifications/ # notification preferences
│   ├── settings/      # settings, theme, account actions
│   └── licenses/      # third-party attributions
└── services.ts    # Composition root ("get*Repository/Service" helpers)
```

### Offline-first rules

- Every screen reads only from SQLite; the UI never renders directly from network responses. Network calls refresh local caches and then the UI re-reads SQLite.
- Local schema (Drizzle migrations `0000`–`0007`) mirrors synchronized tables plus local metadata (`sync_status`, `local_revision`, `rejected_reason`, `ever_synced`), caches (`households`, `app_settings`, `food_catalog`, `shelf_life_rules`, `sync_state`, `catalog_sync_state`) and receipt confirmations.
- Pure TypeScript domain modules compute expiry, nutrition, prices and waste statistics without React/Expo dependencies and mirror the Java calculations (integer/`BigInt` arithmetic, `HALF_UP` rounding, canonical ordering).
- Sync engine (`features/inventory/data/sync/`) performs pull/push deletes and updates with an opaque cursor `(updated_at, entity, id)`. Push order is product upserts → batch upserts → movements → batch deletes → shopping upserts → shopping deletes → product deletes. The server sets `updated_at` and audit fields; rejected changes are not retried automatically (the app forces a full pull and clears rejected pending ghosts).
- Sync triggers: login/household change, app foreground, network recovery, debounced local changes and manual refresh. No silent FCM sync push and no background upload.

### Theme and navigation

- Four bottom tabs: **Inventory**, **Shopping**, **Diet**, **Settings**. Secondary screens use stack navigation with a back action; receipts, prices and statistics are reached from Inventory/Settings headers/rows without adding tabs. See [UI guidelines](06-ui-guidelines.md).
- Theme mode (`system|light|dark`) is stored in `app_settings` (`theme_mode`), hydrated by the root layout before hiding the splash screen, and applied to React Native Paper, the status bar and every screen. Logging out preserves the preference; account deletion clears it back to `system`.
- Deep links: `onionseer://reset-password?token=...` must work both cold and warm; `/forgot-password` and `/reset-password` are root routes outside protected groups.

## Builds and release

### Backend

- Local development uses `docker compose up --build` (PostgreSQL + Mailpit + backend) and `.env` from `.env.example`.
- Production builds use `target/despensa-0.1.0-SNAPSHOT.jar` (or the Docker image) with `SPRING_PROFILES_ACTIVE=prod` and environment variables/secrets. Never bake development defaults into a deployment. See [Quality and operations](05-quality.md#release-and-production) and [ADR 0008](adr/0008-production-security.md).

### Android app

`mobile/app.json` sets version `1.0.0` and `android.versionCode: 1`. `mobile/eas.json` defines:

| Profile | Output | API URL | Notes |
|---|---|---|---|
| `development` | APK with Expo dev client | From `mobile/.env` / Metro | Local development; requires a development build, not Expo Go. |
| `preview` | Internal release APK | `http://10.0.2.2:8080/api/v1` | `PREVIEW_ALLOW_CLEARTEXT=1` enables `usesCleartextTraffic=true` only for emulator smoke tests. |
| `production` | Signed AAB | `https://api.onionseer.example/api/v1` placeholder | Replace with the real HTTPS API URL in the EAS build environment; `usesCleartextTraffic=false` always. |

- `mobile/app.config.js` applies `expo-build-properties` with `usesCleartextTraffic` true only when `PREVIEW_ALLOW_CLEARTEXT=1`; otherwise false. `GOOGLE_SERVICES_JSON` may be supplied as an EAS file environment variable; `google-services.json` is never committed. Without it, builds succeed but FCM tokens are unavailable.
- Android release signing uses the EAS-managed remote keystore; no keystores are stored in the repository.
- `mobile/app.json` contains the EAS owner and project ID for building under the project's Expo account. Contributors can point a fork at their own EAS project with `eas init`.
- External root URL for Open Food Facts and optional Firebase config are supplied at build/runtime, never hardcoded in source.
