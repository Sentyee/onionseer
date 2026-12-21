# Fase 2 — Plan detallado por tramos (app base y sincronización)

> Documento de orientación para las sesiones que trabajan en la Fase 2. Resume las decisiones cerradas y el alcance de cada tramo **2a–2e**. El criterio de "hecho" de la fase está en `docs/07-fases.md`.
>
> Regla de trabajo: un tramo por sesión, con plan breve y OK antes de escribir código, tests en cada tramo y explicación al terminar. No adelantar trabajo de un tramo posterior.

## Estado

- **2a — COMPLETADO** (commit `8ba89ef`, 63 tests en backend con `mvn verify`). El contrato real de `/sync/pull` y `/sync/push` está más abajo y manda sobre cualquier resumen.
- **2b — COMPLETADO**: base de la app (dependencias, SQLite + Drizzle, red/sesión, tema/i18n, pantallas de auth y hogar, gate de navegación, tests). 52 tests en verde con `npm test`, lint y `tsc` limpios; verificado en móvil físico con el development build nuevo de EAS.
- **2c — COMPLETADO**: inventario offline (dominio TS, repositorio local y pantallas de los tres inventarios). 106 tests en verde en 10 suites, lint y `tsc` limpios; sin librerías nativas nuevas ni migraciones.
- **2d — COMPLETADO**: motor de sincronización en la app (migración `ever_synced`, cliente/repositorio de sync, motor push → pull con reconciliación de rechazados, notificador local con debounce, disparadores y estado real del indicador). 136 tests en verde en 11 suites, lint y `tsc` limpios; sin librerías nativas nuevas.
- **2e — COMPLETADO**: verificación de cierre (emulador Android con el development build actual, backend local, dos clientes app + API; 64 tests backend y 136 app en verde; migración `0001` probada sobre base `0000`), `AGENTS.md` actualizado; commit final y etiqueta `v0.3`.
- **Pruebas de la app:** durante el desarrollo se hacen en el emulador Android `Medium_Phone_API_37.0`; las pruebas en móvil físico se reservan para el final del desarrollo y solo cuando sean necesarias.

## Decisiones cerradas de la Fase 2

- **UI de inventario:** alta, edición y borrado de lotes/productos + **mover entre ubicaciones**. La caducidad se introduce a mano; el motor de caducidad llega en la Fase 3. Sin `open`/`thaw`/`consume`/`discard` en la UI todavía.
- **Hogares:** pantallas mínimas para crear hogar y unirse con código, además de la selección de hogar.
- **Backend:** la Fase 2 incluye los endpoints `/sync/pull` y `/sync/push` (ya hechos en 2a); sin ellos no hay sincronización real.
- **Sincronización:** el orden es **push y después pull**. Push envía primero altas/ediciones de productos, luego lotes, luego movimientos; los borrados van al final (hijos antes que padres: primero borrados de lotes, después borrados de productos) para no chocar con el rechazo de producto con lotes activos.
- **Movimientos:** el cliente los genera como eventos nuevos (UUID de cliente) y los envía en el push. En modo sync el servidor **no** genera movimientos automáticos al aplicar un lote (si no, se duplicarían los del cliente). Los endpoints REST de la Fase 1 mantienen su comportamiento actual.
- **Conflictos:** última escritura que llega al servidor gana. Un cambio rechazado no se reintenta: se marca y el pull posterior restaura el estado del servidor.
- **Hogares en local:** se cachean en SQLite (no viajan en pull/push) para poder mostrar el selector de hogar sin red; se refrescan desde `GET /households` cuando hay conexión.

---

## Tramo 2a — Backend: endpoint de sincronización (COMPLETADO)

Implementado bajo `/api/v1/households/{hid}/sync` con `HouseholdAccess` (hogar ajeno → 404; MEMBER permitido).

### Contrato real de `GET /pull?since=<cursor>`

- Respuesta: `{ changes: [{ entity, id, operation, payload, updatedAt }], nextCursor }`.
- `entity`: `product`, `inventory_item`, `inventory_movement`.
- `operation`: `UPSERT` o `DELETE`. Productos y lotes borrados lógicamente viajan como `DELETE` con el payload completo (incluido `deletedAt` no nulo). Los movimientos siempre son `UPSERT`.
- `payload`: DTO completo del recurso; `ProductResponse` incluye `deletedAt` desde este tramo.
- `updatedAt`: `updated_at` en productos/lotes; `created_at` en movimientos.
- Cursor opaco base64url con la tupla `(timestamp, entidad, id)`. Entidades ordenadas alfabéticamente: `inventory_item` < `inventory_movement` < `product`. Se devuelven solo filas estrictamente posteriores al cursor; `since` vacío/ausente hace pull completo inicial. Un pull sin cambios devuelve el mismo `nextCursor` recibido (o `null` si era el primero); un cursor inválido responde 400 (`error.invalid.sync.cursor`). Sin paginación.
- Aislamiento y consistencia: el pull bloquea la fila del hogar mientras lee las tres tablas; las escrituras de inventario (REST y sync) también bloquean el hogar y obtienen la hora con `DatabaseClock` (`clock_timestamp()`), de modo que el orden de timestamps coincide con el orden de commit.

### Contrato real de `POST /push`

