# API REST

## Convenciones
- Base `/api/v1`. Todo lo que pertenece a un hogar cuelga de `/households/{hid}/...`; un filtro de seguridad comprueba la pertenencia en cada petición.
- Autenticación: `Authorization: Bearer <JWT>` (~15 min) + refresh token rotatorio. Solo `/auth/*` es público.
- Idioma: cabecera `Accept-Language` (es/en).
- Errores: ProblemDetail (RFC 7807), con lista de campos inválidos en errores de validación.
- Paginación: `?page=0&size=20` en listados. La sincronización usa cursores, no páginas.
- Escrituras idempotentes: `PUT /recurso/{uuid}` hace upsert (el UUID lo genera el cliente). Un reintento tras un corte de red no duplica.
- `updated_at` lo pone siempre el servidor.
- Un recurso de otro hogar devuelve 404, no 403.
- Documentación con OpenAPI/Swagger. En perfil `prod` (desde 9a) Swagger/OpenAPI, `/actuator/info` y demás endpoints de actuator no esenciales están deshabilitados, y las rutas inexistentes devuelven `404` `ProblemDetail` con código `error.not.found`.
- Rate limiting en memoria (desde 9b): filtro `RateLimitFilter` tras la autenticación JWT con reglas configurables en `security.rate-limit.*` (Caffeine acotado con ventana fija por regla). Límites por defecto: `login` 10/min, `register` 5/min, `password/forgot` 5/min, `password/reset` 10/min, `refresh`/`logout` 60/min por IP; `GET /barcodes/**` 30/min por usuario autenticado (o IP si no lo hay). Clave por IP remota (`RemoteAddr`); `X-Forwarded-For` solo se usa si `security.rate-limit.trust-forwarded-for=true`, pensado para un proxy propio que sobrescriba la cabecera. `OPTIONS` y health no se limitan. Al superar el límite responde `429` `application/problem+json` con `Retry-After` en segundos, `code: "error.rate.limit"` y mensaje es/en. Es un límite por instancia: un despliegue horizontal necesitaría un almacén compartido. En tests generales se desactiva (`security.rate-limit.enabled=false` en `src/test/resources/application.properties`); en desarrollo/producción está activo por defecto y es ajustable por entorno (`RATE_LIMIT_*`).

## Endpoints

### Auth y usuario
| Método | Ruta | Descripción |
|---|---|---|
| POST | `/auth/register` | Crear cuenta |
| POST | `/auth/login` | Access y refresh token |
| POST | `/auth/refresh` | Rota el refresh token |
| POST | `/auth/logout` | Revoca el refresh token |
| POST | `/auth/password/forgot` | Solicitar recuperación de contraseña (siempre `202` vacío, sin enumerar cuentas) |
| POST | `/auth/password/reset` | Restablecer contraseña con token de un solo uso (`204`) |
| GET/PATCH | `/users/me` | Perfil |
| PUT | `/users/me/dietary-profile` | Dieta y alergias (`dietType` sin valores cerrados ni CHECK todavía) |
| POST/DELETE | `/users/me/devices` | Upsert/baja del token FCM del móvil con `{fcmToken}` en el cuerpo (204, idempotente, solo del usuario autenticado; la baja solo borra filas de su usuario) |
| DELETE | `/users/me` | Borrar cuenta y datos |

**Recuperación de contraseña (desde 9b):** ambos endpoints son públicos y están sujetos a rate limiting. `POST /auth/password/forgot` recibe `{ email }` (formato válido y ≤255 caracteres) y responde **siempre `202` vacío** exista o no la cuenta y aunque falle el envío (el error se registra sin filtrar al cliente). Si el usuario existe, invalida sus tokens de recuperación anteriores no usados, crea un token aleatorio de 32 bytes (solo guarda su hash SHA-256 en `password_reset_tokens`), con TTL por defecto de 30 minutos (`password-reset.ttl-minutes`, `PASSWORD_RESET_TTL_MINUTES`) y envía el enlace `onionseer://reset-password?token=...` mediante `PasswordResetSender` (SMTP detrás de interfaz, log solo en desarrollo, noop en tests). `POST /auth/password/reset` recibe `{ token, newPassword }`, valida la contraseña (8–72 caracteres, como el registro), consume el token una sola vez de forma transaccional (bloqueo pesimista), actualiza el hash BCrypt y revoca todos los refresh tokens activos y el resto de tokens de recuperación del usuario; responde `204`. Token ausente, caducado o ya usado → `400` `error.invalid.password.reset` es/en. En perfil `prod` el arranque exige `PASSWORD_RESET_MODE=smtp`, `SPRING_MAIL_HOST` y `PASSWORD_RESET_FROM` real (`ProductionConfigValidator`). En desarrollo con Docker Compose se añade Mailpit (`http://localhost:8025`, SMTP en `mailpit:1025`) para ver los correos sin credenciales externas; el sender de log solo está permitido fuera de `prod`.

