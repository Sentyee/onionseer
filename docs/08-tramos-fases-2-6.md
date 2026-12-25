# Fases 2–6 — Decisiones, contratos y verificación por tramos

> Documento consolidado de las Fases 2, 3, 4, 5 y 6 (tramos 2a–2e, 3a–3c, 4a–4c, 5a–5b y 6a–6d), todas **completadas**. Sustituye a los antiguos planes separados por fase. El estado global y el siguiente paso están en `docs/07-fases.md` y `AGENTS.md`; el modelo de datos, la caducidad y la API vigentes están en `docs/03-modelo-datos.md`, `docs/04-caducidad.md` y `docs/05-api.md`.
>
> Regla de trabajo histórica: un tramo por sesión, con plan breve y OK antes de escribir código, tests en cada tramo y explicación al cerrar. El criterio de "hecho" de cada fase está en `docs/07-fases.md`.
>
> La Fase 7 (tickets) tiene su propio plan en `docs/12-fase-7-tramos.md`.

## Estado y política de pruebas

- **Fase 2:** 2a–2e completados. Backend con sync pull/push; app offline-first con inventario, motor de sincronización, migración `ever_synced` y verificación E2E en emulador.
- **Fase 3:** 3a–3c completados. Catálogo y reglas, motor de caducidad, acciones de lote, notificaciones FCM, preferencias y job programado.
- **Fase 4:** 4a–4c completados. Consumir/descartar, prioritarios, backend de lista de la compra, lista offline-first, compra y recálculo automático.
- **Fase 5:** 5a–5b completados. Backend de códigos de barras con Open Food Facts y caché Caffeine; app con escáner `expo-camera`, flujo local-first y fallback manual. El build con `expo-camera` quedó pendiente de instalar para la prueba con cámara física.
- **Fase 6:** 6a–6d completados. Configuración nutricional cacheada, motor semanal de equilibrio con paridad backend, pantalla Dieta, detalle local, avisos y sugerencias de compra `DIET_SUGGESTION`; cierre `v0.7`.
- **Pruebas de la app:** durante el desarrollo se usan el emulador Android (por ejemplo `Medium_Phone_API_37.0`) y el backend local vía `http://10.0.2.2:8080/api/v1` en `mobile/.env`; las pruebas en móvil físico se reservan para el final del desarrollo.
- **Node:** 22 LTS fijado en `mobile/.nvmrc`/`engines` y CI/EAS. Si algo difiere con otra versión local, comprobar primero esa diferencia.
- **Nativas/EAS:** 2c, 2d, 3a, 3b y toda la Fase 4 no añadieron librerías nativas. 3c añadió `expo-notifications`; 5b añadió `expo-camera`; la Fase 6 no añadió librerías nativas. El build nuevo que incluirá `expo-camera` se hará en la Fase 7a junto a la librería OCR y `expo-image-picker`.

---

# Fase 2 — App base y sincronización

## Decisiones cerradas

- **Alcance de la app:** login/registro, selección de hogar, creación de hogar y unión por código, gate de navegación, tema e i18n; inventario offline en tres ubicaciones (Despensa, Nevera, Congelador) con alta/edición/borrado de lotes y productos y acción de mover. En la Fase 2 la caducidad era manual; el motor de caducidad llegó en la Fase 3.
- **Stack de la app:** Expo Router + React Native Paper (MD3), TanStack Query solo para red, Zustand para sesión/estado local, i18next es/en con `expo-localization`, SQLite + Drizzle con migraciones en `drizzle/` importadas con `babel-plugin-inline-import`.
- **Red y sesión:** `TokenManager` serializa el refresh (una sola promesa en vuelo) para evitar carreras con el refresh rotatorio; un 401/400 del refresh limpia tokens y SQLite, mientras red/timeout/5xx conserva la sesión; el arranque offline no intenta refrescar. `ApiClient` reintenta una vez tras 401, envía `Accept-Language` y mapea ProblemDetail a códigos traducibles. Tokens en `expo-secure-store`, nunca en AsyncStorage.
- **Hogares en local:** se cachean en SQLite y se refrescan paginando `GET /households?size=100` al entrar o recuperar red; `app_settings` guarda el hogar activo para poder seleccionar sin red. El logout o la sesión caducada limpian las tablas locales del usuario/hogares; el catálogo global de solo lectura se conserva.
- **Inventario offline:** `features/inventory/domain` es TypeScript puro (enums con test de paridad con el schema, validaciones espejo del backend, casos de uso y movimientos `ADD`/`ADJUST`/`MOVE`); `features/inventory/data` implementa el repositorio Drizzle en una transacción síncrona por escritura. Cantidades como enteros en milésimas (`*_milli`). Las pantallas leen solo de SQLite: `InventoryScreen`, `ItemFormScreen` y `ProductsScreen`.
- **Modelo local de sync:** tablas `products`, `inventory_items` e `inventory_movements` (más `households`, `app_settings`, `sync_state`). `sync_status` (`SYNCED|PENDING_UPSERT|PENDING_DELETE|REJECTED`), `local_revision` y `rejected_reason` en productos/lotes; los movimientos son inmutables (sin `local_revision` ni `PENDING_DELETE`). La migración `0001` añadió `ever_synced` para distinguir una fila nunca enviada de una ya sincronizada y editada.
- **Conflictos:** última escritura que llega al servidor gana. Un rechazo no se reintenta; se marca y el pull reconcilia con el estado del servidor.

## Contrato real de sincronización (2a)

Endpoints bajo `/api/v1/households/{hid}/sync`, con `HouseholdAccess` (hogar ajeno → 404; MEMBER permitido).

### `GET /pull?since=<cursor>`

- Respuesta: `{ changes: [{ entity, id, operation, payload, updatedAt }], nextCursor }`.
- Entidades: `inventory_item`, `inventory_movement`, `product` y, desde la Fase 4, `shopping_item`; orden alfabético para el desempate.
- `operation`: `UPSERT` o `DELETE`. Productos, lotes y `shopping_item` borrados lógicamente viajan como `DELETE` con el payload completo (incluido `deletedAt`); los movimientos siempre son `UPSERT`.
- `payload`: DTO completo del recurso. `ProductResponse` incluye `deletedAt`.
- `updatedAt`: `updated_at` en productos, lotes y lista; `created_at` en movimientos.
- Cursor opaco base64url con la tupla `(timestamp, entidad, id)`; se compara estrictamente mayor que el cursor recibido. Un pull sin cambios devuelve el mismo `nextCursor` (o `null` si era el inicial); un cursor inválido responde 400 (`error.invalid.sync.cursor`). Sin paginación.
- Consistencia: el pull bloquea la fila del hogar mientras lee; las escrituras de inventario/lista (REST y sync) también bloquean el hogar y obtienen la hora con `DatabaseClock` (`clock_timestamp()` de PostgreSQL) antes de escribir, para que el orden de timestamps coincida con el de commit.

### `POST /push`

- Cuerpo: `{ changes: [{ entity, id, operation: UPSERT|DELETE, payload }] }`.
- Respuesta: `{ results: [{ entity, id, status: APPLIED|REJECTED, reason? }] }` en el mismo orden.
- Códigos de `reason`: `INVALID_PAYLOAD`, `NOT_FOUND`, `PRODUCT_HAS_ACTIVE_ITEMS`, `MOVEMENT_IMMUTABLE`, `SHOPPING_ITEM_DUPLICATE`, `SHOPPING_ITEM_IMMUTABLE`. Son códigos estables que la app traduce, no texto libre.
- Cada cambio se aplica en su propia transacción (`TransactionTemplate`) en el orden recibido; un rechazo hace rollback solo de ese cambio. El cliente envía el orden correcto: **productos UPSERT → lotes UPSERT → movimientos → lotes DELETE → shopping UPSERT → shopping DELETE → productos DELETE**.
- `product` / `inventory_item`:
  - `UPSERT` reutiliza las validaciones REST **sin crear movimientos**. Revive filas borradas lógicamente (LWW). Un lote cuyo producto está borrado se rechaza con `NOT_FOUND` salvo que el producto se haya revivido antes en el mismo push. Un UPSERT idéntico no toca `updated_at`.
  - `DELETE` es borrado lógico idempotente (ya borrado → `APPLIED`). Producto con lotes activos → `REJECTED` + `PRODUCT_HAS_ACTIVE_ITEMS`. Recurso inexistente o de otro hogar → `NOT_FOUND`.
- `inventory_movement`:
  - `UPSERT` inserta el movimiento con el UUID del cambio y payload `{ itemId, type, quantityDelta, fromLocation, toLocation, reason }`; campos extra como `userId`/`createdAt` se ignoran. `userId` = autor de la petición y `createdAt` = hora del servidor. Reglas espejo de los CHECK: `ADD` delta > 0; `CONSUME`/`DISCARD` delta < 0; `ADJUST` no nulo; `MOVE` sin delta y con ubicaciones distintas; `OPEN`/`THAW` sin delta; `DISCARD` exige `reason`.
  - UUID repetido en el mismo hogar → `APPLIED` sin cambios; lote ajeno/inexistente o UUID de otro hogar → `NOT_FOUND`. `DELETE` → `MOVEMENT_IMMUTABLE`.
- Auditoría: `created_at`, `updated_at`, `updated_by` y `user_id` los fija siempre el servidor; el payload no los controla.

## Motor de sincronización en la app (2d)