- Cuerpo: `{ changes: [{ entity, id, operation: UPSERT|DELETE, payload }] }`.
- Respuesta: `{ results: [{ entity, id, status: APPLIED|REJECTED, reason? }] }` en el mismo orden. `reason` solo aparece si hay rechazo.
- Códigos de `reason`: `INVALID_PAYLOAD`, `NOT_FOUND`, `PRODUCT_HAS_ACTIVE_ITEMS`, `MOVEMENT_IMMUTABLE`. Son códigos para traducir en la app, no texto libre.
- Cada cambio se aplica en su propia transacción, en el orden recibido; un rechazo hace rollback solo de ese cambio y no tumba los demás. El push no reordena: el orden correcto (upserts → movimientos → borrados hijos → borrados padres) lo debe enviar la app.
- `product` / `inventory_item`:
  - `UPSERT` reutiliza las validaciones de la Fase 1 **sin crear movimientos**. Revive filas borradas lógicamente (última escritura gana). Un lote cuyo producto está borrado lógicamente se rechaza con `NOT_FOUND` salvo que el producto se haya revivido antes en el mismo push. Un UPSERT idéntico no toca `updated_at`.
  - `DELETE` es borrado lógico idempotente (ya borrado → APPLIED). Producto con lotes activos → `REJECTED` + `PRODUCT_HAS_ACTIVE_ITEMS`. Producto/lote inexistente o de otro hogar → `NOT_FOUND`.
- `inventory_movement`:
  - `UPSERT` inserta el movimiento con el UUID del cambio. Payload: `{ itemId, type, quantityDelta, fromLocation, toLocation, reason }` (campos extra como `userId`/`createdAt` se ignoran). `userId` = autor de la petición y `createdAt` = hora del servidor. Reglas iguales a los CHECK de la tabla: `ADD` delta > 0; `CONSUME`/`DISCARD` delta < 0; `ADJUST` delta no nulo; `MOVE` sin delta, con `fromLocation`/`toLocation` no nulos y distintos; `OPEN`/`THAW` sin delta; `DISCARD` exige `reason`.
  - Si el UUID ya existe en el mismo hogar se responde APPLIED sin cambios. Si el lote no pertenece al hogar o el UUID pertenece a otro hogar → `NOT_FOUND`. `DELETE` → `MOVEMENT_IMMUTABLE`.
- Auditoría: `created_at`, `updated_at`, `updated_by`, `user_id` los pone siempre el servidor; el payload no los controla. `reason` del resultado del push no es lo mismo que el texto opcional `reason` de un movimiento `DISCARD`.

### Tests existentes

`SyncCursorTest` (4) y `SyncIntegrationTest` (8): pull inicial e incremental con altas/ediciones/borrados lógicos, empates de timestamp con cursor, push idempotente tras reintento, lote aplicado sin movimiento automático, movimiento duplicado/ajeno/borrado rechazado, rechazo parcial, revivir borrados, 404 entre hogares, MEMBER permitido y cursor inválido 400. Backend completo: **63 tests en verde**.

> `/sync` no se usa en 2b; lo consume el motor del tramo 2d.

---

## Tramo 2b — Base de la app (COMPLETADO)

**Objetivo:** convertir el esqueleto de Expo en una app real con SQLite, sesión segura, red, tema, i18n y pantallas mínimas de autenticación y hogar. **No** incluye pantallas de inventario, casos de uso de inventario ni motor de sincronización.

### Dependencias y build

- Nativas (instalar con `npx expo install`, verificando compatibilidad con SDK 58 en la documentación oficial): `expo-sqlite`, `expo-secure-store`, `expo-localization` y una librería de conectividad (`expo-network` o NetInfo; decidir según la API de esa versión).
- JS: `drizzle-orm` (+ `drizzle-kit` en dev), `@tanstack/react-query`, `zustand`, `react-native-paper`, `i18next`, `react-i18next`.
- Revisar si hace falta `@expo/vector-icons` para Paper.
- **No** instalar `expo-notifications`, `expo-camera` ni `expo-background-task` en esta fase.
- Agrupar todas las librerías nativas y hacer **un único EAS development build nuevo** después (el build actual no las incluye).

### Estructura

```
mobile/src/core/{database,network,sync,i18n,ui,util}
mobile/src/features/{auth,household,inventory}/{ui,domain,data}
mobile/app/  # rutas finas de expo-router que importan pantallas de src/features
```

Sustituir la plantilla de tabs/modal de ejemplo por esta organización (`docs/02-arquitectura.md`).

### SQLite + Drizzle

- Esquema local espejo de `products`, `inventory_items` e `inventory_movements` con `household_id` y estado de sincronización (`pending_upsert`, `pending_delete`, `synced`). Además, dejar preparado lo que exige 2d: marca de **rechazado** (para no reintentar y dejar que el pull reconcilie) y una **revisión/versión local por fila** (para no marcar `synced` si la fila cambia con una petición en vuelo). Los movimientos pendientes se insertan y se marcan `synced` al subir; nunca se editan.
- Tablas locales extra: `households` (caché), `household_members` si hace falta para mostrar nombres y `sync_state` (`household_id`, cursor, última sincronización).
- Migraciones con Drizzle Kit generando SQL que aplica `expo-sqlite` al abrir la base; **verificar la API exacta de migraciones de la versión instalada**, no hacerlo de memoria.
- Fechas: `LocalDate` como texto `YYYY-MM-DD`; timestamps como ISO UTC. Sin lógica de caducidad.
- En 2b solo se crea el esquema y el arranque/migración de la base. Los casos de uso y repositorios de inventario son de 2c; pull/push es de 2d.

### Red y sesión

- Cliente API con `EXPO_PUBLIC_API_URL`; access y refresh token en `expo-secure-store` (nunca AsyncStorage).
- **Refresh serializado**: una sola petición de refresh a la vez. El refresh es rotatorio y dos 401 simultáneos con dos refresh podrían disparar la detección de reuso y cerrar la sesión. Probar refresh concurrente.
- TanStack Query solo para datos de red (login, hogares, sync); las pantallas de inventario (2c) leen exclusivamente de SQLite y se invalidan/reconsultan tras escrituras locales y pulls.
- Errores del backend (`ProblemDetail`) tratados con códigos traducibles.

