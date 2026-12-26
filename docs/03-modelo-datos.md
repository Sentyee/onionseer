# Modelo de datos

## Convenciones
- UUID generados en el CLIENTE (para crear datos sin conexión).
- Toda tabla sincronizada del hogar lleva `household_id`. Productos, lotes y lista llevan `created_at`, `updated_at`, `updated_by` y `deleted_at` (borrado lógico, necesario para propagar borrados). Excepciones: `inventory_movements` es append-only (`created_at`, `user_id`, sin `updated_at` ni `deleted_at`); las tablas de identidad y hogares no se sincronizan (borrados físicos/cascada); `food_catalog` y `shelf_life_rules` son globales de solo lectura.
- `updated_at` lo pone SIEMPRE el servidor.
- Enums como VARCHAR con CHECK (no tipos ENUM de Postgres).
- Dinero como NUMERIC(10,2); la moneda es del hogar. Marcas de tiempo en UTC; fechas de caducidad como DATE.
- Sincronización por cursor opaco con tupla `(updated_at, entidad, id)` (detalle en `docs/05-api.md` y `docs/08-tramos-fases-2-6.md`); los borrados lógicos viajan como `DELETE` con payload completo.
- En la app, el esquema local de SQLite (Drizzle) refleja las tablas sincronizadas con `sync_status` (`SYNCED|PENDING_UPSERT|PENDING_DELETE|REJECTED`), `local_revision`, `rejected_reason` y `ever_synced` (migraciones Drizzle `0000`–`0005`). Además cachea `households`, `app_settings`, `sync_state`, `food_catalog`, `shelf_life_rules` y `catalog_sync_state`.

## Identidad y hogares
| Tabla | Campos principales |
|---|---|
| `users` | email (único, en minúsculas), password_hash, display_name, locale (es/en), created_at |
| `user_dietary_profile` | user_id (PK/FK), diet_type (sin CHECK; valores admitidos pendientes), allergies (TEXT[]), created_at, updated_at |
| `refresh_tokens` | user_id, token_hash (SHA-256, nunca en claro), expires_at, revoked, created_at |
| `password_reset_tokens` | id (servidor), user_id (FK en cascada), token_hash (SHA-256 único, V12), expires_at, used_at, created_at; índice `(user_id, expires_at)` |
| `device_tokens` | id, user_id, fcm_token (≤512), last_seen, created_at; único `(user_id, fcm_token)`; endpoints en 3c |
| `households` | name, currency (por defecto `EUR`), timezone (por defecto `Europe/Madrid`), created_at, updated_at |
| `household_members` | household_id, user_id (PK compuesta), role (ADMIN/MEMBER), joined_at |
| `household_invitations` | household_id, code (10 caracteres, único, mayúsculas), expires_at (7 días por defecto), created_by, used_at, used_by, created_at |

Las alergias se guardan por usuario. Al descartarse las recetas en la Fase 6, ni las alergias ni `diet_type` se usan para filtrar recomendaciones; `diet_type` sigue admitiendo `NULL` y sin CHECK porque sus valores permanecen sin definir.

**Recuperación de contraseña (tramo 9b, `V12__password_reset_tokens.sql`):** `password_reset_tokens` guarda solo el hash SHA-256 del token aleatorio (nunca el token en claro), `expires_at` (TTL configurable, 30 min por defecto), `used_at` para impedir reutilización y FK `ON DELETE CASCADE` con `users`. Al solicitar un nuevo enlace se marcan como usados los tokens anteriores no usados del usuario; al restablecer se consume el token con bloqueo pesimista, se marca como usado el resto de tokens no usados y se revocan los `refresh_tokens` activos. El modelo no viaja en la sincronización de hogares ni tiene migración Drizzle en la app. Rate limiting (desde 9b) es estado en memoria Caffeine por instancia, sin tabla.

