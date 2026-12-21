# Onionseer — Contexto del proyecto

App Android (React Native + Expo) con backend Spring Boot para que un hogar gestione su comida en tres ubicaciones (Despensa, Nevera, Congelador), evite el desperdicio, coordine las compras y coma de forma más equilibrada. Proyecto de portfolio completo. Idiomas: español e inglés.

## Sobre mí
- Programo sobre todo en Java (back-end) y estoy aprendiendo Spring Boot 3.
- Front-end: HTML, CSS y JS; quiero pasarme a TypeScript. Es mi primer proyecto serio en React Native y TypeScript: compara con Java o JS clásico cuando ayude.
- Windows, 16 GB de RAM, Ryzen 5 3600. Comandos para PowerShell y exactos.
- NO uso Android Studio ni emulador: pruebo en un móvil Android físico y compilo en la nube con EAS.
- Uso modelos gratuitos con cuota limitada de peticiones: sé eficiente, no releas archivos grandes sin necesidad y no inventes lo que puedas comprobar.

## Reglas de trabajo
1. Trabaja por FASES (ver `docs/07-fases.md`). No avances a la siguiente fase ni escribas código de una fase sin mi confirmación expresa.
2. En cada fase empieza con un plan breve (qué y en qué orden) y espera mi OK antes de generar código.
3. Explica el código en detalle y en lenguaje natural: qué hace, POR QUÉ se toma cada decisión y cuál es el proceso. Quiero aprender, no solo copiar.
4. Si algo es ambiguo, pregunta antes de asumir (máximo una o dos preguntas a la vez).
5. Si ves un error de diseño o una forma mejor, dímelo con argumentos aunque contradiga estos documentos.
6. Cada fase termina con algo ejecutable, tests pasando y su criterio de "hecho" verificado. Al cerrarla, propón el commit y la etiqueta de versión.
7. No inventes versiones de librerías ni APIs. Expo y React Native cambian rápido: verifica en la documentación oficial y avísame si no estás seguro.
8. TypeScript en modo estricto en la app, sin `any` salvo justificación.

## Stack (resumen)
- **Backend:** Java 17+ (preferible 21), Spring Boot 3, Spring Security + JWT, Spring Data JPA, PostgreSQL, Flyway, MapStruct, Caffeine, springdoc-openapi.
- **App:** React Native + Expo (development build) + TypeScript, React Native Paper, Expo Router, TanStack Query, Zustand, expo-sqlite + Drizzle, expo-camera, expo-notifications, expo-background-task, i18next.
- **Infra:** Docker Compose (backend + PostgreSQL), EAS Build en la nube, GitHub Actions, Firebase Cloud Messaging.
- Detalle y arquitectura en `docs/02-arquitectura.md`.

## Invariantes (no negociables salvo que yo lo diga)
- Monolito modular en el backend; sincronización por deltas pull/push, SIN WebSockets.
- App offline-first: las pantallas leen solo de SQLite local, nunca de la red.
- UUID generados en el cliente; `updated_at` lo pone SIEMPRE el servidor; borrado lógico (`deleted_at`).
- La caducidad se calcula en el cliente (TypeScript puro); el servidor la guarda y valida que sea razonable.
- Las notificaciones de caducidad las envía el servidor, no el móvil.
- Un recurso de otro hogar devuelve 404 (no 403).
- La imagen de un ticket nunca sale del móvil: solo viaja el texto OCR.
- El comparador de precios usa ÚNICAMENTE mis propios tickets confirmados.
- Servicios externos siempre detrás de una interfaz propia.
- Secretos fuera de git (`.env`, `google-services.json`, claves).

## Mapa de documentación (lee solo lo que toque; no cargues todo)
| Documento | Cuándo leerlo |
|---|---|
| `docs/01-producto.md` | Para entender funcionalidades y alcance |
| `docs/02-arquitectura.md` | Al crear estructura de carpetas o módulos nuevos |
| `docs/03-modelo-datos.md` | Fases 1, 2, 4, 7, 8 (entidades, migraciones, esquema local) |
| `docs/04-caducidad.md` | Fase 3 y cualquier cambio en lotes o ubicaciones |
| `docs/05-api.md` | Fases 1, 2 y al añadir cualquier endpoint |
| `docs/06-calidad.md` | Fase 0, al montar CI y tests, y en la Fase 9 |
| `docs/07-fases.md` | Al empezar y cerrar cada fase |
| `docs/08-fase-2-tramos.md` | Al trabajar en cualquier tramo de la Fase 2 (2b–2e): alcance, decisiones cerradas y contrato real de sync |