### Hogares
| Método | Ruta | Descripción |
|---|---|---|
| POST / GET | `/households` | Crear / mis hogares |
| GET/PATCH/DELETE | `/households/{hid}` | Ver, editar, borrar (ADMIN) |
| GET | `/households/{hid}/members` | Miembros y roles |
| PATCH/DELETE | `/households/{hid}/members/{uid}` | Cambiar rol (ADMIN), expulsar (ADMIN) o salir |
| POST | `/households/{hid}/invitations` | Generar código (ADMIN) |
| POST | `/households/join` | Unirse con código |

### Catálogo (solo lectura, requiere sesión)
| Método | Ruta | Descripción |
|---|---|---|
| GET | `/catalog/foods?q=` | Listado completo/autocompletado (≈200 alimentos; `q` opcional; sin paginación) |
| GET | `/catalog/shelf-life-rules?since=` | Reglas de vida útil (se sincronizan a la app; `since` opcional con instante ISO para cambios) |
| GET | `/barcodes/{code}` | Open Food Facts vía backend, con caché Caffeine (requiere sesión; no depende del hogar) |

`GET /barcodes/{code}` (tramo 5a): acepta códigos de 8–14 dígitos (`trim` de espacios exteriores); si no, `400` `error.invalid.barcode`. Consulta Open Food Facts v3 tras `BarcodeProductProvider` con `User-Agent` configurable, timeouts y caché Caffeine (clave por código, TTL configurable para encontrados y para no encontrados, sin cachear errores). Devuelve `200` con `{ barcode, name, brand, defaultUnit, foodGroup, catalogFoodId }`: `name` localizado por `Accept-Language` (`product_name_es`/`product_name_en` con fallback a `product_name`, máx. 120 caracteres), `brand` opcional, `defaultUnit` inferida de `product_quantity_unit` (`g`→`G`, `kg`→`KG`, `ml`→`ML`, `l`→`L`; si no `UNIT`), `foodGroup` mapeado de `categories_tags` (puede ser `null`) y `catalogFoodId` del alimento concreto si la coincidencia es clara (puede ser `null`). `404` `error.barcode.not.found` si OFF no lo conoce o no tiene nombre; `503` `error.barcode.provider.unavailable` si OFF falla, responde 429/5xx o hay timeout/red. El mapeo de categorías es determinista y no inventa grupo ni alimento; ver `docs/08-tramos-fases-2-6.md`. Datos de Open Food Facts bajo ODbL (atribución en README).

### Inventario (rutas bajo `/households/{hid}`)
| Método | Ruta | Descripción |
|---|---|---|
| GET | `/products` | Listar productos |
| PUT/DELETE | `/products/{id}` | Crear/editar y borrar (incluye `isPriority` y `minQuantity`; desde 5a admite `foodGroup` opcional) |
| GET | `/items` | Listar lotes. Filtros: `location`, `state`, `kind`, `expiringBefore`, `q` |
| PUT/DELETE | `/items/{id}` | Crear/editar lote (incluye platos preparados con `kind=PREPARED_DISH`) |
| POST | `/items/{id}/move` | Cambiar de ubicación (`toLocation`) |
| POST | `/items/{id}/open` | Marcar como abierto |
| POST | `/items/{id}/thaw` | Descongelar |
| POST | `/items/{id}/consume` | Consumir una cantidad |
| POST | `/items/{id}/discard` | Tirar una cantidad, con motivo |
| GET | `/items/{id}/movements` | Historial del lote |