## Catálogo global (solo lectura, sincronizado a la app)
| Tabla | Campos principales |
|---|---|
| `food_catalog` | id, name_es, name_en, food_group, default_unit, created_at, updated_at |
| `shelf_life_rules` | food_id o food_group (exactamente uno), location (NULL solo en THAWED), state (SEALED/OPENED/THAWED), days (>0), notes_es/notes_en, created_at, updated_at |

`food_group`: FRUTA, VERDURA, PROTEINA, CEREAL, LEGUMBRE, LACTEO, GRASA, PLATO_PREPARADO, OTROS. Implementado en `V5__catalog_and_shelf_life.sql`: seed de 200 alimentos con UUID fijos y 127 reglas (63 de grupo y 64 específicas, incluidas las de Calabaza), con `created_at`/`updated_at` fijados a `2026-01-01T00:00:00Z`. Las reglas se buscan primero por alimento y después por grupo, con la combinación exacta de ubicación y estado (`THAWED` sin ubicación). No puede haber reglas duplicadas para el mismo ámbito/ubicación/estado (índices únicos parciales con `COALESCE(location,'')`). La app las cachea en SQLite (migración `0002`) y las reglas se refrescan con `since`. Ver `docs/04-caducidad.md` y `docs/08-tramos-fases-2-6.md`.

## Inventario (sincronizado)
| Tabla | Campos principales |
|---|---|
| `products` | catalog_food_id (opcional), name, barcode (opcional), food_group (opcional, V9), default_unit, is_priority, min_quantity, created_at, updated_at, updated_by, deleted_at |
| `inventory_items` | product_id (nullable solo en platos), kind, quantity, unit, location, state, purchased_on, printed_expiry, location_since, expires_on, expiry_source, opened_at, thawed_at, recipe_ref, portions, created_at, updated_at, updated_by, deleted_at |
| `inventory_movements` | id, item_id, user_id, type, quantity_delta, from_location, to_location, reason, created_at |

Valores: `location` PANTRY|FRIDGE|FREEZER; `state` SEALED|OPENED|THAWED; `kind` INGREDIENT|PREPARED_DISH; `expiry_source` PRINTED|RULE|USER; `movement.type` ADD|CONSUME|DISCARD|MOVE|OPEN|THAW|ADJUST. Los movimientos solo se insertan, nunca se editan ni se borran lógicamente. `opened_at`/`thawed_at` son opcionales (V6) y no se rellenan en filas antiguas.

**`products.food_group` (V9, tramo 5a; app en Drizzle `0005`, tramo 5b):** columna `VARCHAR(20)` nullable con CHECK de los grupos (`FRUTA`, `VERDURA`, `PROTEINA`, `CEREAL`, `LEGUMBRE`, `LACTEO`, `GRASA`, `PLATO_PREPARADO`, `OTROS`). Es un respaldo para aplicar reglas de vida útil por grupo cuando el producto no tiene alimento concreto (`catalog_food_id` null). Si hay `catalog_food_id`, el servidor deriva y guarda el grupo del alimento; si se envía un grupo distinto, responde 400. Las filas existentes quedan con `NULL` y no se migran. Viaja en `ProductResponse`, en el payload de producto de sync y en SQLite (`products.food_group`); los formularios permiten elegirlo cuando no hay alimento concreto y el motor de caducidad lo usa como respaldo. La migración local recrea `products` conservando las filas con `food_group = NULL`.

**Decisiones clave:**
1. Producto y lote están separados. Un `product` es "leche" (lo que compras) y un `inventory_item` es un lote concreto con su propia caducidad. El mínimo y la prioridad pertenecen al producto.
2. Los platos preparados son lotes SIN producto: `product_id` es opcional cuando `kind = PREPARED_DISH`, con un CHECK que lo exige para INGREDIENT.
3. `inventory_items` referencia `(product_id, household_id)` a `products` mediante FK compuesta para impedir mezclar hogares; `products` e `inventory_items` tienen FK en cascada desde el hogar y `updated_by`/`user_id` con `ON DELETE SET NULL`.

## Lista de la compra
| Tabla | Campos principales |
|---|---|
| `shopping_items` | product_id (opcional), name, quantity, unit, source, status, added_by, bought_by, bought_at, created_at, updated_at, updated_by, deleted_at |