### UI base

- React Native Paper Material 3 con tema claro/oscuro del sistema; i18n es/en con `expo-localization` y cero textos hardcodeados; `tsconfig` estricto sin `any` salvo justificación.

### Pantallas

- Login y registro.
- Lista/selección de hogar (con estado vacío), crear hogar, unirse con código, cerrar sesión.
- Gate de navegación: sin tokens → login; con tokens sin hogar seleccionado → selección de hogar; con hogar seleccionado → pantalla principal provisional (las tres vistas de inventario llegan en 2c).
- Los hogares se cachean en SQLite y se refrescan desde `GET /households` cuando hay conexión, para que el selector funcione sin red.

### Tests y criterio de "hecho"

- Tests de cliente API/refresh (incluido concurrente), i18n, validaciones de formularios y smoke tests de pantallas clave.
- `npm run lint`, `npx tsc --noEmit` y `npm test` en verde.
- La app arranca con el development build nuevo, permite registrarse/iniciar sesión, persiste la sesión de forma segura y refresca sin carreras, permite crear/unirse/seleccionar hogar y cachearlo sin red, aplica el gate, respeta tema e idioma y pasa lint + TypeScript + Jest.
- No entra: inventario offline (2c), motor de sync (2d), notificaciones/caducidad/cámara/background task.

### Implementado (resumen para 2c/2d)

- **Estructura:** `mobile/app/` solo rutas finas; `src/core/{database,i18n,network,ui}` y `src/features/{auth,household}/{ui,domain,data}`; `src/services.ts` como raíz de composición (core no importa features).
- **Dependencias finales:** nativas `expo-sqlite`, `expo-secure-store`, `expo-localization`, `expo-network`, `expo-crypto` (aún sin usar, reservado para UUID de 2c) y `@expo/vector-icons`; JS `drizzle-orm`, `@tanstack/react-query`, `zustand`, `react-native-paper`, `i18next`, `react-i18next`; dev `drizzle-kit`, `babel-plugin-inline-import`. `babel.config.js` con `inline-import` para los `.sql`. Node 22 en `.nvmrc`/`engines` (CI y EAS lo usan).
- **SQLite/Drizzle:** `src/core/database/schema.ts` con `households`, `app_settings`, `sync_state`, `products`, `inventory_items`, `inventory_movements`; migración `drizzle/0000_init.sql` generada con `npm run db:generate` y aplicada al abrir la app (`initializeDatabase`). Cantidades en enteros de milésimas: `products.min_quantity_milli`, `inventory_items.quantity_milli`, `inventory_movements.quantity_delta_milli`. Productos y lotes tienen `sync_status` (`SYNCED|PENDING_UPSERT|PENDING_DELETE|REJECTED`), `local_revision` (default 0) y `rejected_reason`; los movimientos solo `sync_status` (`SYNCED|PENDING_UPSERT|REJECTED`) y `rejected_reason`. **2c debe** incrementar `local_revision` y marcar `PENDING_UPSERT`/`PENDING_DELETE` en cada escritura local y poner `PENDING_UPSERT` a los movimientos nuevos; **2d** usará la revisión para no marcar `SYNCED` una fila modificada durante el push.
- **Red/sesión:** `TokenManager` (refresh single-flight; 401/400 limpia tokens; red/timeout/5xx conserva la sesión; sin refresh en arranque offline), `ApiClient` (Bearer, `Accept-Language`, timeout 15 s, 401 → refresh → un reintento, `ApiError` con códigos traducibles), `SecureTokenStorage` (access, refresh y `expiresAt` en SecureStore). `useSessionStore` (Zustand) orquesta bootstrap/login/registro/logout/selección; el logout y la sesión caducada limpian todas las tablas locales.
- **Hogares:** caché paginada (`size=100`) refrescada al entrar en el selector y al recuperar red (`expo-network`); `app_settings` guarda `active_household_id`; selección offline; sin tabla `household_members` todavía. Gate con `Stack.Protected`.
- **UI/i18n:** Paper MD3 claro/oscuro del sistema; i18n es/en con `expo-localization` y test de paridad de claves; formularios con validaciones puras en `domain/validation.ts`.
- **Tests:** 52 en 7 suites (`__tests__/`), con mocks globales en `jest.setup.js` y helper `test-utils/render.tsx` (QueryClient con `gcTime: 0` para no dejar timers abiertos). `npm run lint`, `npx tsc --noEmit`, `npm test -- --ci` en verde con Node 22.

---

## Tramo 2c — Inventario offline (COMPLETADO)

- **Dominio TS puro** en `features/inventory/domain`: tipos y enums iguales a la API (`Location`, `ItemState`, `ItemKind`, `Unit`, `ExpirySource`); casos de uso `createProduct`, `createItem`, `updateItem`, `deleteItem`, `moveItem`, `deleteProduct`; validaciones de formulario y generación de movimientos (`ADD` al crear, `ADJUST` al editar, `MOVE` al mover). Sin reglas de vida útil (Fase 3).
- **Repositorio local** (`features/inventory/data`): escrituras en transacción SQLite que actualizan la fila y la marcan pendiente + insertan el movimiento pendiente correspondiente; lecturas filtradas por hogar y ubicación. Si se borra localmente algo que nunca se había sincronizado, se borra la fila local y no se encola DELETE; si es un lote nunca sincronizado, eliminar también sus movimientos pendientes.
- **Pantallas:**
  - Tres vistas de inventario (Despensa, Nevera, Congelador) con pestañas o navegación equivalente; cabecera con hogar actual, indicador de sincronización y cambio de hogar.
  - Lista de lotes de la ubicación con caducidad visible, búsqueda básica y estado vacío.
  - Alta/edición de lote: producto existente o creación rápida de producto, cantidad, unidad, estado, caducidades manuales y notas/raciones para platos preparados.
  - Detalle/edición y borrado con confirmación; acción "mover" a otra ubicación (actualiza `location_since`; la caducidad no se recalcula en esta fase).
  - Gestión mínima de productos (crear/editar/borrar; el borrado con lotes activos muestra el error legible correspondiente).
