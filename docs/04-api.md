# REST API

## Conventions

- Base path `/api/v1`. Every household-scoped route lives under `/households/{hid}/...`; a security filter checks membership on each request.
- Authentication: `Authorization: Bearer <JWT>` (~15 minutes) plus a rotating refresh token. Only `/auth/*` is public (health is also accessible).
- Language: `Accept-Language` (`es`/`en`).
- Errors: `ProblemDetail` (RFC 7807) with a stable `code` and localized message; validation errors include a field-error list. Unknown routes and routes unavailable in `prod` return `404` ProblemDetail `error.not.found`.
- Pagination: `?page=0&size=20` on list endpoints. Synchronization uses cursors, not pages.
- Idempotent writes: `PUT /resource/{uuid}` upserts with a client-generated UUID; retries after network interruptions do not duplicate data.
- `updated_at` is always set by the server.
- A resource belonging to another household returns `404`, never `403`.
- OpenAPI/Swagger is enabled in development. In the `prod` profile (`SPRING_PROFILES_ACTIVE=prod`), Swagger/OpenAPI, `/actuator/info` and non-essential actuator endpoints are disabled.

### Rate limiting

`RateLimitFilter` runs after JWT authentication and uses bounded Caffeine fixed-window counters configured by `security.rate-limit.*`. Default limits:

| Rule | Default | Key |
|---|---|---|
| `POST /auth/login` | 10/min | Remote IP |
| `POST /auth/register` | 5/min | Remote IP |
| `POST /auth/password/forgot` | 5/min | Remote IP |
| `POST /auth/password/reset` | 10/min | Remote IP |
| `POST /auth/refresh`, `/auth/logout` | 60/min | Remote IP |
| `GET /barcodes/**` | 30/min | Authenticated user ID (remote IP fallback) |

The key uses `RemoteAddr`; `X-Forwarded-For` is honored only when `security.rate-limit.trust-forwarded-for=true` behind a trusted proxy that overwrites the header. `OPTIONS` and health are not limited. Exceeding a limit returns `429` `application/problem+json` with `Retry-After` (seconds), `code: "error.rate.limit"` and a localized message (`es`/`en`). Counters are per instance; horizontal scaling requires a shared store. Tests disable the limiter by default (`security.rate-limit.enabled=false`); development/production enable it unless configured otherwise (`RATE_LIMIT_*`).

## Endpoints

### Auth and account