`source`: AUTO_PRIORITY|MANUAL|RECIPE|DIET_SUGGESTION. `status`: PENDING|BOUGHT. `RECIPE` queda reservado sin uso tras descartar las recetas; `DIET_SUGGESTION` se usa desde el tramo 6d para las sugerencias de dieta (se reutiliza cualquier pendiente del mismo producto o nombre normalizado, y editar una sugerencia la convierte en `MANUAL`).

Implementación (`V8__shopping_list.sql`, tramo 4b): tabla sincronizada con UUID generado por el cliente, FK de hogar y FK compuesta `(product_id, household_id)` a `products`; `added_by`/`bought_by`/`updated_by` con `ON DELETE SET NULL`; índice `(household_id, updated_at)` para el pull. `quantity > 0`, `BOUGHT` exige `bought_at` y `PENDING` lo prohíbe; `AUTO_PRIORITY` exige `product_id`. El índice único parcial `uq_shopping_items_pending_product (product_id) WHERE status = 'PENDING' AND deleted_at IS NULL` impide dos pendientes del mismo producto (manual, automático o de dieta), y al pasar a `BOUGHT` libera el producto para que el recálculo cree el automático del resto si sigue faltando stock.

**Stock y recálculo:** `stock(producto)` es la suma de `quantity` de lotes activos (`deleted_at IS NULL`) `INGREDIENTE` cuya `unit` sea exactamente `product.default_unit`, en todas las ubicaciones (sin conversiones G↔KG ni ML↔L). Si un ítem tiene `product_id`, su unidad debe ser la unidad por defecto del producto. Debe existir un `AUTO_PRIORITY` pendiente si y solo si el producto está activo, es prioritario y `stock < min_quantity`; su cantidad es el déficit y conserva el UUID mientras solo cambie el stock. Un pendiente no automático del mismo producto (p. ej. `MANUAL`) manda y bloquea la creación/actualización del automático; editar un `AUTO_PRIORITY` lo convierte en `MANUAL`. `BOUGHT` es historial de solo lectura (ni edición ni borrado). El servidor recalcula en la misma transacción tras las mutaciones REST de inventario/producto (`upsert`/`delete`/`consume`/`discard` de lote y `upsert`/`delete` de producto), tras `buy` y con `refresh`; `move`/`open`/`thaw`, los PUT/DELETE manuales y el push de sync no recalculan. El borrado de producto (también desde sync) cancela los automáticos pendientes de ese producto y deja los manuales como snapshot. La compra marca el ítem `BOUGHT` con auditoría, crea el producto si hace falta, ingresa un lote `INGREDIENTE` `SEALED` con movimiento `ADD` y recalcula para crear un nuevo automático por el déficit restante. En la app, el dominio puro y la transacción compartida inventario+lista implementan la misma regla (migración Drizzle `0004`).

## Tickets y precios (V10 backend; Drizzle 0006–0007 en la app; Fase 7 completada)
Plan definitivo, tramos y verificación en `docs/12-fase-7-tramos.md`. Migración backend `V10__receipts_and_price_observations.sql` y migraciones locales `0006_receipts.sql` (`stores`, `receipts`, `receipt_lines`) y `0007_receipt_confirmations.sql` (UUID/cantidad/unidad del lote y movimiento en cada línea).
| Tabla | Campos principales |
|---|---|
| `stores` | id, household_id, name, normalized_name (único por hogar), created_at |
| `receipts` | id (UUID de cliente), household_id, store_id (nullable hasta confirmar), purchased_at, total, raw_ocr_text, status (PENDING_REVIEW/CONFIRMED), parser_key, uploaded_by, confirmed_by, created_at, updated_at, confirmed_at, deleted_at |
| `receipt_lines` | id, receipt_id, line_no, raw_text, parsed_name, quantity, unit, unit_price (opcional), total_price, matched_product_id (opcional), auditoría |
| `price_observations` | id, household_id, product_id, store_id, receipt_line_id (único), observed_on, unit_price, total_price (V11), normalized_price, base_unit (KG/L/UNIT), created_at |