## Estado actual
- Fase completada: **0** (CI en verde, development build instalado en el móvil). Fase **1 completada**: tramos **1a**, **1b** y **1c** (cuentas, autenticación y perfil; hogares, invitaciones, roles y borrado de cuenta; productos, lotes, acciones y movimientos). Fase **2 en curso**: tramo **2a** completado (endpoints `/sync/pull` y `/sync/push`; 63 tests en verde con `mvn verify`). Tramo **2b completado**: base de la app (SQLite + Drizzle, sesión segura con refresh serializado, cliente API, tema/i18n, pantallas de auth y hogar, gate de navegación; 52 tests en verde con `npm test`, verificado en móvil físico con development build nuevo). Siguiente: tramo **2c** (inventario offline). Plan detallado y alcance de cada tramo en `docs/08-fase-2-tramos.md`.
Un detalle menor: Node 26 por defecto en local y Node 22 en el CI. `mobile/.nvmrc` y `engines.node` fijan `22.x` (Node 22 LTS instalado con fnm; EAS también usa la versión del `.nvmrc`). Si algo funciona en la 26 y falla en la 22 (o al revés), esa diferencia es una posible causa.
- Decisiones tomadas durante el desarrollo (actualizar aquí):
  - Spring Boot 3.5.16 se mantiene a propósito (último 3.x, ya sin soporte OSS desde junio 2026): el objetivo es aprender Spring Boot 3. Migración a 4.1 prevista en la Fase 9 (ADR). No publicar el backend en internet sin migrar antes.
  - Raíz del monorepo `onionseer/`; paquete Java `io.github.sentyee.despensa`; app Android `com.sentyee.onionseer`.
  - Node v26.13.1 por defecto en local (fnm) y Node 22 LTS fijado en `mobile/.nvmrc`/`engines` (también instalado con fnm) y en CI; Expo SDK 58.
  - Fase 0 instala solo `expo-dev-client` como librería nativa; `expo-notifications`/FCM se cablean en Fase 3 con su rebuild.
  - Proyecto Expo vinculado: `@sentyee/onionseer` (ID `554873ba-f4ca-4ea2-b764-1575daf6b3c5`).
  - **PENDIENTE (Fase 1, tramo 1a):** `user_dietary_profile.diet_type` se crea en `V2__identity.sql` sin CHECK porque los docs no definen los valores admitidos. Decidir los valores y añadir el CHECK con una migración antes de cablear `PUT /users/me/dietary-profile` (Paso 7). `allergies` es `TEXT[]` (alternativa descartada: JSONB).
  - JJWT 0.13.0 (verificado en Maven Central). NO importar `jjwt-bom`: también fija `jackson-databind` 2.12.7.1 y sobrescribe la versión 2.21.4 de Spring Boot, lo que rompe Hibernate. Las tres dependencias jjwt llevan la versión explícita. El secret JWT tiene un valor de desarrollo en `application.yml`; en producción debe venir de `JWT_SECRET`.
  - Tramo 1a: `POST /auth/register` devuelve tokens (auto-login) y 201. Refresh rotatorio con detección de reuso; la revocación se conserva con `@Transactional(noRollbackFor = InvalidRefreshTokenException.class)`. Diferido a 1b: `DELETE /users/me` (hay que decidir qué pasa si el usuario es único ADMIN). Diferidos a Fase 3: recuperación de contraseña y endpoints de devices FCM (la tabla `device_tokens` ya existe). Rate limiting de `/auth/*`: pendiente, no incluido en 1a.
  - Tramo 1b: `households`, `household_members` y `household_invitations` se crean en `V3__households.sql`. No son tablas sincronizadas, así que sus borrados son físicos (las FK `ON DELETE CASCADE` limpian membresías e invitaciones); `created_by`/`used_by` de invitaciones son `ON DELETE SET NULL`. Valores por defecto del hogar: moneda `EUR`, zona `Europe/Madrid`. Invitaciones de 10 caracteres con `SecureRandom`, caducidad de 7 días configurable (`households.invitation-ttl-days`), varias activas a la vez y `used_by` añadido para auditoría.
  - Tramo 1b: aislamiento centralizado en `HouseholdAccess` (no-miembro 404, miembro sin rol 403). Las mutaciones que dependen de conservar al menos un ADMIN bloquean la fila del hogar con `PESSIMISTIC_WRITE`; las invitaciones se consumen con un `UPDATE` condicional atómico y un alta tolerante a conflicto, y si el código es inválido/caducado/usado responden el mismo 400 genérico. `GET /households` y `/members` están paginados (20 por defecto, máximo 100). Salir del hogar siendo el último ADMIN (aunque sea el único miembro) da 409: para deshacerlo se usa `DELETE /households/{hid}` o `DELETE /users/me`.
  - Tramo 1b: `DELETE /users/me` es una única transacción: 409 si el usuario es único ADMIN de un hogar con más miembros (rollback completo); si es único miembro, se borra el hogar; si no, se elimina su membresía. Después se borra la fila de `users`: las FK en cascada eliminan refresh tokens (revocación efectiva), perfil, dispositivos y membresías. `JwtAuthenticationFilter` comprueba que el usuario existe en cada petición para responder 401 de inmediato a tokens de cuentas borradas.
  - Tramo 1c: `V4__inventory.sql` crea `food_catalog` vacía (el seed va en Fase 3) y las tablas sincronizadas `products`, `inventory_items` e `inventory_movements`. Unidades cerradas `UNIT|G|KG|ML|L` y cantidades `NUMERIC(12,3)`. `inventory_items` referencia `(product_id, household_id)` a `products` para impedir mezclar hogares; un plato preparado exige `product_id` nulo. `PUT` de productos/lotes es upsert idempotente (un PUT idéntico no genera movimiento `ADJUST`); un recurso de otro hogar o borrado lógicamente responde 404. Borrar producto con lotes activos da 409. `move`/`open`/`thaw` aceptan `expiresOn`+`expirySource` opcionales calculados por el cliente y el servidor solo los valida; `thaw` exige `FREEZER` y deja la ubicación sin tocar; `open` solo desde `SEALED`. Consumir/descartar hasta 0 marca `deleted_at` y conserva el historial; `discard` exige motivo. Las acciones bloquean la fila con `PESSIMISTIC_WRITE`. `updated_by`/`user_id` de movimientos son `ON DELETE SET NULL`; el borrado de un hogar arrastra su inventario por FK.
  - Tramo 2a: `GET/POST /api/v1/households/{hid}/sync/pull|push`. Cursor opaco base64url con la tupla `(timestamp, entidad, id)` y entidades ordenadas alfabéticamente (`inventory_item` < `inventory_movement` < `product`); se compara estrictamente mayor en Java (el UUID como texto canónico, no con `UUID.compareTo`), un pull sin cambios devuelve el mismo cursor recibido y uno inválido responde 400. Un pull devuelve `changes` (`entity`, `id`, `operation` UPSERT/DELETE, `payload` con el DTO completo incluido `deletedAt`, `updatedAt`) y `nextCursor`; productos y lotes usan `updated_at`, los movimientos `created_at`; los borrados lógicos viajan como `operation=DELETE` con el payload completo. Para que el cursor no pierda filas con commits desordenados, todas las escrituras de inventario (REST y sync) bloquean la fila del hogar (`PESSIMISTIC_WRITE`) antes de pedir la hora a `DatabaseClock` (`clock_timestamp()` de PostgreSQL), y el pull también bloquea el hogar mientras lee las tres tablas. El push aplica cada cambio en su propia transacción (`TransactionTemplate`) en el orden recibido y devuelve un resultado por cambio con `status` y `reason` como código (`INVALID_PAYLOAD`, `NOT_FOUND`, `PRODUCT_HAS_ACTIVE_ITEMS`, `MOVEMENT_IMMUTABLE`). En sync, un UPSERT de producto o lote revive una fila borrada lógicamente (LWW; un lote exige que su producto esté activo), un UPSERT idéntico no toca `updated_at`, un DELETE ya borrado es APPLIED y los movimientos son append-only (UUID repetido en el mismo hogar APPLIED sin cambios, UUID de otro hogar rechazado). El sync no genera movimientos automáticos; fechas y auditoría las fija siempre el servidor. `ProductResponse` añade `deletedAt`; `Product` e `InventoryItem` tienen `restore()`.
  - Tramo 2b: app móvil con Expo Router + Paper (MD3), TanStack Query solo para red, Zustand para sesión, i18next es/en (`initAsync: false`) y `expo-localization`; Node fijado a 22 en `mobile/.nvmrc`/`engines` (CI y EAS lo usan). Un único development build con las nativas `expo-sqlite`, `expo-secure-store`, `expo-localization`, `expo-network`, `expo-crypto` (adelantado para los UUID locales de 2c) y `@expo/vector-icons` (iconos de Paper). `EXPO_PUBLIC_API_URL` en `.env` (ignorado por git; `.env.example`). SQLite con Drizzle (driver `expo`, migraciones en `drizzle/` importadas con `babel-plugin-inline-import`): tablas `households` (caché), `app_settings` (hogar activo), `sync_state`, `products`, `inventory_items` e `inventory_movements`; cantidades como enteros en milésimas (`*_milli`) para evitar errores de coma flotante; `sync_status` (`SYNCED|PENDING_UPSERT|PENDING_DELETE|REJECTED`) + `local_revision` + `rejected_reason` en productos y lotes (los movimientos son inmutables: sin `local_revision` ni `PENDING_DELETE`). `TokenManager` serializa el refresh (una sola promesa en vuelo); un 401/400 del refresh limpia tokens y SQLite, mientras red/timeout/5xx conserva la sesión; el arranque offline no intenta refrescar. `ApiClient` reintenta una vez tras 401 y mapea ProblemDetail a códigos traducibles por status/contexto (el backend no envía código de error). Hogares cacheados en SQLite y refrescados paginando `GET /households?size=100` al entrar o al recuperar red; logout limpia todas las tablas; gate con `Stack.Protected`. `household_members` no se crea aún. Las invitaciones son de un solo uso: reutilizar un código da 400 `invalid_invitation` (la app muestra “código no válido”); 409 `already_member` solo con un código nuevo válido. El backend no registra cada petición HTTP (solo arranque y errores). Verificado en móvil físico contra el backend en la LAN.

