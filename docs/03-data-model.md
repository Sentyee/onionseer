# Data model and domain rules

## Conventions

- UUIDs are generated on the **client** so records can be created offline.
- Every synchronized household table has `household_id`. Products, batches and shopping items carry `created_at`, `updated_at`, `updated_by` and `deleted_at` (soft delete is required to propagate deletions). Exceptions: `inventory_movements` is append-only (`created_at`, `user_id`, no `updated_at`/`deleted_at`); identity/household tables are not synced (physical deletes/cascades); `food_catalog` and `shelf_life_rules` are global read-only data.
- `updated_at` is always set by the server.
- Enums are `VARCHAR` with `CHECK` constraints (no PostgreSQL enum types).
- Money is `NUMERIC(10,2)` in the household's currency. Timestamps are UTC; expiry dates are `DATE` (`YYYY-MM-DD`).
- Sync uses an opaque cursor over `(updated_at, entity, id)`. Soft deletes travel as `DELETE` with a full payload. See [API](04-api.md#synchronization).
- In the app, SQLite (Drizzle) mirrors synced tables with sync metadata: `sync_status` (`SYNCED|PENDING_UPSERT|PENDING_DELETE|REJECTED`), `local_revision`, `rejected_reason`, `ever_synced`. Drizzle migrations `0000`–`0007` cover the base schema, catalog/rules, notifications, shopping, product `food_group`, receipts and local receipt confirmations. The app also caches `households`, `app_settings` (including `theme_mode` as `system|light|dark`), `sync_state`, `food_catalog`, `shelf_life_rules` and `catalog_sync_state`.

## Backend schema (Flyway `V1`–`V12`)

### Identity and households

| Table | Main fields |
|---|---|
| `users` | `email` (unique, lowercase), `password_hash`, `display_name`, `locale` (`es`/`en`), `created_at` |
| `user_dietary_profile` | `user_id` (PK/FK), `diet_type` (nullable, no `CHECK`; allowed values are not defined), `allergies` (`TEXT[]`), `created_at`, `updated_at` |
| `refresh_tokens` | `user_id`, `token_hash` (SHA-256, never plaintext), `expires_at`, `revoked`, `created_at` |
| `password_reset_tokens` | `id` (server UUID), `user_id` (FK cascade), `token_hash` (unique SHA-256), `expires_at`, `used_at`, `created_at`; index `(user_id, expires_at)` |
| `device_tokens` | `id`, `user_id`, `fcm_token` (≤512), `last_seen`, `created_at`; unique `(user_id, fcm_token)` |
| `households` | `name`, `currency` (default `EUR`), `timezone` (default `Europe/Madrid`), `created_at`, `updated_at` |
| `household_members` | `household_id`, `user_id` (composite PK), `role` (`ADMIN`/`MEMBER`), `joined_at` |
| `household_invitations` | `household_id`, `code` (10 uppercase chars, unique), `expires_at` (7 days), `created_by`, `used_at`, `used_by`, `created_at` |

Allergies and `diet_type` are stored per user but are not used to filter recommendations. `password_reset_tokens` stores only the hash of the random token, its expiry and `used_at`; requesting a new reset invalidates earlier unused tokens and resetting consumes the token under a pessimistic lock, marks other tokens used and revokes active refresh tokens. Rate limiting is in-memory Caffeine state, not a table.

### Catalog (global, read-only)

| Table | Main fields |
|---|---|
| `food_catalog` | `id`, `name_es`, `name_en`, `food_group`, `default_unit`, `created_at`, `updated_at` |
| `shelf_life_rules` | either `food_id` or `food_group` (exactly one), `location` (`NULL` only for `THAWED`), `state` (`SEALED`/`OPENED`/`THAWED`), `days` (> 0), `notes_es`/`notes_en`, `created_at`, `updated_at` |

`food_group`: `FRUTA`, `VERDURA`, `PROTEINA`, `CEREAL`, `LEGUMBRE`, `LACTEO`, `GRASA`, `PLATO_PREPARADO`, `OTROS`. `V5` seeds 200 foods with fixed UUIDs and 127 rules (63 group-level and 64 food-specific, including pumpkin/Calabaza) with timestamps fixed at `2026-01-01T00:00:00Z`. Partial unique indexes prevent duplicate rules for the same scope/location/state (`COALESCE(location,'')`). Rule lookup is food-specific first, then group, requiring an exact location/state match (`THAWED` ignores location). The app caches catalog and rules in SQLite (`0002`) and refreshes them with `since`.

### Inventory

| Table | Main fields |
|---|---|
| `products` | `catalog_food_id` (optional), `name`, `barcode` (optional), `food_group` (optional, `V9`), `default_unit`, `is_priority`, `min_quantity`, `created_at`, `updated_at`, `updated_by`, `deleted_at` |
| `inventory_items` | `product_id` (nullable only for prepared dishes), `kind`, `quantity`, `unit`, `location`, `state`, `purchased_on`, `printed_expiry`, `location_since`, `expires_on`, `expiry_source`, `opened_at`, `thawed_at`, `recipe_ref`, `portions`, `created_at`, `updated_at`, `updated_by`, `deleted_at` |
| `inventory_movements` | `id`, `item_id`, `user_id`, `type`, `quantity_delta`, `from_location`, `to_location`, `reason`, `created_at` |

Values: `location` `PANTRY|FRIDGE|FREEZER`; `state` `SEALED|OPENED|THAWED`; `kind` `INGREDIENT|PREPARED_DISH`; `expiry_source` `PRINTED|RULE|USER`; movement `type` `ADD|CONSUME|DISCARD|MOVE|OPEN|THAW|ADJUST`. Movements are insert-only. `opened_at`/`thawed_at` are optional (`V6`, local `0003`); old `OPENED`/`THAWED` rows without timestamps are treated as having no calculable date (never invented). `inventory_items` references `(product_id, household_id)` to the product to prevent cross-household mixing; household FKs cascade and `updated_by`/`user_id` use `ON DELETE SET NULL`.

`products.food_group` (`V9`, Drizzle `0005`) is a nullable fallback group when there is no concrete catalog food (`catalog_food_id` null). It uses the same nine group values as above. If `catalog_food_id` is set, the server derives and stores the catalog group and rejects a different explicit group with `400`. It travels in `ProductResponse`, sync payloads and SQLite.

Key decisions:

1. Product and batch are separate; minimum stock and priority belong to the product.
2. Prepared dishes are batches without a product: `product_id` is optional when `kind = PREPARED_DISH` and required for `INGREDIENT`.
3. Batch actions (`move`, `open`, `thaw`) append a movement and recalculate expiry; `consume`/`discard` append movements, reduce quantity and trigger shopping-list recalculation without recalculating expiry.

### Shopping list

| Table | Main fields |
|---|---|
| `shopping_items` | `product_id` (optional), `name`, `quantity`, `unit`, `source`, `status`, `added_by`, `bought_by`, `bought_at`, `created_at`, `updated_at`, `updated_by`, `deleted_at` |

`source`: `AUTO_PRIORITY|MANUAL|RECIPE|DIET_SUGGESTION` (`RECIPE` is reserved/unused). `status`: `PENDING|BOUGHT`. Constraints (`V8`): `quantity > 0`; `BOUGHT` requires `bought_at` and `PENDING` forbids it; `AUTO_PRIORITY` requires `product_id`; partial unique index `(product_id) WHERE status = 'PENDING' AND deleted_at IS NULL` prevents two pending items for the same product. Moving to `BOUGHT` frees the product for a new automatic item if stock is still low.

**Stock and automatic items.** `stock(product)` is the sum of `quantity` of active (`deleted_at IS NULL`) `INGREDIENT` batches with `unit == product.default_unit` across all locations (no G↔KG or ML↔L conversion). If an item has `product_id`, its unit must equal `product.default_unit`. A pending `AUTO_PRIORITY` item exists if and only if the product is active, priority and `stock < min_quantity`; its quantity is the deficit and it keeps its UUID while only stock changes. Any non-automatic pending item for the same product (e.g. `MANUAL`, `DIET_SUGGESTION`) takes precedence and blocks creation/update of the automatic item; editing an `AUTO_PRIORITY` item converts it to `MANUAL`. `BOUGHT` is read-only history. The server recalculates in the same transaction after REST inventory/product mutations (`upsert`/`delete`/`consume`/`discard` of batches and `upsert`/`delete` of products), after `buy` and on `refresh`; `move`/`open`/`thaw`, manual PUT/DELETE and sync push do not recalculate. Product deletion (including via sync) cancels pending automatic items for that product and keeps manual items as a snapshot. Buying marks the item `BOUGHT` with server audit fields, creates the product if needed, adds an `INGREDIENT` `SEALED` batch with an `ADD` movement and recalculates for any remaining deficit. The app implements the same pure rule and shared inventory+shopping transaction (`0004`).

**Diet suggestions.** Suggestions are deterministic: for each group with a positive weekly target that is `LOW` or has no active stock, pick the first catalog food (ordered by `name_es` + UUID) with an applicable ration equivalence to its default unit. `quantity = weekly deficit × ration` (or 1 ration when only stock is missing), rounded to 3 decimals (`HALF_UP`); `OTROS` (target 0) is never suggested. In the list they are added as `DIET_SUGGESTION`: reuse any pending item with the same product or normalized name, link a product by catalog/name when possible and convert `G↔KG`/`ML↔L` exactly; they convert to `MANUAL` when edited via REST or sync. Sync rejects pending duplicates of suggestions by product/normalized name (`SHOPPING_ITEM_DUPLICATE`).

### Receipts and prices

| Table | Main fields |
|---|---|
| `stores` | `id`, `household_id`, `name`, `normalized_name` (unique per household), `created_at` |
| `receipts` | `id` (client UUID), `household_id`, `store_id` (nullable until confirmation), `purchased_at`, `total`, `raw_ocr_text`, `status` (`PENDING_REVIEW`/`CONFIRMED`), `parser_key`, `uploaded_by`, `confirmed_by`, `created_at`, `updated_at`, `confirmed_at`, `deleted_at` |
| `receipt_lines` | `id`, `receipt_id`, `line_no`, `raw_text`, `parsed_name`, `quantity`, `unit`, `unit_price` (optional), `total_price`, `matched_product_id` (optional), audit timestamps/users |
| `price_observations` | `id`, `household_id`, `product_id`, `store_id`, `receipt_line_id` (unique), `observed_on`, `unit_price`, `total_price` (`V11`), `normalized_price`, `base_unit` (`KG`/`L`/`UNIT`), `created_at` |

`V10` creates receipts, stores, lines and price observations; `V11` adds `price_observations.total_price` with backfill, `NOT NULL` and `CHECK > 0`, plus indexes by household/date and household/store/date.

- Receipts start `PENDING_REVIEW` with parser output already applied and become `CONFIRMED` only with a store, non-future date and positive total. Confirmed receipts are immutable and soft-deleted. Lines require `quantity > 0`, `unit` `UNIT|G|KG|ML|L`, `total_price > 0` and optional `unit_price >= 0`.
- `price_observations` are created **only** on confirmation (one per line; `observed_on = purchased_at`) and deleted when a confirmed receipt is soft-deleted. Local store names are normalized (no accents, lowercase, no punctuation/company suffixes) and unique per household.
- **Price normalization:** `PriceNormalizer` maps `UNIT→UNIT`, `G/KG→KG`, `ML/L→L`; `normalized_price = total_price / base quantity`, rounded `HALF_UP` to 4 decimals. Observation `unit_price` uses the printed line unit price or `total_price / quantity` rounded to 2 decimals. `total_price` is stored separately for monthly spending.
- **App local state:** `receipts.local_status` adds `PENDING_PARSE`, `PENDING_REVIEW`, `CONFIRM_PENDING`, `CONFIRMED`, `ERROR` plus `pending_confirmation` and `local_dirty`; `stores`/`receipt_lines` contain cache and drafts (cents/milli-units) with location, expiry source, matched product or local `new_product_id`. On confirmation, the local transaction fills `lot_id`, `movement_id`, `lot_quantity_milli` and `lot_unit` with client UUIDs (batch and `ADD` movement, quantity converted exactly to the product default unit). Those UUIDs travel in `POST /confirm` and sync so retries/out-of-order sync never duplicate products, batches, movements or observations. Permanent server rejection leaves `ERROR` with a visible reason; transient/offline failures stay `CONFIRM_PENDING` and retry on connectivity, foreground or login.
- **Spending** uses only `CONFIRMED` receipts and sums `total_price` of confirmed lines: `total = Σ byStore = Σ byGroup` (not the printed receipt total; discounts/discarded lines excluded). Default month is the current natural month in the household timezone. Group resolution: catalog food → `products.food_group` → `SIN_CLASIFICAR` (products deleted logically are included).
- **History/comparison:** history sorted by `observed_on` descending, tie-break `receiptLineId` ascending. Comparison groups by `base_unit` (`KG`, `L`, `UNIT`; never mixed): `latest*` is the greatest date (tie `receiptLineId` ascending), `averageNormalizedPrice` is the mean `HALF_UP` to 4 decimals, `observationCount`, and `cheapest` marks the minimum latest normalized price (ties mark all). Store ordering: latest normalized price ascending, average ascending, `storeId`; groups in order `KG`, `L`, `UNIT`.
- The app stores no local price observations and adds no Drizzle migration for prices; it computes spending, comparison and history on the fly from local `CONFIRMED` receipts, lines, stores, products and catalog, using `ReceiptService.refreshCache` to refresh the ticket cache.

### Notifications

| Table | Main fields |
|---|---|
| `notification_preferences` | `user_id` + `household_id` (PK), `days_before_default` (default 3), `daily_summary` (default false), `summary_time` (default `09:00`), `created_at`, `updated_at` |
| `notification_log` | `id`, `user_id`, `household_id`, `item_id` (`NULL` for daily summary), `kind` (`EXPIRING`/`DAILY_SUMMARY`), `sent_on` (local household date), `created_at` |

`V7` adds `CHECK (summary_time ~ HH:mm)` and cascading FKs. `notification_log` requires `item_id` for `EXPIRING` and forbids it for `DAILY_SUMMARY`, with partial unique indexes `(user_id, household_id, item_id, sent_on) WHERE kind = 'EXPIRING'` and `(user_id, household_id, sent_on) WHERE kind = 'DAILY_SUMMARY'`. Expiry notifications are per recipient user (each member has their own threshold); the daily summary is optional per user. The server job runs in the household timezone and `notification_log` prevents duplicates on retries. `device_tokens` upserts `last_seen` per `(user_id, fcm_token)`.

### Barcode lookups and nutrition configuration

- Barcode lookups have no database table; results are cached in memory in `BarcodeCache` (keyed by code, positive/negative TTLs, max size, no error caching). Household products only store `barcode` and optional `food_group`.
- Weekly nutrition targets and ration equivalences are backend configuration (`nutrition.*` in `application.yml`), not tables. The app caches the configuration JSON in `app_settings` and computes the weekly balance offline. Only `CONSUME` movements count. Unresolvable products or quantities without equivalence are reported in `unclassifiedRations` (using `OTROS` only as a generic converter) or omitted without inventing densities. Prepared dishes count as `PLATO_PREPARADO`: with `portions`, portions are distributed over the original batch quantity before its first consume/discard; otherwise group equivalences apply. `KG↔G` and `L↔ML` are exact; `UNIT` uses the group equivalence; rations are rounded to 3 decimals (`HALF_UP`); status compares exactly to the full weekly target (`IN_PROGRESS` Monday–Thursday of the current week; `LOW`/`BALANCED`/`HIGH` from Friday and for closed weeks; calendar up to 4 weeks back, leap years handled, week Monday–Sunday in the household timezone).
- There is no `recipe_cache` and no recipe provider. `user_dietary_profile.diet_type` remains nullable without `CHECK`.

## Expiry calculation

Expiry is calculated **on the client** in pure TypeScript (`features/inventory/domain/expiry/`) using `shelf_life_rules` synced to SQLite for offline use. The server stores the result and only validates that it is reasonable.

Dates are calendar days (`YYYY-MM-DD`); `location_since`, `opened_at` and `thawed_at` are converted to local dates using the **household timezone** (not UTC or the device timezone). `opened_at` and `thawed_at` are optional in `inventory_items`; rows in `OPENED`/`THAWED` without a timestamp have no calculable date (the user must enter one; no value is invented or backfilled).

| Situation | How `expires_on` is calculated |
|---|---|
| Closed (`SEALED`) in Pantry/Fridge with printed date | `printed_expiry` (`expiry_source = PRINTED`) |
| Closed (`SEALED`) in Pantry/Fridge without printed date | `purchased_on` (or creation day if missing) + rule days for `(food/group, location, SEALED)` (`RULE`) |
| Opened (`OPENED`) in Pantry/Fridge | Minimum of `printed_expiry` (if present) and `date(opened_at)` + rule days for `(food/group, location, OPENED)`; `PRINTED` wins ties, otherwise `RULE`; no rule → ask for a date |
| Freezer (`SEALED`/`OPENED`) | `date(location_since)` (day it was frozen) + rule days for `(food/group, FREEZER, state)` (`RULE`). **Ignores** the printed date |
| Thawed (`THAWED`) | `date(thawed_at)` + rule days for `(food/group, THAWED)` (1–2 days, `RULE`); overrides location while `THAWED` and is not recalculated when moved to Fridge/Pantry |
| Prepared dish (`PREPARED_DISH`) | Rules for group `PLATO_PREPARADO`: base date is creation/current location (`location_since`) or freeze/thaw date according to state |
| Manual edit | User value (`USER`) until location/state changes (`move`, `open`, `thaw`) recalculate and replace it |

**Rule lookup:** food-specific (`products.catalog_food_id`) first, then group. Within each level the exact location and state must match (`THAWED` ignores location). If no rule exists at either level, leave the date empty and ask the user — never invent one. A product without `catalog_food_id` may use `products.food_group` as fallback; with no food and no group it has no rule. When a specific food exists, its catalog group takes precedence. The seed includes group fallback rules for common combinations.

**Example (pumpkin):** sealed Pantry 90 days; opened Fridge 5 days; Freezer sealed 300 days. Moving the pumpkin to the Freezer recalculates as freeze day + 300 days, ignoring any printed date.

**Prepared dishes** use `PLATO_PREPARADO` rules for location/state (e.g. 3–4 days in fridge, 2–3 months frozen), counted from cooking/freezing (creation or freeze date). **Thawing** sets state `THAWED` and `thawed_at`, recalculates to thaw date + thaw rule (1–2 days) and shows the “consume within 1–2 days, do not refreeze without cooking” warning; location does not change automatically and moving to Fridge later keeps the thaw date. **Opening** is only offered from `SEALED` (Pantry/Fridge in UI), sets `opened_at` and applies the opened rule. Manual date edit sets `USER`; `move`/`open`/`thaw` recalculate and replace it.

Shelf-life durations are estimates. The UI must remind users to check appearance and smell, especially for cooked, opened or thawed food.

## Derived waste statistics

There is no waste-statistics table or migration. The backend `stats` module reads existing `inventory_movements` (`CONSUME` and `DISCARD`), `inventory_items` (including soft-deleted rows for unit/product), `products` (including soft-deleted rows), `food_catalog` and the household timezone; `WasteStatsCalculator` is pure and ports `WasteInventoryPort`/`WastePricePort` are implemented by inventory/prices adapters. The app mirrors the rules in `features/stats/domain` (milli-units, cents, `BigInt`, `HALF_UP`), reading SQLite via `statsLocalRepository` using the same receipts/prices snapshot.

- Period: inclusive local dates `YYYY-MM-DD` in the household timezone; default = current natural month. UTC bounds are local start of `from` to local start of the day after `to`. Both bounds are required together; max 366 inclusive days.
- Count only `CONSUME`/`DISCARD`; quantities are `abs(quantityDelta)` in the batch unit (`G`, `KG`, `ML`, `L`, `UNIT`), including soft-deleted batches/products. Prepared dishes (`product_id` null) group as `PLATO_PREPARADO` with null name/productId; group resolution is catalog → `products.food_group` → `SIN_CLASIFICAR`; movements without a batch are skipped defensively.
- Estimated value per movement: latest observation of the same household/product/base unit (`G/KG→KG`, `ML/L→L`, `UNIT→UNIT`) with `observed_on <= to` (latest date; tie `receiptLineId` ascending); converted quantity × `normalized_price`, rounded `HALF_UP` to 2 decimals per movement, then summed. No applicable price or prepared dish adds no value and increments `unpricedConsumedMovements`/`unpricedDiscardedMovements`.
- `wasteRate = discardedValue / (consumedValue + discardedValue)` rounded to 4 decimals (`null` when denominator is 0).
- Canonical orders: units `G`, `KG`, `ML`, `L`, `UNIT`; groups `FRUTA`, `VERDURA`, `PROTEINA`, `CEREAL`, `LEGUMBRE`, `LACTEO`, `GRASA`, `PLATO_PREPARADO`, `OTROS`, `SIN_CLASIFICAR`.
- `byUnit`/`byGroup` include only units/groups with movements; `topDiscarded` has up to 5 rows grouped by `(productId, unit)`: priced rows first by estimated value descending, then unpriced rows by quantity descending; tie-breaks group order, name (nulls last), `productId` (nulls last), unit. Empty period returns zero counters, empty arrays, zero amounts and `wasteRate: null`.