- En la Fase 3 el lote y el sync incorporan `openedAt`/`thawedAt` opcionales (instantes UTC) y `PUT /items/{id}` + sync/pull los devuelven; `POST /items/{id}/open` y `/thaw` fijan su timestamp con la hora del servidor. La caducidad la sigue calculando el cliente; el servidor solo valida que sea razonable.
- Desde 5a `products` incluye `foodGroup` opcional (`FRUTA|VERDURA|PROTEINA|CEREAL|LEGUMBRE|LACTEO|GRASA|PLATO_PREPARADO|OTROS`) en `PUT /products/{id}`, `ProductResponse` y el payload de producto de sync. Si se envía `catalogFoodId`, el grupo se deriva del alimento del catálogo (y un `foodGroup` explícito distinto responde 400); sin `catalogFoodId`, el grupo opcional se valida contra la lista. Los productos antiguos lo mantienen `null`. `foodGroup` sirve de respaldo para las reglas de vida útil por grupo cuando no hay alimento concreto.

### Lista de la compra (bajo `/households/{hid}`)
| Método | Ruta | Descripción |
|---|---|---|
| GET | `/shopping-items` | Ver la lista paginada (`?status=PENDING` por defecto; `BOUGHT` para el historial; excluye borrados) |
| PUT/DELETE | `/shopping-items/{id}` | Upsert manual (deja `source=MANUAL` y convierte un `AUTO_PRIORITY` editado) y borrado lógico |
| POST | `/shopping-items/{id}/buy` | Marcar comprado e ingresar el lote al inventario en una transacción |
| POST | `/shopping/refresh` | Recalcular ítems automáticos (204, idempotente sin cambios reales) |
| GET | `/shopping/diet-suggestions` | Sugerencias deterministas de compra para la semana en curso (devuelve hasta una por grupo deficitario o sin stock activo) |

Cualquier miembro (MEMBER o ADMIN); hogar o recurso ajeno 404. `PUT /shopping-items/{id}` recibe `productId` opcional, `name`, `quantity` (>0, hasta 9 enteros y 3 decimales) y `unit`; si trae `productId` el producto debe estar activo en el hogar (si no 404) y `unit` debe igualar `product.defaultUnit`. Un pendiente duplicado del mismo producto responde 409 (`error.shopping.item.duplicate`); editar o borrar un `BOUGHT` responde 409 (`error.shopping.item.immutable`). `GET /shopping-items` devuelve `ShoppingItemResponse` (`id`, `productId`, `name`, `quantity`, `unit`, `source`, `status`, `addedBy`, `boughtBy`, `boughtAt`, `createdAt`, `updatedAt`, `deletedAt`).

`POST /shopping-items/{id}/buy` recibe `itemId` (UUID del lote nuevo), `quantity` real comprada, `location`, `purchasedOn`/`printedExpiry`/`expiresOn`/`expirySource` calculados por el cliente y, si el ítem no tenía producto, exactamente uno de `productId` (producto activo existente) o `newProduct` (`id`, `catalogFoodId`, `name`, `barcode`, `foodGroup`, `defaultUnit`, `isPriority`, `minQuantity`). En una sola transacción crea el producto si hace falta, crea el lote `INGREDIENTE` `SEALED` (unidad del producto) con movimiento `ADD`, marca el ítem `BOUGHT` con `boughtAt`/`boughtBy` del servidor y asigna `productId`; después recalcula los automáticos (si el stock sigue bajo el mínimo aparece un `AUTO_PRIORITY` nuevo por el déficit). Si el ítem ya estaba comprado o el lote ya existe responde 409/400 coherente. Cualquier fallo revierte toda la compra.

**Recálculo y stock:** ver `docs/03-modelo-datos.md`. `stock` suma solo lotes activos `INGREDIENTE` con la unidad exacta `product.defaultUnit` en todas las ubicaciones. `consume`, `discard`, `PUT`/`DELETE` de lote y de producto (REST) disparan el recálculo en la misma transacción; `move`/`open`/`thaw` no. `refresh` fuerza el recálculo. La lista automática se reevalúa sola tras cada consumo o descarte y en la compra.