| Method | Path | Description |
|---|---|---|
| POST | `/auth/register` | Create account (`email`, `password` 8–72, `displayName`, optional `locale` `es`/`en`) |
| POST | `/auth/login` | Return access and refresh tokens |
| POST | `/auth/refresh` | Rotate refresh token |
| POST | `/auth/logout` | Revoke refresh token |
| POST | `/auth/password/forgot` | Request password reset (always empty `202`, no account enumeration) |
| POST | `/auth/password/reset` | Reset password with one-time token (`204`) |
| GET/PATCH | `/users/me` | Read/update profile (`displayName`, `locale`) |
| PUT | `/users/me/dietary-profile` | Store diet type and allergies (`dietType` has no closed values/CHECK yet) |
| POST/DELETE | `/users/me/devices` | Upsert/unregister the mobile FCM token with `{ "fcmToken": "..." }` (`204`, idempotent, only the authenticated user's rows) |
| DELETE | `/users/me` | Delete account and data (`204`); returns `409` and deletes nothing if the user is the last `ADMIN` of a household with other members or the last member of a household with data |

**Password reset.** Both endpoints are public and rate-limited. `POST /auth/password/forgot` accepts `{ "email": "..." }` (valid format, ≤255 chars) and **always returns `202` with an empty body** whether or not the account exists and even if sending fails (the error is logged without leaking it). If the user exists, all previous unused reset tokens for that user are marked used, a random 32-byte token is generated (only its SHA-256 hash is stored in `password_reset_tokens`), expires after 30 minutes by default (`password-reset.ttl-minutes`, `PASSWORD_RESET_TTL_MINUTES`), and the link `onionseer://reset-password?token=...` is sent via `PasswordResetSender` (SMTP; logging sender only outside `prod`; no-op in tests). `POST /auth/password/reset` accepts `{ "token": "...", "newPassword": "..." }`, validates the password (8–72 chars like registration), consumes the token once under a pessimistic lock, updates the BCrypt hash, revokes all active refresh tokens and remaining reset tokens, and returns `204`. Missing, expired or used token → `400` `error.invalid.password.reset` (`es`/`en`). In `prod` startup requires `PASSWORD_RESET_MODE=smtp`, `SPRING_MAIL_HOST` and a real `PASSWORD_RESET_FROM`. Docker Compose development uses Mailpit (`http://localhost:8025`, SMTP `mailpit:1025`).

**Account deletion.** `DELETE /users/me` detaches the user from households using the last-admin/sole-member rules and deletes the user row in one transaction; cascading FKs remove refresh tokens, dietary profile, devices and memberships. A conflict (`409`) rolls back everything. In the app, `SessionStore.deleteAccount()` calls the backend first and only clears tokens, SQLite, FCM registration, sync state, session and theme preference after `204`; conflicts (`account_delete_conflict`) and network failures are shown localized without touching local data.

### Households

| Method | Path | Description |
|---|---|---|
| POST / GET | `/households` | Create / list my households (paged) |
| GET/PATCH/DELETE | `/households/{hid}` | Read, edit, delete (ADMIN) |
| GET | `/households/{hid}/members` | Members and roles |
| PATCH/DELETE | `/households/{hid}/members/{uid}` | Change role (ADMIN), remove member (ADMIN) or leave |
| POST | `/households/{hid}/invitations` | Generate single-use invitation code (ADMIN) |
| POST | `/households/join` | Join a household with a code |

`POST /households` accepts `{ name, currency?, timezone? }`; defaults are `EUR` and `Europe/Madrid`. Invitation codes are 10 uppercase characters, unique and expire after 7 days by default.

### Catalog and barcodes

| Method | Path | Description |
|---|---|---|
| GET | `/catalog/foods?q=` | Full catalog/autocomplete (~200 foods; optional `q`; no pagination; session required) |
| GET | `/catalog/shelf-life-rules?since=` | Shelf-life rules cached by the app; optional ISO instant `since` for incremental changes |
| GET | `/barcodes/{code}` | Open Food Facts lookup through the backend with Caffeine cache (session required; no household) |

`GET /barcodes/{code}` accepts 8–14 digits (outer spaces trimmed); otherwise `400` `error.invalid.barcode`. It calls Open Food Facts v3 through `BarcodeProductProvider` with configurable `User-Agent`, timeouts and Caffeine cache (keyed by code, separate TTLs for hits/misses, errors not cached). `200` response: `{ barcode, name, brand, defaultUnit, foodGroup, catalogFoodId }`.
- `name`: localized from `Accept-Language` (`product_name_es`/`product_name_en` with `product_name` fallback, max 120 chars).
- `brand`: optional.
- `defaultUnit`: inferred from `product_quantity_unit` (`g→G`, `kg→KG`, `ml→ML`, `l→L`; otherwise `UNIT`).
- `foodGroup`: mapped from `categories_tags` (nullable); `catalogFoodId`: concrete catalog food when the match is clear (nullable). Mapping is deterministic and never invents a group/food.
- `404` `error.barcode.not.found` if OFF does not know the code or has no name; `503` `error.barcode.provider.unavailable` if OFF fails, returns 429/5xx or times out. Open Food Facts data is ODbL (attribution in README and Licenses).

### Inventory (under `/households/{hid}`)

| Method | Path | Description |
|---|---|---|
| GET | `/products` | List products |
| PUT/DELETE | `/products/{id}` | Create/update and delete (includes `isPriority`, `minQuantity`, optional `foodGroup`) |
| GET | `/items` | List batches; filters `location`, `state`, `kind`, `expiringBefore`, `q` |
| PUT/DELETE | `/items/{id}` | Create/update and delete batch (prepared dishes use `kind=PREPARED_DISH`) |
| POST | `/items/{id}/move` | Change location (`toLocation`) |
| POST | `/items/{id}/open` | Mark opened |
| POST | `/items/{id}/thaw` | Mark thawed |
| POST | `/items/{id}/consume` | Consume a quantity |
| POST | `/items/{id}/discard` | Discard a quantity with reason |
| GET | `/items/{id}/movements` | Batch movement history |

- Batches and sync include optional `openedAt`/`thawedAt` UTC instants; `PUT /items/{id}` and sync pull return them, while `POST /items/{id}/open` and `/thaw` set them using server time. Expiry is still calculated by the client; the server only validates reasonableness.
- `products` accepts optional `foodGroup` (`FRUTA|VERDURA|PROTEINA|CEREAL|LEGUMBRE|LACTEO|GRASA|PLATO_PREPARADO|OTROS`) in `PUT /products/{id}`, `ProductResponse` and sync product payloads. With `catalogFoodId`, the group is derived from the catalog food and a conflicting explicit `foodGroup` returns `400`; without `catalogFoodId`, the explicit group is validated against the list. Existing products may keep `null`; `foodGroup` is a fallback for shelf-life rules.

### Shopping list (under `/households/{hid}`)

| Method | Path | Description |
|---|---|---|
| GET | `/shopping-items` | Paged list (`?status=PENDING` default; `BOUGHT` for history; excludes deleted) |
| PUT/DELETE | `/shopping-items/{id}` | Manual upsert (sets `source=MANUAL`, converts edited `AUTO_PRIORITY`) and soft delete |
| POST | `/shopping-items/{id}/buy` | Mark bought and add the batch to inventory in one transaction |
| POST | `/shopping/refresh` | Recalculate automatic items (`204`, idempotent when nothing changes) |
| GET | `/shopping/diet-suggestions` | Deterministic suggestions for the current week (at most one per low/out-of-stock group) |

Any member (`MEMBER` or `ADMIN`); foreign household/resource `404`. `PUT /shopping-items/{id}` accepts optional `productId`, `name`, `quantity` (> 0, up to 9 integer and 3 decimal digits) and `unit`; with `productId`, the product must be active in the household (else `404`) and `unit` must equal `product.defaultUnit`. A duplicate pending item for the same product returns `409` `error.shopping.item.duplicate`; editing or deleting a `BOUGHT` item returns `409` `error.shopping.item.immutable`. `GET /shopping-items` returns `ShoppingItemResponse` (`id`, `productId`, `name`, `quantity`, `unit`, `source`, `status`, `addedBy`, `boughtBy`, `boughtAt`, `createdAt`, `updatedAt`, `deletedAt`).

`POST /shopping-items/{id}/buy` accepts `itemId` (new batch UUID), `quantity`, `location`, client-calculated `purchasedOn`/`printedExpiry`/`expiresOn`/`expirySource` and, if the item had no product, exactly one of `productId` (active existing product) or `newProduct` (`id`, `catalogFoodId`, `name`, `barcode`, `foodGroup`, `defaultUnit`, `isPriority`, `minQuantity`). In one transaction it creates the product if needed, adds an `INGREDIENT` `SEALED` batch (product unit) with an `ADD` movement, marks the item `BOUGHT` with server `boughtAt`/`boughtBy` and assigns `productId`, then recalculates automatic items (creating a new deficit `AUTO_PRIORITY` if stock remains below minimum). Already bought items or an existing batch return a coherent `409`/`400`; any failure rolls back the whole purchase. Stock is defined in [Data model](03-data-model.md#shopping-list).

### Nutrition (balanced diet)

| Method | Path | Description |
|---|---|---|
| GET | `/nutrition/targets` | Versioned configuration of weekly group targets and ration equivalences (session required; no household) |
| GET | `/households/{hid}/nutrition/balance?weekStart=YYYY-MM-DD` | Estimated rations vs. full weekly target per group for the natural Monday–Sunday week in the household timezone. `weekStart` optional (default current week); must be a Monday, not in the future and not more than 4 weeks back, else `400` `error.invalid.nutrition.period`. Returns `{ weekStart, weekEnd, inProgress, elapsedDays, groups: [{ group, rations, targetRations, status }], unclassifiedRations }`. During the current week `status=IN_PROGRESS` Monday–Thursday; from Friday and for closed weeks it is `LOW`/`BALANCED`/`HIGH` against the full target. Any member; foreign household `404`. |
| GET | `/households/{hid}/shopping/diet-suggestions` | Deterministic shopping suggestions for the current week: for each group with target > 0 that is `LOW` or has no active stock, propose the first catalog food (ordered by `nameEs` + UUID) with an equivalence applicable to its default unit and `quantity` = weekly deficit × ration (or 1 ration if only stock is missing), rounded to 3 decimals; `OTROS` (target 0) is not suggested. Returns `{ weekStart, weekEnd, inProgress, elapsedDays, suggestions: [{ group, reason: LOW|NO_STOCK, foodCatalogId, nameEs, nameEn, quantity, unit }] }`. Any member; foreign household `404`. |

- The app computes `balance` and `diet-suggestions` offline in pure TypeScript; the backend exists for API parity. Only `CONSUME` movements count (`DISCARD` does not). `DIET_SUGGESTION` travels through sync (the server does not regenerate automatic items; it rejects pending duplicates by product/normalized name with `SHOPPING_ITEM_DUPLICATE` and converts to `MANUAL` when edited via REST or sync). `PUT /shopping-items/{id}` still sets `MANUAL`. Details and rounding rules are in [Data model](03-data-model.md#barcode-lookups-and-nutrition-configuration).

### Receipts and prices

| Method | Path | Description |
|---|---|---|
| POST | `/households/{hid}/receipts` | Send `{ id, rawText }` (1–20,000 chars); selects parser, creates/reuses a store when detected and returns a `PENDING_REVIEW` draft. Idempotent by `id`: same `id` + same text returns the existing draft; same `id` with different text → `409` `error.receipt.text.mismatch` |
| GET | `/households/{hid}/receipts?status=&page=&size=` | Paged non-deleted list, newest first; summary excludes OCR text |
| GET | `/households/{hid}/receipts/{id}` | Detail with OCR text, store, date, total, status and lines |
| PUT | `/households/{hid}/receipts/{id}` | Save draft corrections (`storeId`/`storeName`, `purchasedAt`, `total`, complete lines; add/edit/reorder/remove). Only `PENDING_REVIEW`; confirmed → `409` `error.receipt.immutable` |
| POST | `/households/{hid}/receipts/{id}/confirm` | Confirm in one transaction: create/update new products if needed, create/verify batches with client-calculated expiry and `ADD` movement using client UUIDs, save final lines and create one price observation per line. Idempotent: already confirmed returns `200` with no new effects |
| DELETE | `/households/{hid}/receipts/{id}` | Soft delete; if confirmed, also removes its price observations (`204`) |
| GET | `/households/{hid}/stores` | Household stores for the review selector |

**Parsers.** `ReceiptParserSelector` picks `MercadonaReceiptParser`, `LidlReceiptParser` or `GenericReceiptParser` (fallback for Carrefour, Spar and other formats) based on text signatures. They detect store header, date and total (avoiding subtotal/VAT/change lines), quantities/units, optional unit prices and continuation lines for weight/quantity; they ignore headers, taxes, payments, discounts and non-positive lines. Parsers are pure deterministic Java and never create batches or observations.

**Confirmation.** Includes store (`storeId` or `storeName`), non-future purchase date, total > 0 and lines with `product` (active household `productId` or `newProduct` in the same shape as shopping buy) and `lot` (`id`, `location`, `state=SEALED`, `purchasedOn`, `printedExpiry`, `expiresOn`, `expirySource`, `quantity`, `unit` in the product's default unit and `movementId`). The app converts quantity when `G↔KG` or `ML↔L` is exact. Any failure rolls back the confirmation; data errors are `400` `error.invalid.receipt.data` with `errors[].field` where applicable; field validation uses `error.validation`.

**Price queries** (read-only; any member; foreign household/product `404`; observations exist only for confirmed receipts and are removed when the receipt is deleted):

| Method | Path | Description |
|---|---|---|
| GET | `/households/{hid}/prices/products/{productId}/history?from=&to=` | Product history sorted by date descending (`receiptLineId` tie-break): store, date, `unitPrice` (2 decimals), `normalizedPrice` (4 decimals) and `baseUnit`. Optional inclusive ISO dates `YYYY-MM-DD`; invalid or `from > to` → `400` `error.invalid.price.range`. Existing product without observations → `200` with `observations: []` |
| GET | `/households/{hid}/prices/products/{productId}/comparison?from=&to=` | Store comparison grouped by `baseUnit` (`KG`, `L`, `UNIT`; never mixed): per store `latestNormalizedPrice`/`latestUnitPrice`/`latestObservedOn` (greatest date; tie `receiptLineId` ascending), `averageNormalizedPrice` (mean `HALF_UP` to 4 decimals), `observationCount` and `cheapest` (minimum `latestNormalizedPrice` in the group; ties marked). Order: latest price ascending, average ascending, `storeId`; groups in order `KG`, `L`, `UNIT` |
| GET | `/households/{hid}/prices/spending?month=YYYY-MM` | Monthly spending = sum of confirmed line `total_price` (`total = Σ byStore = Σ byGroup`, not the printed receipt total). `month` optional (default current month in household timezone); invalid format → `400` `error.invalid.price.month`. Returns `{ month, from, to, total, lineCount, byStore: [{ storeId, storeName, total }], byGroup: [{ group, total }] }`; `byStore` by amount descending then `storeId`; `byGroup` in canonical order with `SIN_CLASIFICAR` for products without a resolvable group (catalog → `products.food_group` → `SIN_CLASIFICAR`) |

Calculations are pure Java (`PriceInsightsCalculator`) with `HALF_UP`; `prices` resolves names/groups via `PriceProductPort` (inventory) and `PriceStorePort` (receipts). The app renders `/prices` and `/prices/[productId]` entirely from SQLite and pure TypeScript, using `ReceiptService.refreshCache` only to refresh the local ticket cache when online; these endpoints provide API parity.

The receipt image never leaves the phone. The app confirms offline-first: it first creates products/batches/movements with client UUIDs in a local SQLite transaction (`CONFIRM_PENDING`) and then sends `POST /confirm`; offline/transient failures retry on connectivity, foreground or login, and a permanent rejection leaves the ticket in `ERROR` with a visible reason. Double submission and sync in either order are idempotent because of the shared UUIDs.

### Notifications and waste statistics

| Method | Path | Description |
|---|---|---|
| GET/PUT | `/households/{hid}/notification-preferences` | Preferences of the authenticated user in the household (any member; non-member `404`): `daysBeforeDefault` (1..30, default 3), `dailySummary` (default `false`) and `summaryTime` (`HH:mm`, default `09:00`). GET without a row returns defaults without creating one; PUT validates range/format and normalizes omitted fields to defaults |
| GET | `/households/{hid}/stats/waste?from=&to=` | Household waste statistics: `CONSUME`/`DISCARD` movements between inclusive local dates `YYYY-MM-DD` (default current natural month in household timezone; if only one bound, invalid date, `from > to` or range > 366 days → `400` `error.invalid.stats.range` `es`/`en`). Any member; foreign household/non-member `404`. Returns `{ from, to, consumedMovements, discardedMovements, byUnit, estimatedValue, byGroup, topDiscarded }` |

**Waste rules.** See [Data model and domain rules](03-data-model.md#derived-waste-statistics) for the complete algorithm (units, groups, estimated value from the household's own latest price with `observed_on <= to`, `wasteRate` to 4 decimals, top 5 ordering, empty period). `WasteStatsCalculator` is pure; `InventoryWasteAdapter` and `PriceWasteAdapter` implement `stats`-owned ports without accessing foreign repositories (ArchUnit rule). The app mirrors the rules in `features/stats`.

**Notification job.** `NotificationJobService` ticks every 15 minutes by default (`NOTIFICATIONS_JOB_CRON`) in the household timezone. It sends upcoming-expiry alerts (`EXPIRING`) from `NOTIFICATIONS_EXPIRING_TIME` (default 09:00 local) to members with a registered token according to their threshold and, when enabled, a per-user daily summary at their `summaryTime`; `notification_log` prevents duplicate sends. `PushSender` uses Firebase Admin if `FIREBASE_CREDENTIALS_PATH` or `FIREBASE_PROJECT_ID`/`FIREBASE_CLIENT_EMAIL`/`FIREBASE_PRIVATE_KEY` are configured, otherwise `NoopPushSender` outside `prod`/Firebase mode (which fails clearly if credentials are missing). Invalid/unregistered FCM tokens returned by Firebase are removed.

## Synchronization

| Method | Path | Description |
|---|---|---|
| GET | `/households/{hid}/sync/pull?since=<cursor>` | Everything changed since the cursor (including soft deletes) plus `nextCursor` |
| POST | `/households/{hid}/sync/push` | Batch of offline changes; returns per-change results |

- Each push change has `entity`, `id`, `operation` (`UPSERT|DELETE`) and `payload`. The response reports whether each change was applied or rejected and why; the app does not retry rejected changes. Rejection `reason` codes: `INVALID_PAYLOAD`, `NOT_FOUND`, `PRODUCT_HAS_ACTIVE_ITEMS`, `MOVEMENT_IMMUTABLE`, `SHOPPING_ITEM_DUPLICATE`, `SHOPPING_ITEM_IMMUTABLE`.
- Entities: `inventory_item`, `inventory_movement`, `product` and `shopping_item` (alphabetical order for cursor tie-breaks). Product payloads include optional `foodGroup` with the same validation as REST. Inventory movements are new events, never edited. `shopping_item` payloads include `productId`, `name`, `quantity`, `unit`, `source` and `status`; the server sets `updated_at` and audit fields from the authenticated user. During push the server **does not** regenerate automatic items: it accepts client-computed `shopping_item`s except pending duplicates for the same product (`SHOPPING_ITEM_DUPLICATE`) or edits/deletes of `BOUGHT` items (`SHOPPING_ITEM_IMMUTABLE`). Product deletion via sync cancels pending automatic items for that product and keeps manual items as a snapshot. Expected client push order: product upserts → batch upserts → movements → batch deletes → shopping upserts → shopping deletes → product deletes.
- The cursor is an opaque server-built value over `(timestamp, entity, id)`, never a client-calculated time.
- Sync runs on login/household change, app foreground, network recovery, local-change debounce and manual refresh. The app forces a full pull and clears rejected pending ghosts after a rejection.

## Permissions

| Action | MEMBER | ADMIN |
|---|---|---|
| View/edit inventory, shopping list, receipts; mark priorities | Yes | Yes |
| Invite, remove members, change roles | No | Yes |
| Edit household settings or delete household | No | Yes |
| Leave household | Yes | Yes (must appoint another admin if sole admin) |
| Read nutrition balance, prices, waste statistics and receipt history | Yes | Yes |