- Todo funciona en modo avión: ninguna pantalla de inventario espera a la red.

### Precondiciones verificadas y decisiones para arrancar 2c

- **Base ya disponible de 2b:** esquema SQLite con `products`, `inventory_items`, `inventory_movements`, `sync_state` y `app_settings`; `expo-sqlite`, `expo-crypto` (UUID v4 con `Crypto.randomUUID()`) y Paper ya están en el development build; `useSessionStore` da `activeHouseholdId`; `householdRepository` cachea hogares; test-utils y `jest.setup.js` listos. **2c no añade librerías nativas** (no hace falta build nuevo de EAS; sí el APK actual ya instalado o en emulador).
- **Solo SQLite:** las pantallas y casos de uso de 2c leen y escriben exclusivamente en SQLite. No llamar a los endpoints REST `/products`, `/items` ni `/move` desde la app: son para Swagger/otros clientes y no generan movimientos en sync. El envío al servidor es de 2d.
- **Capas:** `features/inventory/domain` es TypeScript puro (sin React, Expo, Drizzle ni imports de `core/database`). El schema de `core/database/schema.ts` ya exporta constantes de enums (`UNITS`, `LOCATIONS`, etc.); definir los tipos de dominio en `features/inventory/domain` y mapear en `data`, sin que `core` importe `features`; añadir un test de paridad de valores con los del schema.
- **Identidad y auditoría local:** UUID v4 de producto, lote y movimiento con `expo-crypto`; `created_at`/`updated_at`/`location_since` ISO UTC local con `new Date().toISOString()` (el servidor los sobrescribe en 2d); `user_id` del movimiento se deja `NULL` en local (2b no cachea el id de usuario; el servidor lo pone en 2d). Fechas `YYYY-MM-DD`.
- **Cantidades:** convertir en la frontera de dominio/repositorio entre texto/número decimal y entero de milésimas (`*_milli`). Validaciones espejo del backend: cantidad `> 0` (máx. 9 enteros y 3 decimales), nombre de producto 1–120, barcode ≤ 64, `minQuantity > 0` si `isPriority`; lote `INGREDIENT` exige `productId` y `PREPARED_DISH` lo prohíbe; `expiresOn` y `expirySource` van juntos; `recipeRef` ≤ 255 y `portions` ≥ 1 solo en platos preparados. En 2c la UI de productos no toca prioridad/mínimo (se dejan `isPriority=false`, `minQuantityMilli=null`; es de Fase 4).
- **Caducidad manual:** si el usuario rellena `expiresOn`, guardar `expirySource='USER'`; `printedExpiry` es la fecha impresa opcional e independiente; si no hay caducidad, ambos (`expiresOn`, `expirySource`) van `null`. Sin reglas ni `RULE` en 2c. `move` no recalcula caducidad.
- **Escrituras (una transacción SQLite por caso de uso):**
  - Crear lote: `ADD` con `quantityDeltaMilli = +quantityMilli`, lote y movimiento `PENDING_UPSERT`.
  - Editar lote: `ADJUST` con delta `nueva - anterior` (puede ser 0 si solo cambian estado/fechas/notas); lote y movimiento `PENDING_UPSERT`. La edición no cambia la ubicación (se usa “mover”); el alta toma la ubicación de la pestaña activa.
  - Mover lote: `MOVE` sin delta, con `fromLocation`/`toLocation` distintos; actualiza `location` y `location_since` a ahora; lote `PENDING_UPSERT`, movimiento `PENDING_UPSERT`.
  - Toda escritura local incrementa `local_revision` (productos y lotes), pone `sync_status='PENDING_UPSERT'` y limpia `rejected_reason` (si se edita una fila rechazada, se reintenta en 2d). Los movimientos nunca se editan.
  - Borrar lote o producto **nunca sincronizado** (`sync_status='PENDING_UPSERT'`): borrado físico local, sin encolar `DELETE`; al borrar un lote nunca sincronizado se borran también sus movimientos pendientes (la FK en cascada ya ayuda). Si ya estaba sincronizado: `deleted_at=now`, `sync_status='PENDING_DELETE'`, `local_revision++`.
  - Borrar producto con lotes activos (`deleted_at IS NULL`): rechazar en local con error traducible, sin tocar la fila.
  - Creación rápida de producto desde el alta de lote: producto e lote en la misma transacción; `defaultUnit` del producto = unidad elegida; 2d enviará productos antes que lotes.
