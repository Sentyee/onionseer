# Calidad y presentación (objetivo: portfolio)

## Tests (desde la Fase 0 y en cada fase)
- **Backend:** JUnit 5, Mockito, Testcontainers (PostgreSQL real) y ArchUnit (reglas de dependencia entre capas y módulos).
- **App:** Jest y React Native Testing Library (dominio, hooks y pantallas clave). El módulo de caducidad requiere tests exhaustivos.
- Escribe los tests a la vez que el código (o antes). Sobre todo en caducidad y sincronización.
- Estado al cerrar el tramo 5b: backend 122 tests con `mvn verify` (incluye Spotless y ArchUnit) y app **279 tests en 25 suites** con Node 22 (`npm run lint`, `npx tsc --noEmit` y `npm test`). 5b añade 29 tests (dominio, API y pantalla del escáner con cámara mockeada, prefill/fallback del formulario, `food_group` en dominio/formulario/sync/caducidad y productos). Cierre de la Fase 4: backend 94 tests y app 250 tests. Al cerrar la Fase 6: backend 148 tests y app 362 tests en 33 suites. Arranque del tramo 7a: backend 148 tests y app **374 tests en 34 suites** (OCR local de tickets, 12 tests nuevos; reconstrucción de filas por coordenadas). Tramo 7b (backend de tickets): backend **170 tests** en `mvn verify` (22 tests nuevos: 9 unitarios de parsers, 5 de `PriceNormalizer`, 6 de integración de tickets y 2 reglas ArchUnit de aislamiento de `receipts`/`prices`); app sin cambios (374 tests en 34 suites). Tramo 7c (app de tickets): app **420 tests en 40 suites** (46 tests nuevos en 6 suites: dominio/API de tickets, servicio offline-first, lista, escaneo y revisión) y backend **173 tests** en `mvn verify` (3 tests del parser Carrefour). Cierre 7d/Fase 7: app **429 tests en 40 suites** con Node 22 (`npm run lint`, `npx tsc --noEmit`, `npm test`) — 9 tests nuevos de confirmación offline-first (transacción local, UUID estables, reintento, rechazo y rollback) y backend **173 tests** en `mvn verify` sin cambios de producción. Verificación manual en emulador descrita en `docs/12-fase-7-tramos.md`. Tramo 8a (backend de precios): backend **180 tests** en `mvn verify` (5 unitarios nuevos de `PriceInsightsCalculator` y 2 de integración de `PriceIntegrationTest`; migración V11, endpoints de historial/comparador/gasto y puertos de productos/tiendas); app sin cambios. Tramo 8b (app de precios): app **445 tests en 42 suites** con Node 22 (`npm run lint`, `npx tsc --noEmit`, `npm test`) — 16 tests nuevos (14 de dominio/paridad con `BigInt`/`HALF_UP` y 2 de repositorio SQLite en memoria con `node:sqlite`); backend sin cambios (**180 tests**); sin migración Drizzle ni cambios nativos. Tramo 8c (pantallas y cierre de la Fase 8): app **460 tests en 43 suites** con Node 22 (`npm run lint`, `npx tsc --noEmit`, `npm test`), 15 tests nuevos (2 de dominio/formato de productos y meses y 13 de UI en `prices-screen.test.tsx`: gasto con barras accesibles, búsqueda, mes, detalle, empate, tienda única, vacíos, offline, errores, reintento y refresco); backend sin cambios (**180 tests** en `mvn verify`); sin migración Drizzle ni cambios nativos. Verificación manual en `Medium_Phone_API_37.0` registrada en `docs/13-fase-8-tramos.md` (comparativa 500 g vs 1 kg, gasto por tienda/grupo, modo avión persistente y borrado excluido al refrescar). Tramo 9a (migración a Spring Boot 4.1 y perfil `prod`): backend **190 tests** en `mvn verify` (180 previos + 10 nuevos: 7 unitarios del validador de producción y 3 de integración del perfil `prod` con Testcontainers), Spring Boot 4.1.4, springdoc 3.2.0, Jackson 3, Spotless y ArchUnit en verde; app sin cambios (460 tests en 43 suites).

## CI (GitHub Actions)
- Dos flujos: `backend.yml` (Java 21, `mvn -B verify`: compilar, tests, ArchUnit y Spotless) y `mobile.yml` (Node 22, `npm ci`, ESLint/Prettier, `tsc --noEmit` y Jest), en cada push y PR.

## Calidad de código
- Backend: Spotless con google-java-format. App: ESLint, Prettier y TypeScript estricto.
- Commits con Conventional Commits (`feat:`, `fix:`...). Una etiqueta de versión al cerrar cada fase (`v0.1`, `v0.2`...).

## Dependencias
- Backend: Spring Boot 4.1.4 como parent; dependencias con versión explícita cuando haga falta (JJWT 0.13.0 sin importar su BOM para no pisar Jackson; springdoc 3.2.0 compatible con Boot 4.1; Testcontainers 2.0.5 con `testcontainers-junit-jupiter` y `testcontainers-postgresql`). Migración a Spring Boot 4.1 completada en el tramo 9a. App: `package-lock.json`; librerías de Expo con `npx expo install` para alinearlas con el SDK. Verificar versiones en la documentación oficial, no de memoria.

## Seguridad y secretos
- Secretos fuera de git: `.env` y `.env.*` (salvo `.env.example`), `google-services.json`, `GoogleService-Info.plist`, keystores y certificados (`*.jks`, `*.keystore`, `*.p12`, `*.p8`, `*.key`, `*.pem`).
- Valores de desarrollo en `application.yml` (secreto JWT) y `docker-compose.yml` (contraseña de PostgreSQL) son solo locales; en producción `JWT_SECRET`, `DB_PASSWORD` y credenciales FCM (`FIREBASE_*` o `FIREBASE_CREDENTIALS_PATH`) deben venir de variables de entorno o secretos de EAS. Con perfil `prod`/modo `firebase`, el arranque falla si faltan credenciales FCM.
- Contraseñas con BCrypt, JWT con refresh token rotatorio, tokens en `expo-secure-store`, permisos por rol de hogar y 404 para recursos ajenos.
- Pendiente de Fase 9: rate limiting en `/auth/*` y llamadas externas, recuperación de contraseña (requiere proveedor de email) y endurecer el arranque en producción si se usa el secreto JWT de desarrollo. La consulta a Open Food Facts (5a) lleva `User-Agent` configurable, timeouts, caché Caffeine en memoria (positiva y negativa, sin cachear errores) y no reintenta ante fallos.

## UI
- Material 3 (React Native Paper), modo oscuro, estados de carga, error y vacío cuidados, accesibilidad básica.
- Cadenas en español e inglés desde el primer día.

## Privacidad
- El usuario puede borrar su cuenta y sus datos.

## Presentación
- README profesional: descripción, capturas, diagrama de arquitectura, instrucciones para levantarlo con un comando y decisiones técnicas.
- ADRs cortos en `docs/adr/` con las decisiones importantes (monolito modular, sync por deltas, caducidad calculada en el cliente, React Native con Expo...).
