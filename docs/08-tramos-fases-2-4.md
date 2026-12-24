# Fases 2–4 — Decisiones, contratos y verificación por tramos

> Documento consolidado de las Fases 2, 3 y 4 (tramos 2a–2e, 3a–3c y 4a–4c), todas **completadas**. Sustituye a los antiguos planes separados por fase. El estado global y el siguiente paso están en `docs/07-fases.md` y `AGENTS.md`; el modelo de datos, la caducidad y la API vigentes están en `docs/03-modelo-datos.md`, `docs/04-caducidad.md` y `docs/05-api.md`.
>
> Regla de trabajo histórica: un tramo por sesión, con plan breve y OK antes de escribir código, tests en cada tramo y explicación al cerrar. El criterio de "hecho" de cada fase está en `docs/07-fases.md`.

## Estado y política de pruebas

- **Fase 2:** 2a–2e completados. Backend con sync pull/push; app offline-first con inventario, motor de sincronización, migración `ever_synced` y verificación E2E en emulador.
- **Fase 3:** 3a–3c completados. Catálogo y reglas, motor de caducidad, acciones de lote, notificaciones FCM, preferencias y job programado.
- **Fase 4:** 4a–4c completados. Consumir/descartar, prioritarios, backend de lista de la compra, lista offline-first, compra y recálculo automático.
- **Pruebas de la app:** durante el desarrollo se usan el emulador Android (por ejemplo `Medium_Phone_API_37.0`) y el backend local vía `http://10.0.2.2:8080/api/v1` en `mobile/.env`; las pruebas en móvil físico se reservan para el final del desarrollo.
- **Node:** 22 LTS fijado en `mobile/.nvmrc`/`engines` y CI/EAS. Si algo difiere con otra versión local, comprobar primero esa diferencia.
- **Nativas/EAS:** 2c, 2d, 3a, 3b y toda la Fase 4 no añadieron librerías nativas. 3c añadió `expo-notifications` y fue el último rebuild de development build necesario hasta el cierre de la Fase 4.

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

## Notas vigentes para fases posteriores

- **Orden de sync:** cualquier entidad nueva debe encajar en el orden de push y en el desempate alfabético del cursor; un rechazo nunca se reintenta y fuerza pull completo.
- **Autómaticos:** el cliente los calcula offline; el servidor no los regenera en push. Cualquier cambio en la regla de stock debe replicarse en dominio TS y en `ShoppingRecalculator`.
- **Migraciones aditivas:** las migraciones Flyway y Drizzle deben probarse sobre bases existentes con datos (como se hizo con `0001`, `0002`, `0003` y `0004`).
- **Caducidad:** el motor puro es la única fuente de cálculo; el servidor solo guarda y valida. Las fechas dependen siempre de la zona horaria del hogar.
- **Secretos:** `google-services.json`, `.env` y credenciales FCM nunca en git; usar variables de entorno o secretos de EAS. Los tests usan `NoopPushSender`/mocks y nunca credenciales reales.