- **Pantallas:** sustituir el contenido provisional de `(app)/index` por el inventario con tres pestañas (Despensa/Nevera/Congelador); mantener acceso a cambio de hogar y logout. Cabecera con hogar activo e indicador provisional de sync (pendientes en SQLite / sin conexión / al día); 2d lo sustituirá por el estado real del motor. Textos en `es`/`en` (paridad obligatoria), validaciones en `domain`, estados vacíos y de error cuidados, `testID` en controles clave.
- **Tests:** dominio puro exhaustivo (conversión de milésimas, validaciones, movimientos ADD/ADJUST/MOVE, reglas de borrado); pantallas con repositorio mockeado como en 2b; repositorio SQLite puede probarse con un fake/in-memory o validarse en el emulador (no añadir `better-sqlite3` ni otra nativa sin necesidad). `jest.setup.js` mockea `expo-sqlite` globalmente: si un test necesita el mock, ajustarlo en el propio test. Mantener `gcTime: 0` en el QueryClient de `test-utils/render.tsx` y cerrar/limpiar suscripciones para que Jest termine sin `--forceExit`.
- **Entorno de prueba:** emulador `Medium_Phone_API_37.0` operativo; para usarlo poner `EXPO_PUBLIC_API_URL=http://10.0.2.2:8080/api/v1` en `mobile/.env` y arrancar Metro con `npx expo start --clear` (Node 22 vía `.nvmrc`). Instalar el APK actual con `adb install -r` y abrir la app; 2c solo cambia JS, así que no hay que recompilar EAS.

### Implementado (resumen para 2d)

- **Dominio TS puro** (`src/features/inventory/domain`): `types.ts` (enums + entidades + contrato `InventoryStore` + `InventoryContext`), `quantity.ts` (texto decimal ↔ milésimas con límites 9 enteros/3 decimales), `validation.ts` (formularios de producto y lote, fechas razonables, reglas INGREDIENT/PREPARED_DISH, normalización a input), `errors.ts` (`InventoryError` con clave i18next), `useCases.ts` (`createProduct`, `updateProduct`, `deleteProduct`, `createItem`, `updateItem`, `moveItem`, `deleteItem`), `queries.ts` (búsqueda/orden y estado provisional de sync) y `labels.ts`. Sin imports de React/Expo/Drizzle/core.
- **Repositorio SQLite** (`features/inventory/data`): `inventoryStore.ts` + `mappers.ts`; lecturas filtradas por hogar/ubicación y `countPendingChanges`; cada escritura en `db.transaction` (crear/editar/mover/borrar lote, crear/editar producto, creación rápida producto+lote+movimiento). `services.ts` añade `getInventoryStore()` e `inventoryContext` (`now` ISO UTC y `newId` con `Crypto.randomUUID()`).
- **UI** (`features/inventory/ui`): `InventoryScreen` sustituye a `HomeScreen` en `(app)/index` (hogar, indicador provisional de sync, cambio de hogar, logout, productos, tres pestañas, búsqueda, vacío, lista con caducidad); `ItemFormScreen` (`ItemNewScreen`/`ItemEditScreen`, rutas `item/new` e `item/[id]`) con producto existente/creación rápida, cantidad/unidad/estado, fechas manuales, notas/raciones de platos, mover y borrar con confirmación inline; `ProductsScreen` en `/products` con alta/edición/borrado y error legible de producto con lotes activos. Pestaña activa en `inventoryUiStore` (Zustand en memoria); tras guardar/mover/borrar se vuelve atrás y `useFocusEffect` recarga desde SQLite. Sin llamadas de red en inventario.
- **Tests:** `inventory-domain.test.ts` (paridad de enums con el schema, cantidades, validaciones, casos de uso y reglas de borrado), `inventory-mappers.test.ts`, `inventory-screens.test.tsx` (con `test-utils/memoryInventoryStore.ts` y repositorio mockeado) y el resto de suites previas: **106 tests, 10 suites**. `npm run lint`, `npx tsc --noEmit` y `npm test -- --ci` en verde con Node 22.
- **Decisiones/nota para 2d:** el indicador de sync cuenta filas no `SYNCED` (incluidas `REJECTED` y `PENDING_DELETE`). La regla de borrado físico se aplica a `sync_status='PENDING_UPSERT'` tal como pide el documento; una fila sincronizada editada localmente también queda `PENDING_UPSERT`, así que conviene revisar en 2d si hace falta distinguir "nunca sincronizada" de "editada pendiente de push" antes de borrarla (si no, el pull podría resucitarla).

---

## Tramo 2d — Motor de sincronización (COMPLETADO)

> Plan revisado tras 2c. El contrato real de 2a está verificado contra `SyncService` y los DTOs del backend; lo que sigue manda sobre resúmenes anteriores.

### Decisiones y ajustes previos obligatorios

- **Corregir la regla de borrado “nunca sincronizado” antes del motor.** En 2c se usa `sync_status='PENDING_UPSERT'` como sinónimo de “nunca sincronizado”, pero una fila ya sincronizada que se edita también pasa a `PENDING_UPSERT`. Si se borra antes del push se borraría físicamente sin enviar `DELETE` y el pull posterior podría resucitarla.
  - Añadir una migración Drizzle (0001) con una marca de fila conocida por el servidor en `products` e `inventory_items` (p. ej. `ever_synced`/`server_synced`, boolean/integer, default `false`).
  - `deleteItem`/`deleteProduct` harán borrado físico solo si la fila **nunca ha estado** en el servidor; si ya se sincronizó alguna vez, siempre `deleted_at=now` + `sync_status='PENDING_DELETE'` + `local_revision++`.
  - El motor marcará `ever_synced=true` al aplicar un pull o confirmar un push `APPLIED`; las filas locales creadas en 2c quedan con `false` por defecto. Actualizar domain/types, mappers, store SQLite, `MemoryInventoryStore` y tests.