### Dieta equilibrada (Fase 6, completada)
Las recetas y cualquier proveedor externo de recetas quedan descartados del alcance. El análisis usa solo datos propios por grupos de alimentos (referencia tipo «plato saludable»). Tramos 6a (configuración y caché), 6b (motor semanal y endpoint), 6c (pantalla Dieta, detalle local de alimentos y avisos con la despensa) y 6d (sugerencias de compra con `DIET_SUGGESTION`) implementados. El detalle de alimentos, los avisos de despensa y la generación de sugerencias en la app son cálculos locales sobre SQLite, sin tablas nuevas; el backend replica el equilibrio y ofrece sugerencias deterministas para paridad de API.

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/nutrition/targets` | Configuración versionada de objetivos semanales por grupo y equivalencias de raciones (requiere sesión; no depende del hogar) |
| GET | `/households/{hid}/nutrition/balance?weekStart=YYYY-MM-DD` | Raciones estimadas frente al objetivo semanal completo por grupo en la semana natural lunes-domingo según la zona horaria del hogar. `weekStart` opcional (por defecto semana actual); debe ser lunes, no futuro y no anterior a 4 semanas atrás, si no `400 error.invalid.nutrition.period`. Devuelve `{ weekStart, weekEnd, inProgress, elapsedDays, groups: [{ group, rations, targetRations, status }], unclassifiedRations }`. En la semana en curso `status=IN_PROGRESS` de lunes a jueves; desde el viernes y en semanas cerradas es `LOW`/`BALANCED`/`HIGH` frente al objetivo completo. Cualquier miembro; hogar ajeno 404 |
| GET | `/households/{hid}/shopping/diet-suggestions` | Sugerencias deterministas de compra para la semana en curso: por cada grupo con objetivo > 0 que esté `LOW` o sin stock activo propone el primer alimento del catálogo (orden `nameEs` + UUID) con equivalencia aplicable a su unidad por defecto y cantidad = déficit semanal × ración (o 1 ración si solo falta stock), redondeada a 3 decimales; `OTROS` (objetivo 0) no se sugiere. Devuelve `{ weekStart, weekEnd, inProgress, elapsedDays, suggestions: [{ group, reason: LOW|NO_STOCK, foodCatalogId, nameEs, nameEn, quantity, unit }] }`. Cualquier miembro; hogar ajeno 404 |

El cálculo de `balance` y de `diet-suggestions` se replica en el dominio puro TypeScript de la app (que calcula offline desde SQLite); el backend sirve para paridad de API. Solo cuentan movimientos `CONSUME` (`DISCARD` no cuenta); los productos sin grupo resoluble o cantidades sin equivalencia se informan en `unclassifiedRations` usando `OTROS` como conversor genérico (sin asignar ese grupo) o se omiten sin inventar densidades. Los platos preparados cuentan como `PLATO_PREPARADO`: con `portions` se reparten sobre la cantidad original del lote antes de su primer consumo/descarte; si no, usan las equivalencias del grupo. `KG↔G` y `L↔ML` son exactos; `UNIT` usa la equivalencia del grupo; raciones redondeadas a 3 decimales (`HALF_UP`) y estado por comparación exacta con el objetivo semanal completo. En la lista de la compra, `DIET_SUGGESTION` viaja por sync (el servidor no regenera automáticos, rechaza duplicados pendientes por producto o nombre normalizado con `SHOPPING_ITEM_DUPLICATE` y convierte a `MANUAL` al editarlo por REST o sync); en REST `PUT /shopping-items/{id}` sigue dejando `MANUAL`. Errores de periodo con textos es/en; contrato y verificación en `docs/08-tramos-fases-2-6.md`.

### Tickets y precios (Fases 7 y 8a–8c completadas; historial, comparador y gasto mensual disponibles)
Plan definitivo, contratos actualizados y tramos en `docs/12-fase-7-tramos.md`. Implementados en 7b (cualquier miembro; hogar o recurso ajeno 404; sesión obligatoria):
| Método | Ruta | Descripción |
|---|---|---|
| POST | `/households/{hid}/receipts` | Envía `{ id, rawText }` (1–20 000 caracteres); selecciona parser, crea/reutiliza tienda si se detecta y devuelve borrador `PENDING_REVIEW`. Idempotente por `id`: mismo `id` y texto devuelve el existente; mismo `id` con texto distinto → 409 `error.receipt.text.mismatch` |
| GET | `/households/{hid}/receipts?status=&page=&size=` | Listado paginado no borrado, más reciente primero; resumen sin texto OCR |
| GET | `/households/{hid}/receipts/{id}` | Detalle con texto OCR, tienda, fecha, total, estado y líneas |
| PUT | `/households/{hid}/receipts/{id}` | Guarda correcciones del borrador (`storeId`/`storeName`, `purchasedAt`, `total`, líneas completas; permite añadir, editar, reordenar y eliminar). Solo `PENDING_REVIEW`; confirmado → 409 `error.receipt.immutable` |
| POST | `/households/{hid}/receipts/{id}/confirm` | Confirma y, en una transacción, crea/actualiza productos nuevos si procede, crea/verifica lotes con caducidad del cliente y movimiento `ADD` con UUID de cliente, guarda líneas definitivas y crea una observación por línea. Idempotente: si ya está confirmado devuelve 200 sin efectos nuevos |
| DELETE | `/households/{hid}/receipts/{id}` | Borrado lógico; si estaba confirmado elimina también sus observaciones de precio (204) |
| GET | `/households/{hid}/stores` | Tiendas del hogar para el selector de revisión |

**Parsers:** `ReceiptParserSelector` elige `MercadonaReceiptParser`, `LidlReceiptParser` o `GenericReceiptParser` (respaldo para Carrefour, Spar y otras cadenas) por firma del texto. Detectan tienda por cabecera, fecha, total (evitando subtotal/IVA/IGVA/cambio), cantidades/unidades, precios unitarios opcionales y líneas de continuación de cantidad/peso; ignoran cabeceras, impuestos, pagos, descuentos y líneas con importe ≤ 0. Son Java puro y deterministas; nunca crean lotes ni observaciones.

**Confirmación:** incluye tienda (`storeId` o `storeName`), fecha no futura, total > 0 y líneas con `product` (`productId` activo del hogar o `newProduct` con el formato de la compra de lista) y `lot` (`id`, `location`, `state=SEALED`, `purchasedOn`, `printedExpiry`, `expiresOn`, `expirySource`, `quantity`, `unit` en unidad por defecto del producto y `movementId`). La app convierte la cantidad a la unidad del producto cuando `G↔KG` o `ML↔L` es exacto. Un fallo revierte toda la confirmación; los errores de datos son ProblemDetail 400 `error.invalid.receipt.data` con `errors[].field` cuando aplica, y las validaciones de campos usan `error.validation`.

**Normalización de precios (`prices`):** `PriceNormalizer` (UNIT→UNIT, G/KG→KG, ML/L→L; `normalized_price = total_price / cantidad base`, `HALF_UP` a 4 decimales). La observación usa el `unitPrice` impreso en la línea o, si falta, `total_price / quantity` a 2 decimales y guarda además `total_price` (V11) para el gasto mensual. Desde el tramo 8a `prices` expone consultas de solo lectura (cualquier miembro; hogar o producto ajeno 404; las observaciones solo existen para tickets confirmados y el borrado del ticket las elimina):

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/households/{hid}/prices/products/{productId}/history?from=&to=` | Historial del producto ordenado por fecha descendente (`receiptLineId` como desempate): tienda, fecha, `unitPrice` (2 decimales), `normalizedPrice` (4 decimales) y `baseUnit`. `from`/`to` ISO `YYYY-MM-DD` opcionales e inclusivos; inválidos o `from > to` → 400 `error.invalid.price.range`. Producto existe en el hogar sin observaciones → 200 con `observations: []` |
| GET | `/households/{hid}/prices/products/{productId}/comparison?from=&to=` | Comparativa por tienda agrupada por `baseUnit` (`KG`, `L`, `UNIT`; nunca mezcla unidades): por tienda `latestNormalizedPrice`/`latestUnitPrice`/`latestObservedOn` (mayor fecha; empate `receiptLineId` ascendente), `averageNormalizedPrice` (media `HALF_UP` a 4 decimales), `observationCount` y `cheapest` (mínimo `latestNormalizedPrice` del grupo, empates marcados). Orden: precio reciente ascendente, media ascendente, `storeId`; grupos en orden `KG`, `L`, `UNIT` |
| GET | `/households/{hid}/prices/spending?month=YYYY-MM` | Gasto mensual = suma de `total_price` de líneas confirmadas (`total = Σ byStore = Σ byGroup`, no el total impreso del ticket). `month` opcional (por defecto mes actual en la zona horaria del hogar); formato inválido → 400 `error.invalid.price.month`. Devuelve `{ month, from, to, total, lineCount, byStore: [{ storeId, storeName, total }], byGroup: [{ group, total }] }`; `byStore` por importe descendente y `storeId`, `byGroup` en orden canónico con `SIN_CLASIFICAR` para productos sin grupo resoluble (catálogo → `products.food_group` → `SIN_CLASIFICAR`) |

