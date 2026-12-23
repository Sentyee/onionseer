# Modelo de datos

## Convenciones
- UUID generados en el CLIENTE (para crear datos sin conexión).
- Toda tabla sincronizada lleva `household_id`, `created_at`, `updated_at`, `updated_by` y `deleted_at` (borrado lógico, necesario para propagar borrados).
- `updated_at` lo pone SIEMPRE el servidor.
- Enums como VARCHAR con CHECK (no tipos ENUM de Postgres).
- Dinero como NUMERIC(10,2); la moneda es del hogar. Marcas de tiempo en UTC; fechas de caducidad como DATE.
- Sincronización: `WHERE household_id = ? AND updated_at > :ultima_sync`.
- En la app, el esquema local de SQLite (Drizzle) refleja las tablas sincronizadas, con una columna de estado de sincronización (pendiente/sincronizado) por fila.

## Identidad y hogares
| Tabla | Campos principales |
|---|---|
| `users` | email (único), password_hash, display_name, locale (es/en) |
| `user_dietary_profile` | user_id, diet_type, allergies (array) |
| `refresh_tokens` | user_id, token_hash, expires_at, revoked |
| `device_tokens` | user_id, fcm_token, last_seen (varios móviles por usuario) |
| `households` | name, currency, timezone |
| `household_members` | household_id, user_id, role (ADMIN/MEMBER), joined_at |
| `household_invitations` | household_id, code, expires_at, created_by, used_at |

Las alergias se guardan por usuario; al recomendar recetas se usa la UNIÓN de las alergias de todos los miembros del hogar.

## Catálogo global (solo lectura, sincronizado a la app)
| Tabla | Campos principales |
|---|---|
| `food_catalog` | name_es, name_en, food_group, default_unit |
| `shelf_life_rules` | food_id o food_group (exactamente uno), location (NULL solo en THAWED), state (SEALED/OPENED/THAWED), days (>0), notes_es/notes_en |

`food_group`: FRUTA, VERDURA, PROTEINA, CEREAL, LEGUMBRE, LACTEO, GRASA, PLATO_PREPARADO, OTROS. El seed inicial de ~200 alimentos y las reglas llegan en la Fase 3; las reglas se buscan primero por alimento y después por grupo, con la combinación exacta de ubicación y estado (`THAWED` sin ubicación). No puede haber reglas duplicadas para el mismo ámbito/ubicación/estado. Ver `docs/04-caducidad.md` y `docs/09-fase-3-tramos.md`.

## Inventario (sincronizado)
| Tabla | Campos principales |
|---|---|
| `products` | catalog_food_id (opcional), name, barcode (opcional), default_unit, is_priority, min_quantity |
| `inventory_items` | product_id, kind, quantity, unit, location, state, purchased_on, printed_expiry, location_since, expires_on, expiry_source, opened_at (Fase 3), thawed_at (Fase 3), recipe_ref, portions |
| `inventory_movements` | item_id, user_id, type, quantity_delta, from_location, to_location, reason, created_at |

Valores: `location` PANTRY|FRIDGE|FREEZER; `state` SEALED|OPENED|THAWED; `kind` INGREDIENT|PREPARED_DISH; `expiry_source` PRINTED|RULE|USER; `movement.type` ADD|CONSUME|DISCARD|MOVE|OPEN|THAW|ADJUST. Los movimientos solo se insertan, nunca se editan.

**Decisiones clave:**
1. Producto y lote están separados. Un `product` es "leche" (lo que compras) y un `inventory_item` es un lote concreto con su propia caducidad. El mínimo y la prioridad pertenecen al producto.
2. Los platos preparados son lotes SIN producto: `product_id` es opcional cuando `kind = PREPARED_DISH`, con un CHECK que lo exige para INGREDIENT.

## Lista de la compra
| Tabla | Campos principales |
|---|---|
| `shopping_items` | product_id (opcional), name, quantity, unit, source, status, added_by, bought_by, bought_at |

`source`: AUTO_PRIORITY|MANUAL|RECIPE|DIET_SUGGESTION. `status`: PENDING|BOUGHT.

Sin duplicados: índice único parcial `UNIQUE (product_id) WHERE status = 'PENDING' AND deleted_at IS NULL`. Los ítems automáticos se calculan sumando los lotes de cada producto prioritario; si baja del mínimo, se crea un ítem AUTO_PRIORITY.

## Tickets y precios
| Tabla | Campos principales |
|---|---|
| `stores` | name (normalizado, p. ej. "Mercadona") |
| `receipts` | store_id, purchased_at, total, raw_ocr_text, status (PENDING_REVIEW/CONFIRMED), uploaded_by |
| `receipt_lines` | receipt_id, raw_text, parsed_name, quantity, unit_price, total_price, matched_product_id (opcional) |
| `price_observations` | product_id, store_id, observed_on, unit_price, normalized_price, base_unit (KG/L/UNIT), receipt_line_id |

`price_observations` se rellena SOLO al confirmar el ticket. El precio normalizado (por kg, litro o unidad) permite comparar "1 L" con "pack de 6 x 1 L".

## Recetas y notificaciones
| Tabla | Campos principales |
|---|---|
| `recipe_cache` | provider, external_id, locale, payload (JSONB), fetched_at |
| `notification_preferences` | user_id + household_id (PK), days_before_default (por defecto 3), daily_summary (por defecto false), summary_time (por defecto 09:00) |
| `notification_log` | user_id, household_id, item_id (NULL para resumen diario), kind (EXPIRING/DAILY_SUMMARY), sent_on (fecha local del hogar), created_at; unicidad por usuario/lote/tipo/día y por usuario/tipo/día para el resumen |

Las notificaciones de caducidad se envían por usuario destinatario (cada miembro tiene su umbral); el resumen diario es opcional y por usuario. El job del servidor usa la zona horaria del hogar y `notification_log` evita avisos duplicados ante reintentos. Ver `docs/09-fase-3-tramos.md`.

Implementación (V7, tramo 3c): `notification_preferences` tiene PK `(user_id, household_id)`, `summary_time VARCHAR(5)` con CHECK `HH:mm` y FK en cascada con usuario/hogar. `notification_log` guarda `kind` con CHECK, `item_id` obligatorio en `EXPIRING` y `NULL` en `DAILY_SUMMARY`, y usa índices únicos parciales `(user_id, household_id, item_id, sent_on) WHERE kind = 'EXPIRING'` y `(user_id, household_id, sent_on) WHERE kind = 'DAILY_SUMMARY'`. `device_tokens` mantiene el único `(user_id, fcm_token)` y el endpoint de alta hace upsert de `last_seen`.

Los objetivos nutricionales por grupo de alimentos son configuración del backend, no tabla.