- **Capas:** `core/` no importa `features/` (regla de 2b). El motor de sync de inventario vivirá en `features/inventory/data/sync/` (cliente de sync, repositorio SQLite de sync, motor y estado), con `services.ts` como raíz de composición. `core/sync` no se usa para lógica que dependa de tipos/mappers de inventario.
- **Contrato de repositorio de sync:** ampliar el contrato local (o crear `SyncRepository` aparte implementado sobre Drizzle y sobre `MemoryInventoryStore`) con:
  - lectura de pendientes en orden de push y con snapshot de `local_revision`;
  - lectura/escritura del cursor y `lastSyncedAt` de `sync_state` por hogar;
  - aplicación de pull en una única transacción SQLite (cambios + cursor);
  - marcado de resultados de push comprobando que la fila sigue existiendo y con la misma revisión;
  - consulta de filas rechazadas y limpieza de fantasmas tras el pull completo.
- **Conversión de cantidades en la frontera de sync (milésimas ↔ decimal):**
  - El dominio local usa `*Milli`; el backend usa `BigDecimal` (`quantity`, `quantityDelta`, `minQuantity`).
  - Hace falta un conversor con signo/cero/null para `quantityDelta` (negativo en `CONSUME`/`DISCARD`, `0` permitido en `ADJUST`, `null` en `MOVE`/`OPEN`/`THAW`); el `parseQuantityToMilli` actual solo acepta positivos.
  - En push enviar decimal exacto (preferible string decimal; verificar con un test que Jackson lo deserializa a `BigDecimal`, o número seguro) y en pull convertir número/string JSON pasando por texto, sin pasar por coma flotante intermedia.
  - Mapeo exacto verificado: producto push `catalogFoodId, name, barcode, defaultUnit, isPriority, minQuantity`; lote push `productId, kind, quantity, unit, location, state, purchasedOn, printedExpiry, expiresOn, expirySource, recipeRef, portions`; movimiento push `itemId, type, quantityDelta, fromLocation, toLocation, reason`; producto/lote pull incluyen `deletedAt`; movimiento pull incluye `id, itemId, userId, type, quantityDelta, fromLocation, toLocation, reason, createdAt`. En `DELETE` el payload puede ir `null` (el backend no lo lee).
  - `ProductResponse.minQuantity` y demás decimales llegan como número JSON; los `Instant` como ISO UTC y las fechas como `YYYY-MM-DD`.
- **Separar escrituras locales de las del motor:** las pantallas de 2c llaman a los casos de uso sobre `getInventoryStore()`; no hay evento para el debounce. Añadir un notificador de cambios locales en el store (se dispara en escrituras de UI, con `householdId`) que alimente el scheduler. Las escrituras del motor (pull/push) deben escribir directamente en SQLite sin notificar, sin incrementar `local_revision` y dejando `SYNCED` + `rejectedReason=null`; si no, se genera un bucle pull → save → sync.
- **`local_revision`:**
  - se resetea a `0` al quedar una fila `SYNCED` (push `APPLIED` o pull aplicado);
  - en push se guarda la revisión enviada; un `APPLIED` solo marca `SYNCED` si la fila sigue existiendo con la misma revisión y estado pendiente;
  - un `REJECTED` solo se aplica si la revisión no cambió mientras la petición estaba en vuelo; si cambió, la fila sigue pendiente para el siguiente push;
  - para movimientos (sin `local_revision`), marcar `SYNCED`/`REJECTED` solo si sigue `PENDING_UPSERT`.

### Funcionamiento del motor

- **`push(householdId)`:** recoge pendientes en orden: productos upsert → lotes upsert → movimientos `PENDING_UPSERT` → borrados de lotes → borrados de productos. Envía `{ changes: [...] }` a `POST /households/{hid}/sync/push`. Correlaciona `results` por orden y valida `entity`/`id`; un error HTTP/red/timeout **no** marca rechazados ni toca estados. No hace push si no hay pendientes.
- **`pull(householdId)`:** llama a `GET /households/{hid}/sync/pull` con `since` solo si hay cursor guardado (omitirlo en pull completo; `encodeURIComponent` del cursor). Aplica todos los cambios en una transacción SQLite y actualiza cursor/`lastSyncedAt` en la misma transacción.
  - No pisa filas `PENDING_UPSERT`/`PENDING_DELETE`; sí puede sobrescribir `REJECTED` y `SYNCED`.
  - `DELETE` de producto/lote se aplica como borrado lógico local conservando la fila (payload completo con `deletedAt`), no como borrado físico.
  - Movimientos con UUID ya existente se ignoran idempotentemente; si un movimiento llega para un lote que no existe localmente, se salta sin romper el pull.
  - El servidor devuelve filas en el límite del cursor (`>=` + filtro estricto), así que aplicar cambios debe ser idempotente.
  - Si el cursor guardado es inválido (400 del backend), limpiar el cursor y reintentar una vez como pull completo.
  - Si el hogar/sesión desaparece durante la petición (logout/expiración), descartar la respuesta sin escribir ni resucitar datos.
- **Orden del ciclo:** push (si hay pendientes) y después pull para traer cambios propios confirmados y de otros dispositivos. Mutex por hogar: una sola sincronización por hogar a la vez. Si llega un trigger mientras hay una sincronización en curso, marcar una pasada pendiente para repetirla al terminar (no perder el cambio).
- **Rechazados (`REJECTED`):** no se reintentan en el siguiente push. Como el pull incremental no devuelve filas del servidor que no cambiaron, **ante cualquier resultado `REJECTED` hay que forzar un pull completo** (vaciar cursor o llamar sin `since`):
  - las filas `REJECTED` que devuelve el servidor se sobrescriben con el estado del servidor y pasan a `SYNCED`;
  - las filas `REJECTED` locales que el servidor no devuelve en el pull completo son fantasmas que el servidor no conoce: borrarlas en local (producto/lote y, en cascada, sus movimientos pendientes; movimientos rechazados sueltos también), y mostrar el aviso discreto correspondiente si afecta a algo visible;
  - caso típico: `PRODUCT_HAS_ACTIVE_ITEMS` al borrar un producto → el pull completo devuelve el producto activo y restaura su estado local.