Los cálculos son Java puro (`PriceInsightsCalculator`) con `HALF_UP`; `prices` resuelve nombres/grupos con los puertos `PriceProductPort` (implementado en `inventory`) y `PriceStorePort` (implementado en `receipts`). Detalle en `docs/13-fase-8-tramos.md`. El tramo 8c no cambia estos contratos: las pantallas `/prices` y `/prices/[productId]` leen SQLite y calculan en el dominio puro TypeScript; solo usan `ReceiptService.refreshCache` para actualizar la caché local de tickets cuando hay red, y estos endpoints quedan para paridad de API y otros clientes.

La imagen del ticket nunca sale del móvil. La app confirma offline-first: primero crea en una transacción SQLite local los productos/lotes/movimientos con los UUID de cliente (`CONFIRM_PENDING`) y después envía el `POST /confirm`; sin red o ante un fallo transitorio se reintenta al recuperar conexión, primer plano o inicio de sesión, y un rechazo permanente deja el ticket en `ERROR` con el motivo visible. El doble envío y el sync en cualquier orden son idempotentes por los UUID compartidos.

### Notificaciones y estadísticas
| Método | Ruta | Descripción |
|---|---|---|
| GET/PUT | `/households/{hid}/notification-preferences` | Preferencias del usuario autenticado en el hogar (cualquier miembro; no-miembro 404): `daysBeforeDefault` (1..30, por defecto 3), `dailySummary` (por defecto `false`) y `summaryTime` (`HH:mm`, por defecto `09:00`). GET sin fila devuelve los valores por defecto sin crearla; PUT valida rango/formato y normaliza omitidos a los defaults |
| GET | `/households/{hid}/stats/waste?from=&to=` | Estadísticas de desperdicio del hogar (tramo 9d): movimientos `CONSUME`/`DISCARD` entre fechas locales inclusivas `YYYY-MM-DD` (por defecto mes natural actual en la zona horaria del hogar; si falta uno, fecha inválida, `from > to` o rango > 366 días → 400 `error.invalid.stats.range` es/en). Cualquier miembro; hogar ajeno o no-miembro 404. Devuelve `{ from, to, consumedMovements, discardedMovements, byUnit, estimatedValue, byGroup, topDiscarded }` |

