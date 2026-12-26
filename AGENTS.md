# Onionseer — Contributor Guide

Onionseer is an offline-first Android app (React Native + Expo) with a Spring Boot backend that helps a household manage food in Pantry, Fridge and Freezer, reduce waste, coordinate shopping and eat a more balanced diet. The app and backend support Spanish and English.

This file summarizes the stack, non-negotiable invariants and working conventions. Detailed documentation lives in `docs/`.

## Working environment

- **Shell:** PowerShell on Windows. Commands in documentation and reviews should be exact and PowerShell-compatible.
- **Android builds:** compiled in the cloud with EAS. Development and verification use an Android emulator (for example AVD `Medium_Phone_API_37.0`); physical-device checks are reserved for features that need hardware (real FCM push, camera quality, performance).
- **Local emulator backend:** `http://10.0.2.2:8080/api/v1` in `mobile/.env`. `adb` can be invoked as `$env:ANDROID_HOME\platform-tools\adb.exe`. Do not commit personal paths, LAN IPs or credentials to documentation.
- **Node:** 22 LTS is required and pinned in `mobile/.nvmrc`, `engines.node`, CI and EAS. The system default Node version may differ.
- **Secrets:** never commit `.env`, `mobile/.env`, `google-services.json`, keystores, certificates or private keys. Use environment variables or EAS environment secrets.

## Stack

- **Backend:** Java 21, Spring Boot 4.1.4, Spring Security 7 + JWT (JJWT 0.13.0), Jackson 3, Spring Data JPA/Hibernate 7, PostgreSQL 16, Flyway, MapStruct, Caffeine, `spring-boot-starter-mail`, springdoc-openapi 3.2.0 (disabled in `prod`).
- **App:** React Native + Expo SDK 58 (development build) + TypeScript strict, React Native Paper, Expo Router, TanStack Query, Zustand, expo-sqlite + Drizzle, expo-notifications (FCM), expo-camera, expo-image-picker, `rn-mlkit-ocr` (ML Kit Text Recognition v2), expo-secure-store, i18next, `expo-build-properties`. `expo-background-task` is not installed.
- **Infrastructure:** Docker Compose (PostgreSQL + Mailpit + backend), EAS Build (`development`, `preview`, `production`), GitHub Actions and Firebase Cloud Messaging.
- Architecture and module map: [`docs/02-architecture.md`](docs/02-architecture.md).

## Invariants (do not break unless explicitly requested)

- Backend is a modular monolith; modules own their data and never access another module's repositories directly (enforced with ArchUnit).
- Synchronization is pull/push by deltas with an opaque cursor; there are **no WebSockets** and no silent sync push.
- The app is offline-first: every screen reads only from local SQLite, never directly from network responses. Network calls refresh local caches and the UI re-reads SQLite.
- UUIDs are generated on the client; `updated_at` is **always** set by the server; deletions are logical (`deleted_at`) for synchronized entities.
- Expiry is calculated on the client in pure TypeScript; the server stores and validates reasonableness. Never invent a date when no rule/timestamp exists.
- Expiry notifications/daily summaries are sent by the server job, not by the phone.
- Any resource belonging to another household returns `404`, never `403`.
- Receipt photos never leave the device: only OCR text is uploaded.
- Price comparison and spending use **only** the household's own `CONFIRMED` receipts.
- External services always sit behind project-owned interfaces (`PushSender`, `BarcodeProductProvider`, `PasswordResetSender`).
- Secrets stay out of git; production fails fast if development defaults are used.

## Workflow conventions

1. Understand the relevant doc/ADR before changing a module; check `docs/02-architecture.md`, `docs/03-data-model.md` and `docs/04-api.md`.
2. Keep changes focused; if a requirement is ambiguous, ask before assuming (one or two concise questions at a time).
3. Explain decisions and trade-offs clearly. If you find a design error or a better approach, raise it with arguments even if it contradicts existing code/docs.
4. Every change should leave the project executable and tests passing. Add/update tests alongside code (domain rules, API, SQLite repositories, screens, accessibility).
5. Update the affected documentation and, for significant architectural decisions, add an ADR in `docs/adr/`.
6. Do not invent library versions or APIs. Expo/React Native move quickly: verify against official documentation and use `npx expo install` for Expo packages.
7. Use TypeScript strict mode in the app; avoid `any` unless justified.
8. Follow Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`...). Version tags use `vMAJOR.MINOR.PATCH`.
9. Keep user-facing strings in both `es` and `en` i18n resources; never hardcode visible text in screens.
10. Be efficient: avoid re-reading large files unnecessarily and verify facts instead of guessing.

## Commands

```powershell
# Backend (requires Docker for Testcontainers integration tests)
cd backend
mvn verify                       # tests + ArchUnit + Spotless