- **Indicador de estado:** basado en SQLite + estado del motor: `sincronizado / cambios pendientes / sin conexión / sincronizando / error`. Los `REJECTED` no cuentan como pendientes infinitos; si quedan, mostrar aviso discreto. `lastSyncedAt` solo se actualiza al completar el ciclo con éxito.
- **Disparadores:** al iniciar sesión/entrar o cambiar de hogar (estado de `useSessionStore`), al volver a primer plano (`AppState`), al recuperar conectividad (`expo-network` listener, limpiando la suscripción), tras cambios locales con debounce, y con gesto manual de refresco (añadir `RefreshControl`/propiedad de refresco a `ScreenContainer` o botón equivalente en `InventoryScreen`). Sin background task ni WebSockets. Evitar suscripciones duplicadas por Fast Refresh/montajes.

### Tests de 2d

- Con `MemoryInventoryStore` ampliado (cursor, pendientes, rechazados, `everSynced`) y reloj/IDs deterministas:
  - orden de push (productos → lotes → movimientos → borrados de lotes → borrados de productos) y omisión de push vacío;
  - pull inicial, incremental, idempotencia en el límite del cursor, `DELETE` lógico, movimientos duplicados y movimiento de lote desconocido;
  - cursor/`lastSyncedAt` actualizados en la misma transacción y recuperación de cursor inválido;
  - edición durante push en vuelo (no marcar `SYNCED`), resultado `REJECTED` con revisión cambiada y reset de `local_revision`;
  - rechazo → pull completo que reconcilia una fila existente y limpia una fantasma; `PRODUCT_HAS_ACTIVE_ITEMS` restaurando el producto;
  - borrado local de fila nunca sincronizada (borrado físico) vs. fila ya sincronizada editada y borrada (borrado lógico con `DELETE` en push);
  - conversión decimal firmada/cero/null (incluido `minQuantity`, `quantity`, `quantityDelta`);
  - mutex por hogar, trigger durante sync que programa segunda pasada, debounce del notificador local y que las escrituras de pull no disparan sync;
  - estado del indicador y aviso de rechazados; logout/sesión caducada durante sync sin escribir datos.
- Consume el contrato ya implementado en 2a (ver arriba): `reason` como códigos, UPSERT que revive filas borradas, DELETE idempotente, movimientos append-only y errores de validación por cambio.

### Implementado (resumen para 2e)

- **Esquema/dominio:** migración Drizzle `0001_lame_silver_sable.sql` con `ever_synced` (boolean, default `false`) en `products` e `inventory_items`; `Product`/`InventoryItem` añaden `everSynced`; `deleteProduct`/`deleteItem` hacen borrado físico solo si `!everSynced` y lógico (`PENDING_DELETE`) si ya se sincronizó. `countPendingChanges` cuenta solo `PENDING_UPSERT`/`PENDING_DELETE` (sin `REJECTED`) y se añade `countRejectedChanges`.
- **Módulo `features/inventory/data/sync/`:** `syncTypes.ts` (contratos), `wire.ts` (decimales con signo/cero/null por texto, mapeo exacto de payloads y parseo validado de pull/push), `syncApi.ts` (rutas, `encodeURIComponent` del `since`, 400 → `invalid_cursor`), `syncRepository.ts` (Drizzle; `SyncRepository`), `syncEngine.ts`, `syncStateStore.ts` (Zustand + `deriveSyncIndicatorStatus`) y `syncScheduler.ts` (debounce configurable). `MemoryInventoryStore` implementa también `SyncRepository` (cursor, pendientes, rechazados, fantasmas).
- **Motor:** mutex por hogar con repetición si llega un trigger durante el ciclo; push en orden contractual y sin push vacío; `APPLIED`/`REJECTED` solo si la fila sigue existiendo con la misma revisión y estado (movimientos: solo si sigue `PENDING_UPSERT`); `local_revision` a 0 y `everSynced=true` al quedar `SYNCED`; error de red/HTTP no marca filas; pull en una transacción (cambios + cursor + `lastSyncedAt`), no pisa pendientes, sí `REJECTED`/`SYNCED`, aplica `DELETE` lógico, ignora movimientos duplicados y de lote desconocido, recupera cursor inválido limpiándolo y reintentando sin `since` una vez, y descarta respuestas si el hogar desapareció. Cualquier rechazo (o `REJECTED` residual) fuerza pull completo; las filas `REJECTED` no devueltas se borran como fantasmas (lote con sus movimientos) y se muestra un aviso discreto.
- **Notificador y disparadores:** `withLocalChangeNotifier` envuelve el store de UI (las escrituras del motor van por `SyncRepository` y no notifican); `SyncScheduler.notifyLocalChange` aplica debounce y `triggerNow` ignora si no hay red. `useSyncTriggers` (en `(app)/_layout`) dispara al entrar/cambiar de hogar, al volver a primer plano (`AppState`) y al recuperar red (`addNetworkStateListener`, con limpieza). `InventoryScreen` ofrece `RefreshControl` vía `ScreenContainer`, indicador real es/en y aviso de rechazados. `sessionStore` cancela timers y limpia el estado del motor al cerrar/expirar/limpiar sesión.
- **Backend:** test unitario `SyncPayloadDeserializationTest` que verifica que Jackson acepta strings decimales en `quantityDelta`, `minQuantity` y `quantity` (`BigDecimal`). No hubo cambios en código de producción del backend.
- **Tests app:** 136 en verde en 11 suites (nueva `inventory-sync.test.ts`), `npm run lint` y `npx tsc --noEmit` limpios con Node 22. Queda para 2e la prueba E2E en el emulador contra el backend y `mvn verify`.