## Entorno local (Windows)
- **Firewall temporal:** para que el móvil físico llegara al backend por la LAN se creó la regla de entrada `Onionseer backend 8080` (TCP 8080, perfil Privada). No hace falta para Metro ni para un emulador de Android. Cuando no se esté probando en móvil físico por LAN, eliminarla con PowerShell como administrador:
  `Remove-NetFirewallRule -DisplayName "Onionseer backend 8080"`
  Las reglas de `Node.js` y `com.docker.backend` del Firewall las crea Windows/Docker Desktop al permitir Node y Docker; no son nuestras.
- **URL de la API según cliente:** el móvil físico usa la IP LAN del PC (`http://192.168.1.36:8080/api/v1` en `mobile/.env`, cambia si el router asigna otra IP). El emulador de Android alcanza al PC en `http://10.0.2.2:8080/api/v1` (o con `adb reverse tcp:8080 tcp:8080` usando `localhost`) y no necesita la regla de Firewall. Si se prueba en emulador, cambiar temporalmente `mobile/.env` y restaurar la IP LAN para el móvil.
- **Emulador Android (instalado y probado):** Android Studio en `C:\Program Files\Android\Android Studio`, SDK en `C:\Users\Senty\AppData\Local\Android\Sdk` (`ANDROID_HOME` definido; `adb` no está en PATH, usar `$env:ANDROID_HOME\platform-tools\adb.exe`). AVD `Medium_Phone_API_37.0` (Android 17 / API 37, x86_64, 2 GB RAM, 1080×2400, Play Store) con aceleración WHPX. Arranque desde PowerShell: `Start-Process "$env:ANDROID_HOME\emulator\emulator.exe" -ArgumentList '-avd','Medium_Phone_API_37.0','-no-snapshot','-no-boot-anim','-gpu','auto'`; esperar `adb shell getprop sys.boot_completed` = `1`; parar con `adb emu kill`. El aviso de “Suggested minimum system RAM 16384 MiB (available 16334 MiB)” es inofensivo (el PC tiene 16 GB); pulsar OK. El SDK solo trae `platforms/android-30`; para instalar el APK de EAS no hace falta más, pero un build local (`expo run:android`) requeriría instalar la plataforma/build-tools que pida el SDK 58. 2c y 2d no añaden librerías nativas: basta el development build actual y Metro; se puede instalar el APK con `adb install -r`.

## Primer paso
Confirma que has entendido el proyecto resumiéndolo en 5-6 líneas, señala dudas o inconsistencias que veas, y propón el plan detallado de la FASE 0. No generes código hasta que yo lo confirme.