`receipts` nace como `PENDING_REVIEW` con el parser ya aplicado y solo pasa a `CONFIRMED` con tienda, fecha (no futura) y total > 0; un confirmado es inmutable y se borra lógicamente. Las líneas llevan `quantity > 0`, unidad `UNIT|G|KG|ML|L`, `total_price > 0` y `unit_price >= 0` opcional. `price_observations` se rellena SOLO al confirmar (una por línea, `observed_on = purchased_at`), se normaliza con `PriceNormalizer` (`UNIT→UNIT`, `G/KG→KG`, `ML/L→L`, `total_price / cantidad base` redondeado `HALF_UP` a 4 decimales) y se elimina si el ticket se borra lógicamente. Desde V11 (`V11__price_observation_totals.sql`, tramo 8a) guarda además `total_price` (copia de `receipt_lines.total_price`, con backfill, NOT NULL y CHECK > 0) para calcular el gasto mensual sobre líneas confirmadas; añade índices por hogar/fecha y hogar/tienda/fecha. Los UUID de productos, lotes, movimientos y líneas vienen del cliente para que confirm y sync sean idempotentes en cualquier orden. Las tiendas se normalizan (sin acentos, minúsculas, sin puntuación ni sufijos societarios) y son únicas por hogar. El tramo 8c (pantallas de precios) no cambia el modelo de datos: la app no guarda observaciones locales ni añade migración Drizzle; calcula gasto, historial y comparador al vuelo desde `receipts` `CONFIRMED`, `receipt_lines`, `receipt_stores`, `products` y `food_catalog`, y refresca la caché de tickets con `ReceiptService.refreshCache`.

En la app, `receipts.local_status` añade estados locales (`PENDING_PARSE`, `PENDING_REVIEW`, `CONFIRM_PENDING`, `CONFIRMED`, `ERROR`), `pending_confirmation` y `local_dirty`; `stores` y `receipt_lines` guardan la caché y los borradores (importes en céntimos y cantidades en milésimas), con ubicación, caducidad `PRINTED`/`RULE`/`USER`, producto emparejado o `new_product_id` local. Al confirmar, la transacción local rellena `lot_id`, `movement_id`, `lot_quantity_milli` y `lot_unit` en cada línea (UUID de cliente del lote y del movimiento `ADD`, cantidad ya convertida a la unidad por defecto del producto). Esos mismos UUID viajan en el `POST /confirm` y en el push de sync, de modo que el reintento de confirmación o el sync posterior no duplican productos, lotes, movimientos ni observaciones. Un rechazo permanente del servidor deja el ticket en `ERROR` con motivo visible sin volver a crear lotes; un fallo transitorio o la falta de red lo mantienen en `CONFIRM_PENDING` y se reintenta al recuperar conexión, primer plano o inicio de sesión.

## Notificaciones
| Tabla | Campos principales |
|---|---|
| `notification_preferences` | user_id + household_id (PK), days_before_default (por defecto 3), daily_summary (por defecto false), summary_time (por defecto 09:00), created_at, updated_at |
| `notification_log` | id, user_id, household_id, item_id (NULL para resumen diario), kind (EXPIRING/DAILY_SUMMARY), sent_on (fecha local del hogar), created_at; unicidad por usuario/lote/tipo/día y por usuario/tipo/día para el resumen |

Las notificaciones de caducidad se envían por usuario destinatario (cada miembro tiene su umbral); el resumen diario es opcional y por usuario. El job del servidor usa la zona horaria del hogar y `notification_log` evita avisos duplicados ante reintentos. Ver `docs/08-tramos-fases-2-6.md`.