- **Ubicación:** todo el motor vive en `features/inventory/data/sync/`: `syncTypes.ts`, `wire.ts` (decimales ↔ milésimas pasando por texto, con signo/cero/null; en push se envían strings decimales que Jackson acepta como `BigDecimal`), `syncApi.ts` (`encodeURIComponent` del cursor; 400 → `invalid_cursor`), `syncRepository.ts` (Drizzle), `syncEngine.ts`, `syncStateStore.ts` (Zustand) y `syncScheduler.ts`. `MemoryInventoryStore` implementa también `SyncRepository` para tests.
- **Persistencia:** `applyPushResults` comprueba que la fila sigue existiendo y con la misma `local_revision`/estado antes de marcarla; `APPLIED` deja `SYNCED`, `local_revision = 0`, `rejectedReason = null` y `everSynced = true`. `applyPull` aplica cambios + cursor + `lastSyncedAt` en una única transacción SQLite.
- **Ciclo:** mutex por hogar; si llega un trigger mientras hay una sincronización en curso se programa una segunda pasada. Orden: push (si hay pendientes) y después pull. Un error de red/HTTP/timeout no marca filas ni toca estados. Si el hogar/sesión desaparece durante la petición (logout/expiración), se descarta la respuesta sin escribir ni resucitar datos.
- **Rechazados:** un `REJECTED` o un rechazado residual forza un **pull completo** (sin `since`); las filas `REJECTED` locales que el servidor no devuelve se limpian como fantasmas (lote con sus movimientos) y se muestra un aviso discreto. Las escrituras del pull no disparan sync ni incrementan `local_revision`.
- **Cursor inválido:** si el cursor guardado da 400, se limpia y se reintenta una vez como pull completo.
- **Notificador y disparadores:** `withLocalChangeNotifier` envuelve el store de UI y avisa al scheduler (las escrituras del motor no notifican); debounce configurable. `useSyncTriggers` dispara al iniciar sesión/entrar o cambiar de hogar, al volver a primer plano (`AppState`), al recuperar red (`addNetworkStateListener` con limpieza) y `InventoryScreen` ofrece refresco manual (`RefreshControl`). `sessionStore` cancela timers y limpia el estado del motor al cerrar/expirar.
- **Indicador:** `deriveSyncIndicatorStatus` distingue `synced / pending / offline / syncing / error`; `REJECTED` no cuenta como pendiente (`countPendingChanges` excluye `REJECTED`; existe `countRejectedChanges`).
- **Borrado local:** si una fila nunca llegó al servidor (`!everSynced`) se borra físicamente (un lote también borra sus movimientos pendientes); si ya se sincronizó alguna vez, pasa a `PENDING_DELETE`.

## Implementación y verificación por tramos

- **2b (base de la app):** dependencias nativas `expo-sqlite`, `expo-secure-store`, `expo-localization`, `expo-network`, `expo-crypto` y `@expo/vector-icons`; JS `drizzle-orm`, `@tanstack/react-query`, `zustand`, `react-native-paper`, `i18next`, `react-i18next`; SQLite con migración `0000_init.sql`; cliente API, token manager, sesión, hogares cacheados, tema/i18n y pantallas de auth/hogar. 52 tests en verde al cerrar el tramo.
- **2c (inventario offline):** dominio puro, repositorio SQLite transaccional, pantallas de los tres inventarios, alta/edición/movimiento/borrado de lotes y CRUD de productos; sin librerías nativas ni migraciones nuevas; 106 tests en 10 suites.
- **2d (sync):** migración `0001_lame_silver_sable.sql` (`ever_synced`), todo el motor en `features/inventory/data/sync/`, notificador, scheduler, estado real del indicador y `RefreshControl`; 136 tests en 11 suites (`inventory-sync.test.ts` nueva), lint y `tsc` limpios.
- **2e (cierre):** backend con `mvn verify` (64 tests, incluido `SyncPayloadDeserializationTest`); app con Node 22 (lint, `tsc` y 136 tests). E2E manual en emulador con dos clientes (app + API REST): modo avión con alta/edición/movimiento/borrado de lotes y productos, pull de cambios ajenos, idempotencia al repetir sync/push, rechazo `PRODUCT_HAS_ACTIVE_ITEMS` con aviso y reconciliación por pull completo, y migración `0001` aplicada sobre una base `0000` existente conservando filas y subiendo el pendiente antiguo. Observaciones: el aviso de rechazados desaparece con el siguiente sync automático; el alta rápida de producto+lote offline seguida de borrar el lote deja el producto pendiente y se sube sin lotes (comportamiento derivado de las reglas).

---

# Fase 3 — Caducidad inteligente y notificaciones

## Decisiones de caducidad

### Datos y fechas
- `purchased_on`, `printed_expiry` y `expires_on` son fechas sin hora (`YYYY-MM-DD`).
- `location_since`, `opened_at` y `thawed_at` son instantes UTC. Para sumar días se convierten a fecha local usando la **zona horaria del hogar** (`households.timezone`), no UTC ni la del dispositivo.
- La aritmética es por días naturales sobre `YYYY-MM-DD` (sin horas); tests cubren fin de año, bisiesto y cambio de hora, y que el resultado no dependa de la zona del dispositivo.
- `opened_at` y `thawed_at` son columnas opcionales (V6, migración Drizzle `0003`) y no se rellenan inventando fechas en filas antiguas: si faltan, el cálculo devuelve "sin fecha calculable" y se pide fecha manual.

### Reglas de vida útil
- Tabla `shelf_life_rules`: `food_id` **o** `food_group` (exactamente uno), `location` (`PANTRY|FRIDGE|FREEZER`, `NULL` solo para reglas `THAWED`), `state` (`SEALED|OPENED|THAWED`), `days > 0`, notas opcionales es/en.
- Búsqueda: primero regla del alimento (`food_catalog.id` del producto); si no existe, regla del grupo. Dentro de cada nivel se exige la combinación exacta de ubicación y estado; para `THAWED` la ubicación es irrelevante.
- Seed en `V5__catalog_and_shelf_life.sql`: 200 alimentos con UUID fijos y 127 reglas (63 de grupo y 64 específicas, incluidas las de Calabaza), con `created_at`/`updated_at` fijados a `2026-01-01T00:00:00Z`. Para futuros cambios del seed, las reglas actualizadas deben llevar `updated_at` posterior para que el incremental por `since` las detecte.
- **Regla ausente:** nunca se inventa ni se usa un valor por defecto. El cálculo devuelve "sin fecha calculable" y la UI avisa y pide fecha manual; el usuario puede dejarla vacía si no la sabe. Si hay `printed_expiry`, la UI puede mostrarla como referencia, pero no se da por calculada sin regla.

### Cálculo por situación

| Situación | Fecha y origen |
|---|---|
| `SEALED` en `PANTRY`/`FRIDGE`, con `printed_expiry` | `printed_expiry` (`PRINTED`) |
| `SEALED` en `PANTRY`/`FRIDGE`, sin fecha impresa | `purchased_on` (o día de alta si falta) + regla `(alimento/grupo, ubicación, SEALED)` (`RULE`) |
| `OPENED` en `PANTRY`/`FRIDGE` | menor entre `printed_expiry` (si existe) y `fecha(opened_at) + regla (alimento/grupo, ubicación, OPENED)`; `PRINTED` si gana la impresa (empate incluido), `RULE` si gana la regla; sin regla → pedir fecha |
| En `FREEZER` (`SEALED` u `OPENED`) | `fecha(location_since) + regla (alimento/grupo, FREEZER, estado)`; **ignora** `printed_expiry` (`RULE`). Congelar reinicia la vida útil desde el día que se congela |
| `THAWED` | `fecha(thawed_at) + regla (alimento/grupo, THAWED)` (1-2 días; `RULE`); manda sobre la ubicación mientras el estado sea `THAWED` y no se recalcula al moverlo a Nevera/Despensa; aviso de no recongelar sin cocinar |
| Plato preparado (`PREPARED_DISH`) | grupo `PLATO_PREPARADO`; fecha base de creación/ubicación actual (`location_since`) o congelación/descongelación según estado |
| Editado a mano | `expires_on` fijado por el usuario (`USER`); se conserva hasta que cambie ubicación o estado (`move`, `open`, `thaw`), que recalculan y lo sustituyen |

- **Alta:** si el usuario no toca la fecha, se calcula; si la toca, se guarda `USER`.
- **Edición:** si el usuario modifica la fecha se guarda `USER`; si no la toca y el origen era `PRINTED`/`RULE`, se recalcula con los campos editados; si era `USER`, se mantiene. Editar no cambia la ubicación.
- **Mover:** actualiza `location_since` y recalcula salvo estado `THAWED`; mover a `FREEZER` reinicia la caducidad e ignora la fecha impresa.
- **Abrir:** solo desde `SEALED` (en Despensa/Nevera en la UI); estado `OPENED`, fija `opened_at` y recalcula.
- **Descongelar:** solo desde `FREEZER` y si no está ya `THAWED`; estado `THAWED`, fija `thawed_at`, no cambia la ubicación y fija la fecha con la regla de descongelado.
- **Consumir/descartar:** no recalculan caducidad (reducen cantidad y disparan el recálculo de la lista de la compra; ver Fase 4).
- **Seguridad alimentaria:** la UI indica que las duraciones son estimaciones y que hay que comprobar aspecto y olor, especialmente en platos preparados, abiertos o descongelados.