---

## Tramo 2e — Verificación y cierre (SIGUIENTE)

- Backend: `mvn verify` en verde con Docker Desktop arrancado (los tests de integración usan Testcontainers); deben pasar **64 tests** (los 63 de 2a + `SyncPayloadDeserializationTest`).
- App: `npm run lint`, `npm run typecheck` (`npx tsc --noEmit`) y `npm test -- --ci` en verde con Node 22. Probar en el emulador `Medium_Phone_API_37.0` con el **development build actual**: 2c y 2d no añadieron librerías nativas, así que solo hace falta un build nuevo de EAS si el emulador no tiene instalado el build de 2b o se añade una nativa (si hace falta reinstalar el APK actual: `adb install -r`). Backend local con `docker compose up` y `mobile/.env` apuntando a `http://10.0.2.2:8080/api/v1` (sin regla de firewall). Comprobar que la migración `0001` (`ever_synced`) se aplica sobre una instalación existente sin perder datos. Las pruebas en móvil físico se reservan para el final del desarrollo.
- Flujo manual mínimo:
  - Dos clientes en el mismo hogar: dos móviles/cuentas o móvil + curl/Swagger contra la API (no hay frontend web). Con curl/Swagger usar `GET /sync/pull` para ver lo que subió el móvil, o los endpoints REST para crear un cambio ajeno (recordar que las escrituras REST sí generan movimientos en servidor; las de sync no).
  - En modo avión: crear, editar y mover lotes; borrar un lote **que ya estuviera sincronizado** (un lote creado offline y borrado antes de sincronizar se borra solo en local y nunca llegó al servidor: es el comportamiento esperado con `everSynced`).
  - Al recuperar red: el indicador pasa por sincronizando → al día; los cambios aparecen en el otro cliente y un cambio ajeno aparece tras pull (pull-to-refresh o volver a primer plano).
  - Idempotencia: repetir sync/push o cortar la red a mitad y reintentar; nada se duplica (los movimientos conservan su UUID y los upserts son idempotentes).
  - Comprobar el aviso discreto de rechazados y la reconciliación, p. ej. con `PRODUCT_HAS_ACTIVE_ITEMS` al intentar borrar un producto que tiene lotes activos.
- Criterio de "hecho": dos clientes (dos cuentas/móviles, o móvil + curl/Swagger contra la API) en el mismo hogar; el móvil en modo avión crea, edita, mueve y borra lotes; al recuperar red se sincronizan y el otro cliente los ve; un cambio ajeno aparece tras pull; nada se duplica al reintentar.
- Actualizar `AGENTS.md` con estado y decisiones; proponer commit final y etiqueta **`v0.3`**.

### Verificado en 2e

- Backend: `mvn verify` con 64 tests en verde (incluido `SyncPayloadDeserializationTest`; en Windows se normalizaron los finales de línea con `mvn spotless:apply`, sin cambio de contenido).
- App (Node 22): `npm run lint`, `npx tsc --noEmit` y `npm test -- --ci` en verde (136 tests, 11 suites).
- E2E manual: según la política de pruebas acordada, se usó el emulador `Medium_Phone_API_37.0` con el development build de EAS del 20-dic (nativas de 2b) y el backend local en Docker. Dos usuarios en el mismo hogar (móvil + API REST). Modo avión: alta, edición, movimiento y borrado de lotes (físico si nunca se sincronizó; lógico si ya estaba en servidor) y borrado de producto. Al recuperar red: indicador `Offline · N pending → Up to date`, cambios subidos y visibles para el otro cliente, cambio ajeno incorporado tras pull, todo sin duplicaciones. Idempotencia comprobada repitiendo sincronizaciones y reenviando el mismo `sync/push`: `APPLIED` sin duplicar filas ni modificar `updatedAt`. Rechazo `PRODUCT_HAS_ACTIVE_ITEMS` con aviso discreto y reconciliación por pull completo (un sync posterior limpia el aviso). Migración `0001` aplicada sobre una base `0000` existente con datos: se conservaron las filas y el pendiente antiguo se subió correctamente.
- Observación para fases futuras: el aviso de rechazados desaparece con el siguiente sync automático; valorar si conviene hacerlo persistente hasta que el usuario lo descarte. El alta rápida de producto + lote offline, seguida de borrar solo el lote, deja el producto como pendiente y lo sube sin lotes (coherente con las reglas actuales).

---

## Riesgos a vigilar

- Las librerías nativas obligan a un build nuevo de EAS: agrupar todas las nativas en un único build.
- El refresh rotatorio es sensible a carreras: probar refresh concurrente.
- Verificar en la documentación oficial de Drizzle/expo-sqlite la API de migraciones y de transacciones de la versión instalada, no de memoria.
- Node 26 local vs Node 22 en CI: si aparece diferencia, valorar `.nvmrc` y `engines` en `mobile/`.
- No meter lógica de caducidad ni notificaciones en esta fase: son Fase 3.
- La diferencia entre el contrato de sync de 2a y lo que asuma la app en 2d es una fuente típica de bugs: el pull entrega `DELETE` con payload completo y `updatedAt` de movimientos = `createdAt`; el push solo entiende los códigos de `reason` documentados arriba.