**Estadísticas de desperdicio (`stats`, tramo 9d):** solo cuentan los movimientos `CONSUME` y `DISCARD` del periodo (instantes UTC desde el inicio local de `from` hasta el inicio local del día siguiente a `to`). La cantidad es `abs(quantityDelta)` en la unidad del lote (`inventory_items.unit`), también cuando el lote o el producto están borrados lógicamente. Los platos preparados (`product_id` nulo) se agrupan como `PLATO_PREPARADO` con nombre y `productId` nulos; el resto resuelve el grupo por catálogo (`catalog_food_id`) → `products.food_group` → `SIN_CLASIFICAR`. `byUnit` solo incluye unidades con movimientos en orden `G`, `KG`, `ML`, `L`, `UNIT` (3 decimales); `byGroup` solo grupos con movimientos en orden canónico `FRUTA`, `VERDURA`, `PROTEINA`, `CEREAL`, `LEGUMBRE`, `LACTEO`, `GRASA`, `PLATO_PREPARADO`, `OTROS`, `SIN_CLASIFICAR`. El valor estimado usa la última observación de precio del propio hogar del mismo producto y unidad base (`G/KG→KG`, `ML/L→L`, `UNIT→UNIT`) con `observed_on <= to` (mayor fecha; empate por `receiptLineId` ascendente), convierte la cantidad a unidad base, multiplica por `normalized_price` y redondea `HALF_UP` a 2 decimales por movimiento antes de sumar. Sin observación aplicable o en platos preparados el movimiento no suma valor y se contabiliza en `unpricedConsumedMovements`/`unpricedDiscardedMovements`; las cantidades siempre se muestran. `wasteRate = discarded / (consumed + discarded)` redondeado `HALF_UP` a 4 decimales o `null` si el denominador es 0. `topDiscarded` agrupa hasta 5 filas por `(productId, unit)`: primero las que tienen `estimatedValue` (valor descendente), después las no valoradas (cantidad descendente), con desempates por orden de grupo, nombre (nulos al final), `productId` (nulos al final) y unidad. Periodo vacío → 200 con contadores 0, arrays vacíos, importes 0 y `wasteRate: null`. En backend `WasteStatsCalculator` es puro y los adaptadores `InventoryWasteAdapter` (inventory) y `PriceWasteAdapter` (prices) implementan los puertos propios de `stats.service` (sin repositorios ajenos, regla ArchUnit); no hay tabla ni migración nueva.

