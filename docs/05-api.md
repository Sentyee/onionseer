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
- Documentación con OpenAPI/Swagger. Rate limiting en `/auth/*` y llamadas a APIs externas: pendiente (no implementado; previsto para la Fase 9). Open Food Facts se mitiga con caché Caffeine en memoria, timeouts y `User-Agent` obligatorio (ver `GET /barcodes/{code}`).

## Endpoints

### Auth y usuario
| Método | Ruta | Descripción |
|---|---|---|
| POST | `/auth/register` | Crear cuenta |
| POST | `/auth/login` | Access y refresh token |
| POST | `/auth/refresh` | Rota el refresh token |
| POST | `/auth/logout` | Revoca el refresh token |
| POST | `/auth/password/forgot` y `/reset` | Recuperar contraseña (no implementado; diferido a la Fase 9) |
| GET/PATCH | `/users/me` | Perfil |
| PUT | `/users/me/dietary-profile` | Dieta y alergias (`dietType` sin valores cerrados ni CHECK todavía) |
| POST/DELETE | `/users/me/devices` | Upsert/baja del token FCM del móvil con `{fcmToken}` en el cuerpo (204, idempotente, solo del usuario autenticado; la baja solo borra filas de su usuario) |
| DELETE | `/users/me` | Borrar cuenta y datos |

La recuperación de contraseña (`/auth/password/forgot` y `/reset`) queda fuera de la Fase 3 y pospuesta a la Fase 9; requiere un proveedor de email que no está en el stack actual.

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

### Tickets y precios (opcional; Fases 7–8; Fase 7 en curso por 7a)
Plan definitivo, contratos actualizados y tramos en `docs/12-fase-7-tramos.md`. Los endpoints de esta tabla todavía no están implementados.
| Método | Ruta | Descripción |
|---|---|---|
| POST | `/households/{hid}/receipts` | Envía el texto OCR; devuelve borrador `PENDING_REVIEW` |
| GET | `/households/{hid}/receipts` | Listar |
| GET/DELETE | `/households/{hid}/receipts/{id}` | Ver o borrar |
| PUT | `/receipts/{id}` | Corregir líneas, tienda, fecha, emparejamientos |
| POST | `/receipts/{id}/confirm` | Crea lotes y observaciones de precio |
| GET | `/households/{hid}/prices/products/{pid}` | Historial de precios |
| GET | `/households/{hid}/prices/compare?productId=` | Comparativa por tienda (precio normalizado) |
| GET | `/households/{hid}/spending?month=YYYY-MM` | Gasto mensual por tienda y grupo |

La imagen del ticket nunca sale del móvil.

### Notificaciones y estadísticas
| Método | Ruta | Descripción |
|---|---|---|
| GET/PUT | `/households/{hid}/notification-preferences` | Preferencias del usuario autenticado en el hogar (cualquier miembro; no-miembro 404): `daysBeforeDefault` (1..30, por defecto 3), `dailySummary` (por defecto `false`) y `summaryTime` (`HH:mm`, por defecto `09:00`). GET sin fila devuelve los valores por defecto sin crearla; PUT valida rango/formato y normaliza omitidos a los defaults |
| GET | `/households/{hid}/stats/waste?from=&to=` | Consumido frente a tirado y valor estimado (Fase 9, no implementado) |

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