# Mobile
cd ../mobile
npm ci
npm run lint
npx tsc --noEmit
npm test

# Local stack (PostgreSQL + Mailpit + backend)
docker compose up --build
# Swagger: http://localhost:8080/swagger-ui.html
# Health:  http://localhost:8080/actuator/health
# Mailpit: http://localhost:8025
```

- **EAS builds:** `npx eas-cli@latest build --platform android --profile development|preview|production` (see [README](README.md#production) and [docs/02-architecture.md](docs/02-architecture.md#builds-and-release)). `preview` alone may enable local cleartext for emulator testing; `production` must use HTTPS and `usesCleartextTraffic=false`.
- **Migrations:** backend schema changes use Flyway under `backend/src/main/resources/db/migration`; local schema changes use Drizzle under `mobile/drizzle` and `mobile/src/core/database/schema.ts`. Never edit already-applied migrations.

## Project map (where to look)

| Area | Location | Key docs |
|---|---|---|
| Product behavior and scope | `docs/01-product.md` | Product overview |
| Backend modules | `backend/src/main/java/io/github/sentyee/despensa/{auth,users,households,catalog,inventory,shopping,nutrition,receipts,prices,stats,notifications,sync,common}` | `docs/02-architecture.md`, `docs/04-api.md` |
| Database/Flyway & local SQLite | `backend/src/main/resources/db/migration`, `mobile/src/core/database/` | `docs/03-data-model.md` |
| Pure domain logic (app) | `mobile/src/features/*/domain/` | `docs/03-data-model.md`, `docs/02-architecture.md` |
| Screens/UI primitives | `mobile/app/`, `mobile/src/features/*/ui/`, `mobile/src/core/ui/` | `docs/06-ui-guidelines.md` |
| API contracts | `backend/src/main/java/.../*/api/` | `docs/04-api.md` |
| Architecture decisions | `docs/adr/0001`–`0008` | ADRs |
| Quality, security, release | CI workflows, `.env.example`, `mobile/eas.json` | `docs/05-quality.md` |
| Screenshots | `docs/screenshots/` | README |
| Brand assets and licenses | `mobile/assets/` | `docs/06-ui-guidelines.md` |

## Documentation map

| Document | When to read it |
|---|---|
| [`docs/01-product.md`](docs/01-product.md) | To understand features, behavior and scope |
| [`docs/02-architecture.md`](docs/02-architecture.md) | When adding modules, changing architecture, security or build/release setup |
| [`docs/03-data-model.md`](docs/03-data-model.md) | When changing entities, migrations, local schema, expiry or domain calculations |
| [`docs/04-api.md`](docs/04-api.md) | When adding/changing endpoints, sync contracts or error codes |
| [`docs/05-quality.md`](docs/05-quality.md) | Tests, CI, code quality, security operations and release checks |
| [`docs/06-ui-guidelines.md`](docs/06-ui-guidelines.md) | Before adding or modifying any screen/component or accessibility behavior |
| [`docs/adr/`](docs/adr/) | Accepted architectural decisions (0001–0008) |
| [`README.md`](README.md) | Setup, environment variables, production builds and overview |

## Important implementation notes

- **Tests:** backend 220 tests in `mvn verify`; app 519 tests in 50 suites. Preserve or extend them with changes; static accessibility tests reject hardcoded colors, `allowFontScaling={false}`, `numberOfLines` truncation in screens and unlabeled icon buttons.
- **Architecture rules:** pure domain modules (`features/*/domain`) must not depend on React/Expo; `api` → `service` only; cross-module backend access goes through services or module-owned ports. See `docs/02-architecture.md`.
- **Security:** rate limiting is in-memory per instance; `prod` disables Swagger/OpenAPI and exposes only actuator `health`; HSTS belongs at the TLS proxy. Do not expose the backend publicly with development defaults.
- **Firebase is optional:** `google-services.json` is git-ignored and may be supplied via an EAS file environment variable named `GOOGLE_SERVICES_JSON`; without it builds work but the app has no FCM token. `mobile/app.json` contains the EAS owner/project ID; forks should run `eas init` to point at their own EAS project.
- **Third-party attribution:** keep license files in `mobile/assets/fonts/` and `mobile/assets/licenses/`, update Settings → Licenses and README when adding third-party code/data. Current attributions: Figtree (OFL 1.1), `rn-mlkit-ocr` (MIT), Open Food Facts data (ODbL), Mailpit (dev-only tool).
- **No `expo-background-task`:** there is no background upload; sync happens on login/household change, foreground, network recovery, local-change debounce and manual refresh.