### Selección de alimento y sugerencia
- El producto puede enlazarse a un alimento del catálogo (`catalog_food_id`) o quedar sin catálogo (producto personalizado). La app cachea el catálogo y busca offline por `name_es`/`name_en` normalizando mayúsculas, acentos y tokens.
- Mientras se escribe el nombre, la app sugiere un alimento si hay coincidencia clara (p. ej. “Leche Pascual desnatada” → `Leche`, “Calabaza de mi huerto” → `Calabaza`). Si no, lo deja vacío y no inventa.
- La sugerencia es siempre editable o quitable. Una elección manual del usuario no se sobrescribe al seguir escribiendo ni al editar un producto que ya tiene `catalog_food_id`; en el formulario se ve si el vínculo es sugerido o manual. Sin catálogo sincronizado se comporta como producto personalizado.

### Servidor y sync
- El servidor no aplica reglas ni recalcula fechas: guarda `expires_on`/`expiry_source`/`opened_at`/`thawed_at` y valida cordura (rango 2000..hoy+50 años, `expires_on >= purchased_on`, pares `expires_on`/`expiry_source`, timestamps válidos).
- `open`/`thaw` por REST fijan su timestamp con `DatabaseClock`; `PUT /items/{id}` y `sync/push` aceptan los campos aditivos y `sync/pull` los devuelve. Los movimientos `OPEN`/`THAW` viajan como eventos nuevos del cliente en sync, igual que `ADD`/`ADJUST`/`MOVE`.

## Decisiones de notificaciones (3c)

- **Tablas:** `notification_preferences` (PK `user_id + household_id`; `days_before_default` 1..30, por defecto 3; `daily_summary` por defecto `false`; `summary_time` `HH:mm`, por defecto `09:00`) y `notification_log` (registro por usuario/hogar/lote/tipo/día local del hogar; índices únicos parciales para `EXPIRING` y `DAILY_SUMMARY`).
- **Endpoints:** `POST/DELETE /users/me/devices` con `{fcmToken}` (204, upsert atómico de `last_seen`, baja solo del usuario autenticado, token ≤512); `GET/PUT /households/{hid}/notification-preferences` (cualquier miembro; no-miembro 404; GET sin fila devuelve defaults sin crearla; PUT valida y normaliza omitidos a defaults).
- **Job del servidor:** `NotificationScheduler` cada 15 min por defecto (`NOTIFICATIONS_JOB_CRON`, `-` desactiva) invoca `NotificationJobService`, que usa la zona horaria del hogar. Envía alertas `EXPIRING` a partir de `NOTIFICATIONS_EXPIRING_TIME` (09:00 local por defecto) a los miembros con token registrado según su umbral (`hoy <= expires_on <= hoy + daysBefore`), y un `DAILY_SUMMARY` por usuario a su `summaryTime` cuando está activo y hay algo que resumir. Deduplica en `notification_log`, no notifica lotes borrados y elimina tokens inválidos/no registrados que devuelve FCM. Un fallo en un hogar/token no aborta al resto.
- **PushSender:** interfaz propia con `FirebasePushSender` (Firebase Admin 9.9.0, excluido `jackson-dataformat-xml` para no romper la negociación JSON de ProblemDetail) y `NoopPushSender`. Modo `auto` (por defecto): Firebase si hay credenciales, Noop fuera de `prod` si faltan; en perfil `prod` o modo `firebase` falla el arranque si faltan. Credenciales por entorno: `FIREBASE_CREDENTIALS_PATH` (JSON completo) o trío `FIREBASE_PROJECT_ID`/`FIREBASE_CLIENT_EMAIL`/`FIREBASE_PRIVATE_KEY` (construido con `ServiceAccountCredentials.fromPkcs8`, sin exigir `client_id`/`private_key_id`). Nunca en git.
- **App:** `expo-notifications` con canal `reminders`; `PushNotificationService` pide permiso una vez por instalación (con `canAskAgain`, porque Android 13+ devuelve `denied` antes de preguntar), registra/da de baja el token, renueva el token y da de baja el dispositivo al cerrar sesión; un fallo sin Firebase es controlado. `usePushNotifications` en `(app)/_layout`, handler de primer plano en el layout raíz y pantalla de preferencias accesible desde Inventario (carga/guardado contra la API con estados de carga/error/offline; no bloquea el inventario).
- **Aviso FCM silencioso de sync:** descartado en 3c; `expo-notifications` en Android no garantiza ejecutar código propio en segundo plano con la app cerrada y el pull explícito cubre la sincronización. FCM se usa solo para avisos visibles del servidor.

## Implementación y verificación por tramos

- **3a (catálogo y reglas):** backend con `V5__catalog_and_shelf_life.sql`, `GET /catalog/foods?q=` (búsqueda normalizada es/en sin acentos) y `GET /catalog/shelf-life-rules?since=` (incremento por `updated_at`; `since` inválido 400 `error.invalid.catalog.query`); app con migración Drizzle `0002_catalog_tables.sql` (`food_catalog`, `shelf_life_rules`, `catalog_sync_state`), búsqueda local y `CatalogSyncService` (descarga completa de alimentos y reglas con `since` incremental, una sola petición en vuelo, sin red no llama a la API, si falla una respuesta no escribe ni avanza el `since`). Disparadores en `(app)/_layout` al autenticarse/entrar o cambiar de hogar, volver a primer plano y recuperar red. 145 tests en 12 suites.
- **3b (motor de caducidad y acciones):** backend `V6__item_expiry_timestamps.sql`; app migración `0003_item_expiry_timestamps.sql` y motor puro `features/inventory/domain/expiry/expiry.ts` (`calculateExpiry`, `findShelfLifeRule`, `describeExpiry`, fechas locales con `Intl` según zona del hogar). Casos de uso con cálculo automático/`USER`/recalculado al mover/abrir/descongelar; `openItem`/`thawItem` con movimientos `OPEN`/`THAW`; `ProductInput.catalogFoodId` y `suggestFoodForProductName`; `CatalogFoodPicker` offline; formulario de lote con vista previa, edición manual y aviso de regla/timestamp ausente; acciones Abrir/Descongelar; marcas `caduca en N días`/`caducado` en lista y detalle. Bug corregido: el formulario ignora fechas incompletas mientras se escriben. 179 tests en 15 suites (`expiry.test.ts`, `food-suggestion.test.ts`, `inventory-expiry-use-cases.test.ts` nuevas).
- **3c (notificaciones):** backend `V7__notification_preferences_and_log.sql` y todo el flujo de preferencias/tokens/job; app `expo-notifications` + plugin, `app.config.js` con `android.googleServicesFile` si existe `mobile/google-services.json` o `GOOGLE_SERVICES_JSON`, `features/notifications` y pantalla de preferencias. Backend 85 tests con `mvn verify`; app 201 tests en 17 suites con Node 22, lint y `tsc` limpios. Verificado en emulador: permiso concedido/denegado, preferencias, sugerencia editable, alta de Calabaza en Despensa, mover a Congelador ignora fecha impresa y recalcula, descongelar/mover conserva fecha y `thawedAt`, abrir recalcula con `openedAt`, sincronización comprobada por API/BD. Entrega real FCM verificada con Firebase (`google-services.json` y secreto de fichero en EAS, fuera de git; development build nuevo, token registrado, notificaciones `EXPIRING` y `DAILY_SUMMARY` recibidas en el canal `reminders` con deduplicación en `notification_log`).

---

# Fase 4 — Lista de la compra y prioritarios

## Decisiones cerradas

### Propiedad del cálculo automático
- **El cliente calcula y guarda los `AUTO_PRIORITY` offline** en SQLite como pendientes de sync, para que la lista se actualice al instante aunque se consuma, descarte o cambie un mínimo sin conexión.
- El servidor **replica la misma regla** en REST tras `consume`, `discard`, cambios de producto/lote, `buy` y `refresh`, para que la API sea coherente por sí sola.
- En **sync push** el servidor **no regenera** automáticos: acepta los `shopping_item` calculados por el cliente. Si dos clientes offline generan un automático distinto para el mismo producto, el índice único parcial rechaza el segundo (`SHOPPING_ITEM_DUPLICATE`); el motor hace pull completo y elimina el fantasma rechazado.

### Stock y unidades
- `minQuantity` se mide siempre en `product.defaultUnit`.
- `stock(producto)` = suma de `quantity` de lotes activos (`deleted_at IS NULL`) de tipo `INGREDIENTE` cuya `unit` sea exactamente `defaultUnit`, en todas las ubicaciones.
- Sin conversiones G↔KG ni ML↔L. Un lote con otra unidad no suma para el mínimo.
- Si un ítem tiene `product_id`, su unidad debe ser `product.defaultUnit`; un ítem manual sin producto puede usar cualquier unidad.