Implementación (V7, tramo 3c): `notification_preferences` tiene PK `(user_id, household_id)`, `summary_time VARCHAR(5)` con CHECK `HH:mm` y FK en cascada con usuario/hogar. `notification_log` guarda `kind` con CHECK, `item_id` obligatorio en `EXPIRING` y `NULL` en `DAILY_SUMMARY`, y usa índices únicos parciales `(user_id, household_id, item_id, sent_on) WHERE kind = 'EXPIRING'` y `(user_id, household_id, sent_on) WHERE kind = 'DAILY_SUMMARY'`. `device_tokens` mantiene el único `(user_id, fcm_token)` y el endpoint de alta hace upsert de `last_seen`.

Los objetivos nutricionales por grupo de alimentos son configuración del backend, no tabla.

## Dieta equilibrada (Fase 6, 6a-6d completados; sin tablas nuevas)
No hay tablas nuevas en el backend: el análisis por grupos se calcula desde `inventory_movements` (`CONSUME`), `inventory_items` (incluidos `PREPARED_DISH`/`portions`), `products` y `food_catalog`/`food_group`, con los objetivos y equivalencias de raciones en configuración (`nutrition.*`). En la app la configuración se cachea en SQLite para calcular offline con el mismo dominio puro (`features/nutrition/domain/nutritionCalendar.ts`, `nutritionBalance.ts`, `nutritionHistory.ts`, `nutritionWarnings.ts` y `dietSuggestions.ts`, leyendo SQLite en `data/nutritionLocalRepository.ts`); las sugerencias de compra se dan de alta como `shopping_items.source = DIET_SUGGESTION` (el snapshot local lee también catálogo y lista, y la lista de la compra local las deduplica por producto o nombre normalizado). En backend el stock activo para sugerencias llega por `NutritionLedgerPort.loadActiveStock` y el catálogo por `CatalogService`, sin acceder a repositorios ajenos. El borrador de `recipe_cache` se descartó al retirar las recetas y el proveedor externo. Ver `docs/08-tramos-fases-2-6.md`.

## Códigos de barras y caché (Fase 5, tramo 5a)
No hay tabla nueva para el catálogo de Open Food Facts: la consulta por código de barras (`GET /api/v1/barcodes/{code}`) se resuelve con un proveedor externo detrás de `BarcodeProductProvider` (`OpenFoodFactsBarcodeProvider`, API v3) y una caché Caffeine en memoria en el backend (clave por código; TTL para encontrados y para no encontrados, tamaño máximo y timeouts configurables por entorno; los errores del proveedor no se cachean). El mapeo de `categories_tags` de OFF a `food_group` y, cuando es claro, a un alimento concreto del catálogo es determinista (`OffCategoryMapper` + `CatalogFoodMatcher`) y nunca inventa datos. Los productos del hogar siguen guardando solo `barcode` (ya existía desde `V4`) y `food_group` opcional.

## Estadísticas de desperdicio (Fase 9, tramo 9d; sin tablas nuevas)
No hay migración ni tabla nueva en backend ni Drizzle en la app: `stats` lee datos ya existentes de `inventory_movements` (`CONSUME` y `DISCARD`), `inventory_items` (incluidos borrados lógicos para conservar unidad y producto), `products` (incluidos borrados lógicos), `food_catalog` (grupo por `catalog_food_id`), `households.timezone` y `price_observations` del propio hogar para estimar el valor con la última observación aplicable por producto y unidad base con `observed_on <= to`. El cálculo puro vive en `stats.domain.WasteStatsCalculator`; `WasteStatsService` valida rango/fechas/366 días y pertenencia al hogar, y dependencias externas entran por `WasteInventoryPort`/`WastePricePort` implementados en `inventory` (`InventoryWasteAdapter`) y `prices` (`PriceWasteAdapter`). No se modifica la sincronización ni el esquema local de la app. En el tramo 9e la app replica las reglas en `features/stats/domain` (tipos, calendario y calculador puro) y las lee con `features/stats/data/statsLocalRepository.ts` de solo lectura sobre las mismas tablas locales (`inventory_movements`, `inventory_items`, `products`, `food_catalog`, `receipts` `CONFIRMED`, `receipt_lines`, `stores`, `households.timezone`), reutilizando la instantánea de precios; la pantalla `/stats` llega en 9f.
