# Quality and operations

## Testing

- **Backend:** JUnit 5, Mockito, Testcontainers (real PostgreSQL) and ArchUnit (layer/module dependency rules). `mvn verify` runs unit/integration tests, ArchUnit and Spotless.
- **App:** Jest and React Native Testing Library cover pure domain logic, API clients, SQLite repositories (using Node 22's `node:sqlite`), screens and static accessibility checks. No emulator is needed for unit/UI tests.
- Current suites: **220 backend tests** (`mvn verify`) and **519 app tests in 50 suites** (Node 22). Keep these green when changing code.

```powershell
# Backend (requires Docker for Testcontainers)
cd backend
mvn verify

# Mobile
cd ../mobile
npm ci
npm run lint
npx tsc --noEmit
npm test
```

- **CI:** GitHub Actions runs the same checks in `.github/workflows/backend.yml` (Java 21, `mvn -B verify`) and `.github/workflows/mobile.yml` (Node 22, `npm ci`, lint, `tsc`, Jest) on every push and pull request.

## Code quality and conventions

- **Java:** Java 21, google-java-format via Spotless, ArchUnit rules in `backend/src/test`. Modules must not access another module's repositories directly; use module services or ports. Keep pure calculation classes free of Spring.
- **TypeScript:** strict mode (`npx tsc --noEmit`), ESLint/Prettier (`npm run lint`), no `any` without justification. Screens read only SQLite; network code belongs in `data/` layers. Pure domain logic lives under `features/*/domain`.
- **Migrations:** backend schema changes go through Flyway (`backend/src/main/resources/db/migration/V*.sql`); app schema changes go through Drizzle (`mobile/drizzle/` + schema). Never edit applied migrations. New synced data needs a corresponding local schema/sync change.
- **Commits:** Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`...). Release tags follow `vMAJOR.MINOR.PATCH`.
- **Dependencies:** pin/verify versions against official documentation before adding or upgrading libraries. Expo libraries must be installed with `npx expo install` to match SDK 58. Current highlights: Spring Boot 4.1.4, springdoc 3.2.0, Testcontainers 2.0.5, JJWT 0.13.0, Expo SDK 58 / React Native 0.88 / React 19.3, TypeScript 6, Jest 30.
- **Documentation:** update the relevant file in `docs/` when changing behavior, contracts or architecture. Add an ADR for significant architectural decisions. Keep `README.md` build/run instructions accurate.

## Security and secrets

- Secrets stay out of git: `.env`, `.env.*` (except examples), `google-services.json`, keystores, certificates and private keys. Use environment variables or CI/EAS environment secrets.
- Development defaults in `application.yml` (JWT secret) and `docker-compose.yml` (PostgreSQL password) are local-only. In `prod`, `ProductionConfigValidator` fails fast for missing/development `JWT_SECRET`, `DB_URL`/`DB_PASSWORD`, FCM credentials, Open Food Facts `User-Agent` and SMTP/password-reset settings. See [Architecture](02-architecture.md#security-and-production-profile) and [ADR 0008](adr/0008-production-security.md).
- Passwords use BCrypt; refresh tokens are stored hashed and rotated; reset tokens are stored only as SHA-256 hashes and are single-use/expiring. Tokens on the device live in `expo-secure-store`.
- Rate limiting (`/auth/*`, `GET /barcodes/**`) is an in-memory per-instance protection, not an authorization mechanism; use a shared store if scaling horizontally.
- Cross-household access returns `404`. Never log credentials, reset tokens or personal data in production. Receipt images stay on-device; only OCR text is uploaded.
- In `prod`: Swagger/OpenAPI disabled, actuator exposes only `health`, errors hide internals, security headers are enabled. Terminate TLS at a reverse proxy and enable HSTS there.
- Third-party content must include attribution and license: Figtree (OFL, `mobile/assets/fonts/Figtree-OFL.txt`), `rn-mlkit-ocr` (MIT, `mobile/assets/licenses/rn-mlkit-ocr-MIT.txt`), Open Food Facts data (ODbL, README and Settings → Licenses), Mailpit (development-only tool). Review licenses before adding providers.

## Release and production

### Backend

Build the jar (`mvn -DskipTests package` or the Docker image) and run with `SPRING_PROFILES_ACTIVE=prod` and real environment variables. Required production settings are documented in [README](../README.md#environment-variables) and checked at startup. The included `docker-compose.yml` is for local development (PostgreSQL + Mailpit + backend), not production.

### Android app

- Version is `1.0.0` with `android.versionCode: 1` in `mobile/app.json`; bump `versionCode` for every production AAB. Profiles in `mobile/eas.json`: `development`, `preview` (internal release APK), `production` (signed AAB).
- `npx eas-cli@latest build --platform android --profile preview` (or `production`) builds in EAS cloud. Signing uses the EAS remote keystore; no keystores are committed.
- `GOOGLE_SERVICES_JSON`/Firebase is optional: provide `GOOGLE_SERVICES_JSON` as an EAS file environment variable (never commit `google-services.json`). Without it builds succeed, but the app cannot obtain an FCM token. `preview` sets `PREVIEW_ALLOW_CLEARTEXT=1` only for the local emulator endpoint (`http://10.0.2.2:8080/api/v1`); `production` must use an HTTPS `EXPO_PUBLIC_API_URL` (the repository currently defines the documented placeholder `https://api.onionseer.example/api/v1`) and enforces `usesCleartextTraffic=false`.
- Emulator verification checklist: clean install opens directly to login without a dev menu; login and password reset via Mailpit + cold/warm deep link; offline launch keeps local data; dark mode persists across restart; stats/prices match backend; camera permission requested without microphone permission; deleting a test account clears local state; push notification flow uses a device with real Firebase credentials.
- Store/Play upload and iOS are not configured in this repository.

## Manual smoke test (local)

1. Copy `.env.example` to `.env`, run `docker compose up --build`, and confirm health (`http://localhost:8080/actuator/health`), Swagger (`http://localhost:8080/swagger-ui.html`), and Mailpit (`http://localhost:8025`).
2. Run the mobile app against `http://10.0.2.2:8080/api/v1` on an Android emulator (or your LAN IP on a physical device), or point `EXPO_PUBLIC_API_URL` at your deployed backend.
3. Exercise login/register, household creation, inventory add/consume/discard, shopping list, diet, receipts/prices, waste statistics, password reset, account deletion and theme toggle in both light/dark mode and airplane mode.
4. For production profile checks, start the backend with `prod` and missing variables (must fail fast), then with valid variables (Swagger/OpenAPI must return 404, only health is exposed).