### Regla y ciclo de vida del automático
- Debe existir un `AUTO_PRIORITY` pendiente si y solo si el producto está activo, es prioritario y `stock < minQuantity`.
- Cantidad = `minQuantity - stock`; unidad = `defaultUnit`; nombre = nombre del producto; `source = AUTO_PRIORITY`; `status = PENDING`.
- Si hay un pendiente no automático del mismo producto (`MANUAL`; `DIET_SUGGESTION` en Fase 6; `RECIPE` reservado sin uso), manda el manual y no se crea ni actualiza el automático. El índice único parcial garantiza un solo pendiente por producto.
- Si el automático existe y cambia el stock por debajo del mínimo, se actualiza su cantidad conservando el UUID. Si el stock llega al mínimo, el producto deja de ser prioritario o se borra, el automático pendiente se borra (lógico si ya se sincronizó; físico si nunca salió).
- Editar un `AUTO_PRIORITY` (nombre o cantidad) lo convierte en `MANUAL` para que el recálculo no pise la edición.
- Borrar un automático no lo recrea en el acto; sí en el siguiente cambio de stock/prioridad o al pulsar "recalcular".
- Al marcar comprado, el ítem pasa a `BOUGHT` (historial de solo lectura, sin UI en Fase 4). Si tras ingresar el lote el producto sigue por debajo del mínimo, el recálculo crea un nuevo `AUTO_PRIORITY` por lo que falte.
- En SQLite, el cambio de inventario y los cambios de `shopping_items` se guardan en la **misma transacción**.
- Disparadores del recálculo: `createItem`, `updateItem`, `consumeItem`, `discardItem`, `deleteItem`, `buyShoppingItem`, alta/edición/borrado de producto y `refresh`. `move`, `open` y `thaw` no cambian la cantidad total y no recalculan.
- El pull no recalcula: los cambios llegan ya resueltos por el servidor (REST) o por el cliente que los originó (sync).

## Modelo, API y sync

- **Migración `V8__shopping_list.sql`:** `shopping_items` con UUID de cliente, FK de hogar y FK compuesta `(product_id, household_id)` a `products`; `added_by`/`bought_by`/`updated_by` con `ON DELETE SET NULL`; `quantity > 0`; `BOUGHT` exige `bought_at` y `PENDING` lo prohíbe; `AUTO_PRIORITY` exige `product_id`; índice único parcial `(product_id) WHERE status = 'PENDING' AND deleted_at IS NULL`; índice `(household_id, updated_at)` para el pull.
- **Endpoints** (cualquier miembro; recurso ajeno 404; bloqueo de la fila del hogar antes de escribir para el cursor):
  - `GET /shopping-items?status=PENDING` paginado; por defecto solo pendientes (`BOUGHT` para historial).
  - `PUT /shopping-items/{id}` upsert manual (`source = MANUAL`; editar un `AUTO_PRIORITY` lo pasa a `MANUAL`) y `DELETE /shopping-items/{id}` borrado lógico. Un `BOUGHT` no se edita ni se borra (409).
  - `POST /shopping-items/{id}/buy`: body con UUID del lote, cantidad real, ubicación, fechas/`expirySource` calculados por el cliente y `productId` o `newProduct` si el ítem no tenía producto. En una transacción crea el producto si hace falta, crea el lote `INGREDIENTE` `SEALED`, movimiento `ADD`, marca `BOUGHT` con `boughtAt`/`boughtBy` del servidor y asigna `productId` al ítem; después recalcula. Cualquier fallo revierte toda la compra.
  - `POST /shopping/refresh`: recalcula todos los automáticos y devuelve 204 (idempotente sin cambios reales).
  - `GET /shopping/diet-suggestions`: diferido a la Fase 6.
- **REST existente:** `consume`, `discard`, `PUT/DELETE` de lote y cambios de producto recalculan la lista automática en la misma transacción. Inventario expone consultas de solo lectura (productos prioritarios y stock) e invoca un puerto de recálculo (`ShoppingRecalculationPort`) implementado por `shopping`; ArchUnit verifica que no se usen repositorios de otro módulo.
- **Sync:** entidad `shopping_item` en pull/push. Orden de push del cliente: productos UPSERT → lotes UPSERT → movimientos → lotes DELETE → shopping UPSERT → shopping DELETE → productos DELETE. El servidor fija `updated_at` y auditoría con el usuario autenticado; en pull se aplica LWW respetando filas locales pendientes y se limpian fantasmas rechazados. Rechazos: `SHOPPING_ITEM_DUPLICATE` (duplicado pendiente del mismo producto) y `SHOPPING_ITEM_IMMUTABLE` (edición/borrado de `BOUGHT`). El borrado de producto cancela los automáticos pendientes del producto y deja los manuales como snapshot.

## Implementación y verificación por tramos

- **4a (consumir/tirar/prioritarios en la app):** `consumeItem`/`discardItem` en dominio (movimientos `CONSUME`/`DISCARD`, motivo obligatorio 1..255 en descarte, reducción parcial `PENDING_UPSERT`, agotado sincronizado `PENDING_DELETE` con movimiento, nunca sincronizado borrado físico; error `insufficient_quantity`); UI en detalle de lote (cantidad precargada, validaciones, vuelta atrás al agotar) y `ProductsScreen` con interruptor prioritario/mínimo en unidad por defecto, validación y etiqueta. Textos es/en. 220 tests en 18 suites.
- **4b (backend de lista):** migración `V8__shopping_list.sql` y módulo `shopping` (`ShoppingService`, `ShoppingController`, `ShoppingRecalculator`, entidad/enums/mapper/repositorio/DTOs/errores). Endpoints de lista, compra atómica y refresh; puerto de recálculo invocado por inventario; sync `shopping_item` con orden, auditoría, rechazos y limpieza de automáticos al borrar producto. Errores REST `error.invalid.shopping.data` (400), `error.shopping.item.duplicate` e `error.shopping.item.immutable` (409) con textos es/en. ArchUnit añade reglas para `shopping`/`inventory`. **94 tests** en verde con `mvn verify` y Spotless limpio.
- **4c (lista offline-first en la app):** migración Drizzle `0004_shopping_items.sql`; dominio puro en `features/shopping/domain` (`planAutoPriorityRecalculation`/`recalculateAutoPriorityItems`, CRUD manual, `buyShoppingItem` con producto existente o creación rápida, ubicación obligatoria, lote `INGREDIENTE` `SEALED` + `ADD`, caducidad con el motor de la Fase 3 y aviso de regla ausente, marca `BOUGHT` y recálculo); `AppStore` + `runInTransaction` comparten transacción SQLite entre inventario y lista y el recálculo es atómico en los casos de uso de inventario/producto; `withLocalChangeNotifier` notifica una vez tras confirmar; sync `shopping_item` en `syncTypes`/`wire`/`syncRepository`/`MemoryInventoryStore` con pull LWW, fantasmas y rechazos; `ShoppingScreen` en `/shopping` (pendientes con origen, alta/edición/borrado con confirmación, recalcular, compra con ubicación/cantidad/producto/catálogo/vista previa de caducidad, estados vacío/error/offline y textos es/en). **250 tests en verde en 22 suites** con Node 22, lint y `tsc` limpios; backend 94 tests con `mvn verify`.
- **Verificación manual de cierre (4b/4c):** en el emulador con el development build actual (sin rebuild EAS) y backend Docker reconstruido: migración `0004` aplicada sobre base SQLite existente; el cliente API creó un producto prioritario de 2 L y un lote de 1 L que la app trajo por pull; en modo avión, consumir el último lote dejó `Offline · 3 pending` y añadió al instante `Leche 4c · 2 L · Automático`; al volver la red se sincronizaron movimiento `CONSUME`, `DELETE` del lote y `AUTO_PRIORITY` con un único pendiente del mismo UUID en la API; editar el automático a 1,5 L lo pasó a `MANUAL` y `POST /shopping/refresh` no creó otro; comprar en Despensa (1,5 L) creó el lote y un nuevo automático de 0,5 L, sacó el comprado de pendientes y `Recalcular` en la app fue idempotente; el formulario mostró el aviso de regla ausente. Sin librerías nativas nuevas ni cambios de backend en 4c.

---

# Fase 5 — Código de barras y catálogo ampliado (tramos 5a–5b)

> Plan acordado antes de implementar la Fase 5. El estado global está en `docs/07-fases.md`.
> La etiqueta de cierre de la fase es **`v0.6`**.

## Alcance y decisiones cerradas

- **Escáner con `expo-camera`** (librería nativa: requiere un development build nuevo de EAS) y consulta a **Open Food Facts vía backend con caché**.
- **Flujo acordado:** botón “Escanear” en inventario → buscar primero en SQLite por código entre los productos activos del hogar → si existe, abrir nuevo lote con ese producto → si no existe, consultar `GET /api/v1/barcodes/{code}` y abrir nuevo lote con producto nuevo precargado (nombre, código, unidad por defecto, grupo y alimento si se puede) → si no está en OFF, no hay red o falla el backend, abrir creación manual con el código precargado y un aviso claro.
- **Offline-first:** la consulta a OFF solo rellena el formulario; el guardado sigue siendo local + sync. La app nunca usa la respuesta de OFF como estado del inventario.
- **“Catálogo ampliado”:** traducir categorías de Open Food Facts a `food_group` de la app y, cuando la coincidencia es clara, a un alimento concreto del catálogo (para reglas de caducidad y análisis de dieta). Si no hay coincidencia clara, dejar vacío; no inventar categoría, grupo ni alimento.
- **`products.food_group` opcional y aditivo:** migración backend `V9` y migración Drizzle `0005` (5b). Si el producto tiene `catalog_food_id`, el grupo se deriva del alimento del catálogo; si no, se usa `products.food_group` como respaldo para las reglas por grupo.
- **Ampliación del seed:** no es un tramo propio. Si al verificar con productos reales falta algún alimento o regla (conservas, embutidos, salsas...), se añade de forma puntual; las reglas nuevas deben llevar `updated_at` posterior a `2026-01-01` para que el sync incremental las detecte. Si no falta nada, no se toca el catálogo.
- **Cierre:** etiqueta **`v0.6`** (corrección respecto al `v0.5` propuesto inicialmente).