El job diario del servidor (`NotificationJobService`, tick configurable cada 15 min por defecto con `NOTIFICATIONS_JOB_CRON`) usa la zona horaria del hogar: envía alertas de caducidad próxima (`EXPIRING`) a partir de `NOTIFICATIONS_EXPIRING_TIME` (09:00 local por defecto) a los miembros con token registrado según su umbral y, si está activo, un resumen diario por usuario a su `summaryTime`; la deduplicación se guarda en `notification_log`. Envía por `PushSender`: Firebase Admin si hay credenciales `FIREBASE_CREDENTIALS_PATH` o `FIREBASE_PROJECT_ID`/`FIREBASE_CLIENT_EMAIL`/`FIREBASE_PRIVATE_KEY`; `NoopPushSender` en desarrollo/tests sin credenciales (en perfil `prod` o modo `firebase` falla claro si faltan). Los tokens inválidos/no registrados que devuelve FCM se eliminan.

## Sincronización
| Método | Ruta | Descripción |
|---|---|---|
| GET | `/households/{hid}/sync/pull?since=<cursor>` | Todo lo cambiado desde el cursor (incluidos borrados lógicos) y un `nextCursor` |
| POST | `/households/{hid}/sync/push` | Lote de cambios hechos offline; responde el resultado de cada uno |

- Cada cambio del push lleva `entity`, `id`, `operation` (UPSERT|DELETE) y `payload`. La respuesta indica por cada uno si se aplicó o se rechazó y por qué; la app no reintenta los rechazados. Códigos de `reason`: `INVALID_PAYLOAD`, `NOT_FOUND`, `PRODUCT_HAS_ACTIVE_ITEMS`, `MOVEMENT_IMMUTABLE`, `SHOPPING_ITEM_DUPLICATE`, `SHOPPING_ITEM_IMMUTABLE`.
- Entidades: `inventory_item`, `inventory_movement`, `product` y `shopping_item` (orden alfabético para el desempate del cursor). Desde 5a el payload de `product` incluye `foodGroup` opcional con las mismas reglas de validación que REST. Los movimientos de inventario se envían como eventos nuevos, nunca se editan; los `shopping_item` viajan con `productId`, `name`, `quantity`, `unit`, `source` y `status` (el servidor fija `updated_at` y la auditoría con el usuario autenticado). En el push, el servidor **no** regenera automáticos: acepta los `shopping_item` que calculó el cliente, salvo duplicado pendiente del mismo producto (`SHOPPING_ITEM_DUPLICATE`) o edición/borrado de un `BOUGHT` (`SHOPPING_ITEM_IMMUTABLE`). El borrado de producto por sync cancela los automáticos pendientes de ese producto y deja los manuales como snapshot. Orden de push esperado del cliente: productos UPSERT → lotes UPSERT → movimientos → lotes DELETE → shopping UPSERT → shopping DELETE → productos DELETE.
- El cursor es un valor opaco construido por el servidor (tupla `(timestamp, entidad, id)`), nunca una hora calculada por el cliente.

## Permisos
| Acción | MEMBER | ADMIN |
|---|---|---|
| Ver y editar inventario, lista, tickets; marcar prioritarios | Sí | Sí |
| Invitar, expulsar, cambiar roles | No | Sí |
| Editar ajustes o borrar el hogar | No | Sí |
| Salir del hogar | Sí | Sí (si es el único admin, debe nombrar otro) |