## Tramo 5a — Backend: búsqueda por código, caché y mapeo

### Datos

- `V9__product_food_group.sql`: `products.food_group VARCHAR(20)` nullable con CHECK de los grupos existentes.
- `ProductResponse` y payload de producto (REST y sync) incorporan `foodGroup` opcional.
- Al escribir un producto: si llega `catalogFoodId`, se valida que exista y el grupo almacenado se deriva del alimento; si llega `foodGroup` a la vez y no coincide, se rechaza con 400. Si no hay `catalogFoodId`, se valida el grupo contra la lista permitida. Los productos antiguos quedan con `food_group NULL` sin migración de datos.

### Proveedor y caché

- Interfaz propia en `catalog/client` (`BarcodeProductProvider`) con implementación Open Food Facts v3 (`RestClient`, timeouts de conexión/lectura, `User-Agent` configurable, URL base configurable, campos mínimos: nombres es/en/genérico, marca, categorías y unidad de cantidad).
- Configuración por entorno (`application.yml` / variables): `OPENFOODFACTS_BASE_URL`, `OPENFOODFACTS_USER_AGENT`, timeouts y TTL/tamaño de caché.
- Caché Caffeine en `BarcodeCache`: clave solo código; TTL para encontrados y TTL más corto para “no encontrado” (caché negativa); tamaño máximo; no cachear errores del proveedor; una sola carga por código (single-flight de Caffeine). En memoria por instancia.
- Respuesta OFF 404 o sin nombre → no encontrado. 429/5xx, timeout o error de red → error controlado del proveedor (503).

### Endpoint

`GET /api/v1/barcodes/{code}` (requiere sesión; no depende del hogar):

- Código válido: 8–14 dígitos (`trim` de espacios exteriores); si no, `400` `error.invalid.barcode`.
- `200`: `{ barcode, name, brand, defaultUnit, foodGroup, catalogFoodId }`
  - `name`: nombre localizado según `Accept-Language` (`product_name_es`/`product_name_en` con fallback a `product_name`), recortado a 120 caracteres.
  - `brand`: marca opcional de OFF o `null`.
  - `defaultUnit`: inferida de `product_quantity_unit` (`g`→`G`, `kg`→`KG`, `ml`→`ML`, `l`→`L`); por defecto `UNIT`.
  - `foodGroup` y `catalogFoodId`: mapeo determinista y testeado de `categories_tags` al grupo de la app y, si es posible, a un alimento concreto (por nombre del producto y reglas de categorías); `null` si no hay coincidencia clara.
- `404` `error.barcode.not.found`: OFF no conoce el código o no tiene nombre utilizable.
- `503` `error.barcode.provider.unavailable`: fallo/timeout/límite del proveedor.
- Textos es/en en `messages_*.properties`; OpenAPI documenta el endpoint.

### Tests

- Unitarios: validación de código, selección de nombre por idioma, inferencia de unidad, mapeo de categorías y coincidencia por nombre, caché (acierto, TTL positivo/negativo con reloj inyectable, errores no cacheados, una sola carga).
- Proveedor con `MockRestServiceServer`: parseo v3, 404, 429/5xx, timeout/error de red; nunca se llama a OFF real.
- Integración con `@MockitoBean` del proveedor: 401 sin sesión, 200 localizado, 404, 503, 400, caché; además producto con `foodGroup` (crear/actualizar/derivar de catálogo/grupo inválido/sync).
- ArchUnit se mantiene (sin accesos a repositorios de otro módulo).

### Hecho cuando

`mvn verify` pasa; con el backend local/Swagger una consulta devuelve nombre y categoría/grupo, repetirla sale de caché, un código desconocido devuelve 404, un código inválido 400 y una caída de OFF un 503 controlado.

### Implementación 5a (completada)

- **Migración `V9__product_food_group.sql`** y `foodGroup` en entidad, DTO, `PUT /products/{id}`, `newProduct` de la compra y payload de sync; validación cruzada con `catalogFoodId` y `sameDetails` para idempotencia real del push.
- **`catalog/client`:** `BarcodeProductProvider`, `ExternalBarcodeProduct`, `OpenFoodFactsBarcodeProvider` (v3, `RestClient` con timeouts, `User-Agent` obligatorio, solo campos necesarios, 404/sin nombre → vacío, 429/5xx/red → `BarcodeProviderUnavailableException`), `BarcodeProperties` y `BarcodeConfiguration`.
- **`catalog/service`:** `BarcodeCache` (Caffeine con `Expiry` por resultado, TTL positivo/negativo, máximo, single-flight; excepciones no cacheadas), `BarcodeService` (validación 8–14 dígitos, idioma, unidad inferida, mapeo de categorías) y `CatalogService.listFoodRefs/findFoodGroup`.
- **`catalog/domain`:** `FoodGroups`, `OffCategoryMapper` (reglas ordenadas de etiquetas OFF a grupo y alimento concreto), `CatalogFoodMatcher` (coincidencia por tokens espejo de la app y búsqueda exacta para el alimento por defecto de la categoría) y `CatalogFoodRef`.
- **`catalog/api`:** `GET /api/v1/barcodes/{code}` con `BarcodeResponse`; errores `error.invalid.barcode` (400), `error.barcode.not.found` (404) y `error.barcode.provider.unavailable` (503) con textos es/en.
- **Configuración:** sección `barcodes` en `application.yml`, variables en `docker-compose.yml` y `.env.example`, atribución ODbL en `README.md`.
- **Tests:** 6 clases nuevas (`OffCategoryMapperTest`, `CatalogFoodMatcherTest`, `BarcodeCacheTest`, `OpenFoodFactsBarcodeProviderTest`, `BarcodeServiceTest`, `BarcodeIntegrationTest`) y ampliación de `InventoryProductIntegrationTest` y `SyncIntegrationTest`. Backend **122 tests** en `mvn verify` (Spotless y ArchUnit incluidos). CLI de verificación manual: ejecutar backend con `docker compose up --build` y probar `GET /api/v1/barcodes/3017620422003` con un token (Swagger/curl) comprobando 200, repetición cacheada, 404 y 400; el proveedor HTTP se valida con `MockRestServiceServer` sin llamar a OFF real en tests.

## Tramo 5b — App: escáner, relleno y cierre (completado)

- `npx expo install expo-camera`, plugin sin audio/micrófono y **un** development build nuevo de EAS.
- Migración Drizzle `0005`: `products.food_group`; dominio de inventario, formularios, sync y motor de caducidad usando `food_group` como respaldo cuando no hay alimento concreto; paridad de tests.
- `features/scanner`: pantalla con `CameraView`, permisos (incluido denegado permanente), escaneo único con bloqueo, tipos `ean13`, `ean8`, `upc_a`, `upc_e`, cámara desmontada al salir.
- Flujo acordado de búsqueda local → backend → formulario precargado → fallback manual con código; reutilización de producto del hogar por código; textos es/en; estados de carga/error/offline; tests de dominio, API y pantalla con cámara mockeada.
- Verificación manual con productos reales (incluidos conservas/embutidos/salsas para detectar huecos) en emulador con el nuevo build y backend local. Si falta algún alimento/regla, ampliación puntual con migración nueva y `updated_at` posterior.
- Actualización de docs, `AGENTS.md`, README (atribución ODbL de Open Food Facts y variables de entorno), conteos de tests y cierre con commit y etiqueta **`v0.6`**.

### Implementación 5b (completada)

- **Dependencia y plugin nativo:** `npx expo install expo-camera` (`~58.0.15`) y plugin `["expo-camera", { "microphonePermission": false, "recordAudioAndroid": false }]` en `app.json` (sin permiso de micrófono ni `RECORD_AUDIO`); se generó un development build nuevo de EAS con el perfil `development`.
- **Datos locales y sync:** migración Drizzle `0005_products_food_group.sql` (+ snapshot, journal y `migrations.js`): `products.food_group` nullable con CHECK de los grupos, recreando `products` para conservar las filas existentes con `food_group = NULL`. `Product`/`ProductInput`, mappers, payload de sync pull/push, validación y formularios (`FoodGroupPicker`, `ProductsScreen`, `ItemFormScreen`, `ShoppingScreen`). Con `catalogFoodId`, el grupo se deriva del alimento del catálogo (y un grupo explícito distinto se rechaza); sin él, se valida y guarda el grupo opcional.
- **Caducidad:** `ExpiryInput.foodGroup` y `calculateExpiry` usan el grupo del alimento concreto si está en la caché local, `PLATO_PREPARADO` en platos y `products.food_group` como respaldo cuando no hay alimento concreto; propagado en los casos de uso de inventario y compra y en la vista previa de los formularios.
- **Escáner:** `features/scanner/domain/barcode.ts` (validación 8–14 dígitos, parseo de respuesta, búsqueda local entre productos activos del hogar y consulta remota con motivos `not_found`/`offline`/`unavailable`), `data/barcodeApi.ts` (`GET /barcodes/{code}` con `statusCodes` propios) y `ui/ScannerScreen.tsx` (`CameraView`, permisos con `canAskAgain` y denegado permanente con ajustes, escaneo único con bloqueo, tipos `ean13`/`ean8`/`upc_a`/`upc_e`, cámara desmontada al escanear/salir, estados de carga/error/offline). Ruta `app/(app)/scan.tsx` y botón «Escanear» en `InventoryScreen`.
- **Flujo de formulario:** `ItemFormScreen` acepta params de precarga (`productId`, `name`, `barcode`, `unit`, `catalogFoodId`, `foodGroup`) y `notice`; reutiliza el producto local, precarga el producto nuevo desde Open Food Facts o abre el alta manual con el código precargado y aviso claro. Textos es/en en `scanner.*` y `inventory.foodGroup.*`.
- **Tests:** nuevas suites `scanner-domain.test.ts`, `scanner-api.test.ts` y `scanner-screen.test.tsx` (cámara mockeada), más ampliaciones en `expiry.test.ts`, `inventory-expiry-use-cases.test.ts`, `inventory-sync.test.ts`, `inventory-screens.test.tsx` y mappers. App **279 tests en 25 suites** con Node 22 (`npm run lint`, `npx tsc --noEmit`, `npm test`); backend sin cambios (122 tests en `mvn verify`). La migración `0005` se validó ejecutando las migraciones locales sobre una base en memoria con una fila previa y comprobando el CHECK.
- **Verificación manual:** el development build de EAS terminó correctamente y el manifiesto del APK declara `android.permission.CAMERA` sin `RECORD_AUDIO`. El criterio con productos reales (conservas/embutidos/salsas) requiere cámara física y queda pendiente de una prueba manual con ese build; no se añadieron alimentos ni reglas al seed sin evidenciar huecos reales.

---

# Fase 6 — Dieta equilibrada (tramos 6a–6d)

> Plan acordado antes de implementar la Fase 6. El estado global está en `docs/07-fases.md`.
> La etiqueta de cierre de la fase es **`v0.7`**.

## Alcance y decisiones cerradas

- **Sin recetas ni proveedores externos.** Se descartan `RecipeProvider`, `recipe_cache`, los endpoints `/recipes/*`, la acción «cocinar», la traducción y la cuarta pestaña Recetas. No hay claves, cuotas ni atribuciones nuevas de recetas. El origen `RECIPE` de `shopping_items.source` queda reservado sin uso (se conserva por compatibilidad de esquema y sync).
- **La Fase 6 pasa a ser «Dieta equilibrada»** con análisis por grupos de alimentos (referencia tipo «plato saludable»). No se añaden tabla de nutrientes/vitaminas ni objetivos calóricos: la app muestra el equilibrio entre grupos (fruta, verdura, proteína, cereal, legumbre, lácteo, grasa, plato preparado y otros).
- **Objetivos y raciones como configuración del backend (no tabla).** Los objetivos por grupo, las equivalencias para convertir cantidades a raciones y la versión de la configuración viven en `application.yml`/variables de entorno. La app los cachea en SQLite para funcionar sin red.
- **Offline-first:** el análisis se calcula en la app desde SQLite con un dominio TypeScript puro. El backend replica las mismas reglas en `GET /households/{hid}/nutrition/balance?period=week` para paridad de API; las pantallas leen siempre de SQLite, nunca de la red.
- **Qué cuenta como consumo:** solo movimientos `CONSUME` (los `DISCARD` no cuentan). Los platos preparados consumidos cuentan como grupo `PLATO_PREPARADO` usando sus raciones/unidades; al no existir acción automática de cocinar no hay doble conteo con ingredientes. Los productos sin grupo resoluble se muestran como `SIN_CLASIFICAR`, sin inventar grupo.
- **Periodo y calendario:** la semana es la **semana natural lunes–domingo** en la zona horaria del hogar (`weekStart` = lunes local; límites 00:00 lunes a 23:59 domingo). El calendario permite consultar la semana en curso y hasta **4 semanas anteriores** (5 semanas visibles, ~1 mes atrás); `weekStart` debe ser lunes, no futuro y no anterior a 4 semanas antes de la semana actual. El objetivo es siempre el **objetivo semanal completo** (sin prorratear). En la semana en curso **no se avisa de déficit hasta el viernes**: de lunes a jueves el estado es `IN_PROGRESS`/sin aviso; desde el viernes se evalúa `LOW`/`BALANCED`/`HIGH` frente al objetivo semanal completo. Las semanas anteriores se muestran completas. Toda la aritmética de fechas es de calendario local (sin dividir milisegundos), contemplando años bisiestos, cambios de mes/año y cambios de hora.
- **Perfil dietético y alergias:** sin recetas no se usan para filtrar; se mantiene la API actual de `/users/me/dietary-profile` sin UI nueva ni migración de `diet_type` en esta fase.
- **Navegación:** la cuarta pestaña pasa a ser **Dieta** (sustituye a la reserva de Recetas). Se aplica la regla de estilo ya prevista para 4 pestañas con textos es/en y escalado.
- **Nativas/EAS:** no se prevén librerías nativas nuevas ni rebuild de EAS. La lista de la compra reutiliza `source = DIET_SUGGESTION`.
- **Sin atribución nueva:** no se integran datos externos; Licencias mantiene Figtree y Open Food Facts.

## Tramo 6a — Configuración nutricional local y contratos

### Backend
- Propiedades `nutrition` en `application.yml` (valores por defecto de desarrollo configurables por entorno): objetivos semanales por grupo, equivalencia de raciones por grupo/unidad (g, ml, unidad) y valores por defecto para `PLATO_PREPARADO`/`OTROS`.
- Endpoint de solo lectura `GET /api/v1/nutrition/targets` (requiere sesión; no depende del hogar) que devuelve `{ version, updatedAt, groups: [{ group, weeklyTargetRations, serving: { grams?, milliliters?, units? } }] }`; validación de configuración al arrancar (grupos conocidos, valores > 0) y textos de error es/en.
- Pruebas unitarias de propiedades/validación y test de integración del endpoint (401 sin sesión, 200, versión). Sin migración Flyway (no hay tabla nueva).

### App
- Tipos y validación espejo del catálogo de grupos (`FOOD_GROUPS`), parseo de la respuesta y servicio de caché de la configuración en SQLite (clave versionada en `app_settings` o tabla propia si se necesita; migración Drizzle aditiva solo si aplica).
- Disparadores de refresco con la misma política que el catálogo (al autenticar/entrar o cambiar de hogar, volver a primer plano y recuperar red), sin bloquear la UI y conservando la última configuración válida si falla la red; sin red y sin caché se muestra estado vacío controlado, nunca valores inventados.
- Tests de parseo, validación, caché y fallback sin red.

### Hecho cuando
La app arranca sin red con una configuración válida previamente cacheada; el endpoint devuelve la misma configuración y rechaza valores inválidos; `mvn verify` y los tests de la app pasan.

### Implementación 6a (completada)
- **Backend:** `nutrition.config` (`NutritionProperties`, `NutritionConfiguration`) con `nutrition.version`, `nutrition.updated-at` y los 9 grupos en `application.yml` (objetivos semanales: FRUTA 14, VERDURA 21, PROTEINA 7, CEREAL 14, LEGUMBRE 4, LACTEO 7, GRASA 7, PLATO_PREPARADO 3, OTROS 0; equivalencias de ración por grupo). `NutritionService` valida al arrancar (versión/fecha, grupos conocidos, sin duplicados, los 9 presentes, objetivo ≥ 0, ración con al menos una unidad positiva) y `GET /api/v1/nutrition/targets` devuelve `NutritionTargetsResponse` (requiere sesión; sin migración Flyway).
- **App:** `features/nutrition` con `domain/nutritionTargets.ts` (tipos, parseo espejo y validación de los 9 grupos sin duplicados), `data/nutritionApi.ts` (`GET /nutrition/targets`), `data/nutritionTargetsRepository.ts` (caché JSON validada en `app_settings`), `data/nutritionTargetsService.ts` (single-flight, sin red no llama a la API y devuelve caché, si la API falla no pisa la caché) y `ui/useNutritionTargetsSyncTriggers.ts` (mismos disparadores que el catálogo: sesión/hogar, primer plano y red), conectado en `services.ts` y `(app)/_layout.tsx`. Sin migración Drizzle ni librerías nativas.
- **Verificación:** backend **129 tests** en `mvn verify` (Spotless y ArchUnit incluidos; 5 unitarios de `NutritionService` y 2 de integración de `NutritionIntegrationTest` nuevos); app **320 tests en 29 suites** con Node 22 (`npm run lint`, `npx tsc --noEmit`, `npm test`; 8 tests nuevos en `nutrition-targets.test.ts`). Sin rebuild de EAS; la comprobación manual en emulador del arranque offline con caché queda para la verificación manual del tramo o de la fase.

## Tramo 6b — Motor de consumo y equilibrio (dominio puro + paridad backend)

### Dominio de la app (`features/nutrition/domain`, TypeScript puro)
- Cálculo de la semana natural lunes–domingo en la zona horaria del hogar (`weekStart` lunes local; límites 00:00–23:59 locales) con aritmética de calendario local, sin depender de la zona del dispositivo y sin operar con milisegundos; tests de años bisiestos (28/29 de febrero), fin de año, cambio de mes y cambios de hora.
- Agregación de movimientos `CONSUME` del hogar en el rango: resuelve el grupo por `product.catalogFoodId → food_catalog.food_group`, después `product.foodGroup`; `PREPARED_DISH` cuenta como `PLATO_PREPARADO` con sus `portions`/unidad; sin grupo resoluble → `SIN_CLASIFICAR`. Los `DISCARD` y movimientos ajenos al rango no cuentan.
- Conversión de cantidad consumida a raciones con la configuración de 6a: `KG↔G` y `L↔ML` exactos; `UNIT` según la equivalencia por grupo; cantidades no convertibles se informan como `SIN_CLASIFICAR`/no computable sin inventar densidades. Se documenta que son estimaciones.
- Resultado tipado: por grupo `{ group, rations, targetRations, status }`, más `unclassifiedRations`, totales y avisos; `status` es `LOW|BALANCED|HIGH` en semanas completas y en la semana en curso desde el viernes (día 5), y `IN_PROGRESS` de lunes a jueves (sin aviso de déficit); `targetRations` es siempre el objetivo semanal completo. Funciones puras testeadas (casos de grupos vacíos, platos preparados, productos sin catálogo, unidades mixtas, cambio de estado el viernes).

### Backend
- `GET /households/{hid}/nutrition/balance?weekStart=YYYY-MM-DD` (cualquier miembro; hogar ajeno 404; `weekStart` opcional con la semana actual por defecto; si no es lunes, es futuro o supera 4 semanas atrás → 400 `error.invalid.nutrition.period`) que calcula lo mismo sobre los movimientos guardados, con la zona horaria del hogar y la configuración de 6a. La semana en curso devuelve el objetivo semanal completo e indicador `inProgress`; las anteriores van completas.
- DTO de respuesta documentado en OpenAPI: `{ weekStart, weekEnd, inProgress, elapsedDays, groups: [{ group, rations, targetRations, status }], unclassifiedRations }`, con `status` `IN_PROGRESS` de lunes a jueves de la semana en curso y `LOW|BALANCED|HIGH` desde el viernes o en semanas cerradas, siempre frente al objetivo semanal completo; números redondeados/formatos coherentes con la app; textos es/en y errores estables.
- Pruebas de integración y unitarias con los mismos casos que el dominio TS (paridad de reglas), incluyendo `DISCARD` excluido, platos preparados, zona horaria, años bisiestos, ausencia de aviso de déficit de lunes a jueves y aviso desde el viernes, y hogar ajeno.

### Hecho cuando
App y backend devuelven el mismo resultado para los mismos movimientos y configuración; `mvn verify`, lint, `tsc` y tests de la app pasan.

### Implementación 6b (completada)
- **Calendario y reglas (backend puro):** `NutritionCalendar` resuelve la semana natural lunes-domingo con `LocalDate`/`ZoneId` del hogar (sin operar con milisegundos; bisiestos, fin de año y cambios de hora cubiertos), valida lunes/no futuro/máximo 4 semanas atrás y calcula `inProgress`/`elapsedDays`. `NutritionBalanceCalculator` agrega solo `CONSUME` del hogar dentro de la semana local y resuelve el grupo por catálogo → `foodGroup` del producto → `SIN_CLASIFICAR`. Los platos preparados cuentan como `PLATO_PREPARADO`: si tienen `portions`, se reparten proporcionalmente a la cantidad original del lote antes de su primer consumo/descarte (el descarte no suma); si no, se usan las equivalencias de ración. `G`/`KG` y `ML`/`L` son exactos y `UNIT` usa la equivalencia por grupo; las cantidades sin grupo o sin equivalencia se convierten a `unclassifiedRations` con el conversor genérico de `OTROS` (sin asignar ese grupo) o se avisan como inconvertibles, sin inventar densidades. Raciones redondeadas a 3 decimales (`HALF_UP`) y estado `LOW`/`BALANCED`/`HIGH` por comparación exacta frente al objetivo semanal completo (`IN_PROGRESS` de lunes a jueves en la semana en curso, evaluación desde el viernes). El resultado puro incluye totales y avisos; la API expone el contrato `{ weekStart, weekEnd, inProgress, elapsedDays, groups, unclassifiedRations }`.
- **Backend API:** `GET /api/v1/households/{hid}/nutrition/balance?weekStart=YYYY-MM-DD` en `NutritionBalanceController`/`NutritionBalanceService` (cualquier miembro; hogar ajeno 404; `weekStart` opcional con la semana actual; inválido → 400 `error.invalid.nutrition.period` con textos es/en; DTO documentado con anotaciones OpenAPI). `NutritionLedgerPort` evita que `nutrition` use repositorios de otros módulos y lo implementa `InventoryNutritionLedgerAdapter` en `inventory` (incluye lotes/productos borrados lógicamente para el historial y usa `CatalogService.findFoodGroups`); se añadió la regla ArchUnit de aislamiento de `nutrition`.
- **App (dominio puro):** `features/nutrition/domain/nutritionCalendar.ts` (fechas civiles enteras, semana natural, validación y fecha local por zona horaria) y `nutritionBalance.ts` (mismo motor de agregación, conversión, porciones, redondeo, estados, totales y avisos, más `toNutritionBalanceResponse` para paridad con la API). Sin migración Drizzle, sin librerías nativas y sin cambios de UI (la pantalla llega en 6c).
- **Verificación:** backend **142 tests** en `mvn verify` (Spotless y ArchUnit incluidos; 9 unitarios de `NutritionBalanceCalculatorTest`, 3 de integración de `NutritionBalanceIntegrationTest` con consumo real, `DISCARD`, platos preparados, sin clasificar, periodos inválidos, permisos, hogar ajeno y zona horaria `Pacific/Kiritimati`, y 1 regla ArchUnit nuevos); app **331 tests en 30 suites** con Node 22 (`npm run lint`, `npx tsc --noEmit`, `npm test`; 11 tests nuevos en `nutrition-balance.test.ts`). Sin rebuild de EAS; la comprobación en emulador queda para la pantalla de 6c.

## Tramo 6c — Pantalla Dieta equilibrada y cuarta pestaña

- Nueva `features/nutrition/ui`: pantalla `/nutrition` accesible como cuarta pestaña **Dieta** (Inventario · Compra · Dieta · Ajustes), con el tratamiento visual y de escalado de `docs/10-estilo-visual.md`; si el ancho/escalado no permite 4 etiquetas, se mantiene el acceso sin truncar textos.
- Panel semanal por grupo con calendario de hasta 1 mes atrás (semana en curso + 4 anteriores): navegación anterior/siguiente, estado «en curso» sin aviso de déficit de lunes a jueves (avisos desde el viernes), raciones frente al objetivo semanal completo con estado textual (`IN_PROGRESS`/`LOW`/`BALANCED`/`HIGH`), proporciones simples accesibles (sin depender solo del color), resumen de `SIN_CLASIFICAR`, aviso de estimaciones y estado vacío si aún no hay consumos.
- **Detalle de alimentos consumidos** por día/semana dentro del calendario (buscable por alimento/producto), calculado localmente desde los movimientos `CONSUME` y los nombres de producto/plato ya presentes en SQLite, sin tablas ni red nuevas; permite comprobar si ha pasado tiempo desde la última vez que se comió un alimento concreto (p. ej. uno que no conviene repetir más de una vez al mes).
- Avisos de equilibrio con la despensa actual: p. ej. «no tienes fruta ni verdura fresca» cuando no hay stock activo de esos grupos y/o el consumo semanal está bajo (solo desde el viernes en la semana en curso); se calculan localmente desde SQLite.
- Estados de carga/error/offline con los componentes existentes, textos es/en en i18n, refresco al volver a primer plano y tras cambios locales de inventario.
- Tests de dominio/UI con datos de ejemplo y verificación manual en emulador con el development build actual (sin rebuild EAS): consumir lotes de varios grupos y comprobar el panel y los avisos sin red.

### Hecho cuando
En emulador la pantalla muestra el equilibrio semanal real desde SQLite, cambia al consumir/descartar y avisa de grupos ausentes o bajos sin conexión.

## Tramo 6d — Sugerencias de compra equilibradas y cierre

- Dominio puro y backend (`GET /households/{hid}/shopping/diet-suggestions`) para generar sugerencias deterministas por grupo deficitario o sin stock, con cantidad/unidad propuestas a partir de la configuración y alimentos candidatos del catálogo local; sin datos externos ni valores inventados.
- Alta en la lista de la compra con `source = DIET_SUGGESTION` (desde la pantalla Dieta y/o Compra): ítem pendiente con producto/catálogo cuando exista o nombre/unidad si no; evitar duplicados pendientes por producto/nombre normalizado; editar un `DIET_SUGGESTION` lo convierte en `MANUAL` para que no se pise; sin regeneración automática en sync y sin interferir con `AUTO_PRIORITY`, `buy` ni `refresh`.
- Ajustes necesarios en REST/sync de `shopping_items` si la validación actual no admite `DIET_SUGGESTION` en alta/edición, con códigos de error estables y tests.
- Textos es/en, estados vacío/error/offline, documentación actualizada (`01-producto`, `02-arquitectura`, `03-modelo-datos`, `05-api`, `07-fases`, `10-estilo-visual`, `AGENTS.md`, README si aplica), contadores de tests, commit siguiendo Conventional Commits y etiqueta **`v0.7`**.
- Verificación manual de cierre en emulador: consumir grupos, ver aviso, añadir sugerencia a la compra, comprobar deduplicación/edición y sincronización entre dos clientes/API.

### Hecho cuando
Añadir una sugerencia crea o reutiliza el pendiente correcto sin duplicados y se sincroniza; el criterio de hecho de la fase se cumple (la app analiza la dieta por grupos y avisa de lo que falta para equilibrar); backend y app en verde con Node 22.

### Implementación 6c (completada)

- **Dominio puro (app):** `features/nutrition/domain/nutritionHistory.ts` (detalle de alimentos consumidos por semana y día local desde `CONSUME`, nombres de producto/notas de plato ya presentes en SQLite, último consumo anterior y días transcurridos, filtro por nombre normalizado), `nutritionWarnings.ts` (avisos con el stock activo por grupo resuelto catálogo → respaldo; falta de fruta/verdura fresca y grupos por debajo del objetivo semanal solo cuando el motor los evalúa, sin aviso de lunes a jueves) y `nutritionFormat.ts` (fechas civiles localizadas y formato de raciones). `nutritionBalance.ts` expone el resolvedor de grupo compartido.
- **Lectura local y UI:** `features/nutrition/data/nutritionLocalRepository.ts` lee movimientos, lotes (incluidos borrados lógicos), productos y grupos del catálogo desde SQLite sin tablas ni migraciones nuevas. `ui/useNutritionTargets.ts` lee la configuración cacheada, se suscribe a los cambios del servicio y permite reintentar sin inventar valores. `ui/NutritionScreen.tsx` (ruta `/nutrition`) es la cuarta pestaña **Dieta** con calendario de 5 semanas (actual + 4 anteriores), panel por grupo con barras accesibles y estado textual (`IN_PROGRESS`/`LOW`/`BALANCED`/`HIGH`), resumen `SIN_CLASIFICAR`, aviso de estimaciones, avisos con la despensa, detalle buscable de alimentos y estados de carga/error/offline. La barra inferior pasa a 4 pestañas con multiplicador máximo de fuente limitado en las etiquetas para no truncar textos. `localChangeNotifier` emite una suscripción a las escrituras locales y `NutritionTargetsService` notifica cuando guarda una configuración nueva.
- **Textos es/en:** sección `nutrition.*` y `nav.nutrition` (`Dieta`/`Diet`).
- **Verificación:** app **349 tests en 32 suites** con Node 22 (`npm run lint`, `npx tsc --noEmit`, `npm test`; 7 tests nuevos en `nutrition-insights.test.ts`, 10 en `nutrition-screen.test.tsx` y 1 en `nutrition-targets.test.ts`, más ampliaciones del notificador local y la navegación; 18 tests nuevos). Backend sin cambios (**142 tests**). Sin migración Drizzle ni rebuild de EAS.
- **Verificación manual en emulador:** con el backend local actualizado (jar local) y el APK de desarrollo instalado, que aún no incluye `expo-camera`, se comprobó la pantalla Dieta en `Medium_Phone_API_37.0` con datos reales: panel semanal en viernes (`Day 5 of 7`), grupos con estados y barras, `SIN_CLASIFICAR`, avisos de despensa (sin fruta ni verdura al inicio; tras añadir una Manzana al inventario pasa a faltar solo verdura), detalle con Leche 4c (consumos del 23 y 25 dic) y Manzana, y actualización local en modo avión al consumir 1 ud sin red. El arranque completo con la ruta `/scan` requiere el development build nuevo de EAS con `expo-camera` (pendiente de instalar para la prueba conjunta); para la verificación manual de 6c se apartó temporalmente esa ruta y se restauró sin cambios.

### Implementación 6d (completada)

- **Dominio y backend de sugerencias:** `features/nutrition` incorpora el espejo Java puro `nutrition.domain.DietSuggestionCalculator` (con `DietSuggestionCatalogFood`, `DietSuggestion`, `DietSuggestionReason` y `NutritionStockData`) y `GET /api/v1/households/{hid}/shopping/diet-suggestions` (`DietSuggestionController`, `DietSuggestionService`, `DietSuggestionsResponse` documentado con OpenAPI). `NutritionLedgerPort` añade `loadActiveStock`, implementado en `InventoryNutritionLedgerAdapter` con `InventoryItemRepository.findByHouseholdIdAndDeletedAtIsNull` y lotes con cantidad > 0; `NutritionBalanceService` expone el cálculo reutilizable de la semana en curso. Las sugerencias son deterministas: por cada grupo con objetivo > 0 en orden de configuración que esté `LOW` o sin stock activo, se elige el primer alimento del catálogo (orden `nameEs` + UUID) con equivalencia de ración aplicable a su unidad por defecto y se propone el déficit semanal × ración (o 1 ración si solo falta stock), redondeado a 3 decimales (`HALF_UP`); si ningún candidato tiene equivalencia se omite el grupo, `OTROS` (objetivo 0) nunca se sugiere y no se consultan datos externos. Cualquier miembro; hogar ajeno 404; requiere sesión. Contrato: `{ weekStart, weekEnd, inProgress, elapsedDays, suggestions: [{ group, reason: LOW|NO_STOCK, foodCatalogId, nameEs, nameEn, quantity, unit }] }`.
- **Lista de la compra con `DIET_SUGGESTION`:** la app genera las sugerencias offline desde SQLite (el snapshot local añade el catálogo completo cacheado y los `shopping_items`), las muestra en la pantalla Dieta con alimento, cantidad/unidad, motivo y estado vacío/offline, y al pulsar «Añadir a la compra» crea un pendiente `DIET_SUGGESTION` mediante `features/shopping/domain/dietSuggestions.ts`: vincula un producto activo del hogar por `catalogFoodId` o nombre normalizado convirtiendo `G↔KG`/`ML↔L`, o queda sin producto con nombre/unidad; reutiliza cualquier pendiente del mismo producto o nombre normalizado (incluidos `MANUAL`/`AUTO_PRIORITY`) sin duplicar ni recalcular. Editar un `DIET_SUGGESTION` lo convierte en `MANUAL` (en app, REST y sync); en sync el servidor acepta `DIET_SUGGESTION`, rechaza duplicados pendientes por producto o nombre normalizado de sugerencias (`SHOPPING_ITEM_DUPLICATE`) y no regenera automáticos, sin afectar a `buy` ni `refresh`.
- **Textos y UI es/en:** claves `nutrition.suggestions.*` (título, subtítulo, vacío, añadir, ya en la lista, añadida, error, cantidad, motivos bajo objetivo/sin stock y aviso de reutilización) y sección en `NutritionScreen` que usa siempre el equilibrio de la semana en curso aunque se consulte una semana pasada.
- **Verificación:** backend **148 tests** en `mvn verify` (Spotless y ArchUnit incluidos; 3 unitarios de `DietSuggestionCalculatorTest`, 2 de integración de `DietSuggestionsIntegrationTest`, 1 de integración de `DietSuggestionShoppingIntegrationTest` y corrección del test de duplicados de `NutritionServiceTest` que dependía del orden de `Set.of`); app **362 tests en 33 suites** con Node 22 (`npm run lint`, `npx tsc --noEmit`, `npm test`; 4 tests nuevos en `nutrition-suggestions.test.ts`, 5 en `shopping-domain.test.ts` y 4 en `nutrition-screen.test.tsx`, más ajustes de los mocks de servicios y snapshot). Sin migración Flyway ni Drizzle, sin librerías nativas nuevas y sin rebuild de EAS.
- **Verificación manual de cierre (25 dic 2026, emulador `Medium_Phone_API_37.0`):** backend reconstruido con el código actual; el APK de desarrollo sigue sin `expo-camera`, así que se apartó temporalmente la ruta `/scan` y se restauró sin cambios. En el hogar `Casa 4c`, con viernes (`Day 5 of 7`), aparecieron sugerencias deterministas (Avocado 13 unit, Chard 3.15 kg, etc.) y avisos de despensa («You have no Vegetable in stock at home» y grupos bajo el objetivo semanal). Se pulsó «Add to shopping list» en Chard: apareció en la lista como `Diet suggestion` 3.15 kg y la tarjeta de Dieta pasó a `Already on the list` con el aviso de reutilización; API/BD mostraron un único pendiente `DIET_SUGGESTION`. Se consumió 1 Manzana en la app: el movimiento `CONSUME` -1 se sincronizó, Fruit pasó a `2 / 14 rations` y la sugerencia de Avocado a 12 unit. Con un segundo cliente/API (usuario de prueba añadido como miembro del hogar) se leyó el pendiente, se editó por `PUT` a `Chard organic` 2 kg y el servidor lo convirtió a `MANUAL`; al volver la app a primer plano se sincronizó y mostró `Chard organic · 2 kg · Manual`. El usuario de prueba y el ítem manual de prueba usado para comprobar el rechazo/limpieza se eliminaron al terminar.

---

## Notas vigentes para fases posteriores

- **Orden de sync:** cualquier entidad nueva debe encajar en el orden de push y en el desempate alfabético del cursor; un rechazo nunca se reintenta y fuerza pull completo.
- **Autómaticos:** el cliente los calcula offline; el servidor no los regenera en push. Cualquier cambio en la regla de stock debe replicarse en dominio TS y en `ShoppingRecalculator`.
- **Migraciones aditivas:** las migraciones Flyway y Drizzle deben probarse sobre bases existentes con datos (como se hizo con `0001`, `0002`, `0003` y `0004`).
- **Caducidad:** el motor puro es la única fuente de cálculo; el servidor solo guarda y valida. Las fechas dependen siempre de la zona horaria del hogar.
- **Secretos:** `google-services.json`, `.env` y credenciales FCM nunca en git; usar variables de entorno o secretos de EAS. Los tests usan `NoopPushSender`/mocks y nunca credenciales reales.
