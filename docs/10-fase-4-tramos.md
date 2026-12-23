# Fase 4 — Lista de la compra y prioritarios (plan por tramos)

> Documento de orientación para las sesiones que trabajen en la Fase 4. Resume alcance, decisiones cerradas y criterios de cada tramo. El criterio de "hecho" de la fase está en `docs/07-fases.md`; el modelo de datos, en `docs/03-modelo-datos.md`; la API, en `docs/05-api.md`.
>
> **Estado:** tramo **4a** completado (220 tests en verde en 18 suites con Node 22, lint y `tsc` limpios; sin cambios de backend), tramo **4b** completado (backend: migración `V8`, módulo `shopping`, recálculo desde inventario y sync `shopping_item`; 94 tests en verde con `mvn verify`, Spotless limpio) y tramo **4c** completado (app: lista offline-first, migración `0004`, recálculo compartido con inventario, sync `shopping_item` y pantalla; 250 tests en verde en 22 suites con Node 22, lint y `tsc` limpios; backend 94 tests en verde con `mvn verify`). **Fase 4 completada.**

## Estado y decisión de tramos

La Fase 4 se separa en **tres tramos** (4a, 4b y 4c). Ninguno añade librerías nativas: se prueba en el emulador Android con el development build actual, sin rebuild de EAS.

| Tramo | Contenido | Nativas / EAS | Criterio corto |
|---|---|---|---|
| **4a** | Consumir/descartar lotes en la app y configurar prioridad/mínimo en productos | No | Consumir y descartar funciona offline y sincroniza; la prioridad y el mínimo se guardan y viajan por sync |
| **4b** | Backend de la lista (`shopping`): migración `V8`, endpoints, compra atómica, recálculo y entidad de sync `shopping_item` | No | `mvn verify` en verde; API y sync gestionan lista manual y automática sin duplicados |
| **4c** | Lista de la compra offline-first en la app: SQLite, dominio de recálculo, pantalla, compra y sync | No | Consumir lo último de un prioritario lo añade a la lista en todos los móviles; comprar ingresa el lote |

No adelantar trabajo de un tramo posterior. Cada tramo termina con tests en verde, lint/`tsc` limpios y algo verificable; el commit y la etiqueta de la fase se proponen al cerrar 4c.

## Alcance de la Fase 4

**Entra:**
- Acciones de lote `consume` y `discard` en la app (parciales o totales), con movimientos `CONSUME`/`DISCARD`; descarte con motivo obligatorio.
- Configuración de productos prioritarios con cantidad mínima en la app (la API y el sync ya lo soportan desde la Fase 2).
- Módulo backend `shopping`: lista compartida manual, lista automática de prioritarios sin duplicados, compra (`buy`) que ingresa un lote al inventario, refresco (`refresh`) y sincronización por deltas.
- Lista de la compra en la app offline-first: alta/edición/borrado manual, recálculo automático, compra con ubicación y caducidad calculada en el cliente.

**No entra (se queda para su fase):**
- `RECIPE` y `DIET_SUGGESTION`: Fase 6 (recetas y dieta equilibrada). `GET /shopping/diet-suggestions` pertenece a la Fase 6, no a la 4. Los valores de `source` quedan reservados en el esquema.
- Pantalla de historial de comprados (`BOUGHT`): los ítems comprados se conservan y sincronizan para auditoría, pero la UI de Fase 4 solo muestra pendientes.
- Estadísticas de desperdicio (`consume` frente a `discard`, valor estimado): Fase 9.
- Recetas, tickets y recuperación de contraseña.

## Decisiones cerradas

### Propiedad del cálculo automático
- **El cliente calcula y guarda los `AUTO_PRIORITY` offline** en SQLite como pendientes de sync. El usuario ve la lista actualizada al instante aunque consuma, descarte o cambie un mínimo sin conexión.
- El servidor **replica la misma regla** en REST tras `consume`, `discard`, cambios de producto/lote, `buy` y `refresh`, para que la API sea coherente por sí sola.
- En **sync push** el servidor **no regenera** automáticos: acepta los `shopping_item` que envía el cliente, igual que con los movimientos. Si dos clientes offline generan un automático distinto para el mismo producto, el índice único parcial rechaza el segundo (`SHOPPING_ITEM_DUPLICATE`); el motor existente hace pull completo y elimina el fantasma rechazado.

### Stock y unidades
- `minQuantity` se mide **siempre en `product.defaultUnit`**.
- `stock(producto)` = suma de `quantity` de los lotes **activos** (`deleted_at IS NULL`) de tipo `INGREDIENTE` de ese producto cuya `unit` sea **exactamente** `defaultUnit`, en **todas las ubicaciones**.
- Sin conversiones G↔KG ni ML↔L. Un lote con otra unidad no suma para el mínimo.
- Si un ítem tiene `product_id`, su unidad debe ser `product.defaultUnit`; un ítem manual sin producto puede usar cualquier unidad.

### Regla y ciclo de vida del automático
- Debe existir un `AUTO_PRIORITY` pendiente si y solo si el producto está activo, es prioritario y `stock < minQuantity`.
- Cantidad = `minQuantity - stock`; unidad = `defaultUnit`; nombre = nombre del producto; `source = AUTO_PRIORITY`; `status = PENDING`.
- Si hay un pendiente no automático del mismo producto (`MANUAL`; en Fase 6 también `RECIPE`/`DIET_SUGGESTION`), no se crea ni actualiza el automático. Manda el manual. El índice único parcial garantiza un solo pendiente por producto.
- Si el automático existe y cambia el stock por debajo del mínimo, se actualiza su cantidad conservando el UUID. Si el stock llega al mínimo, el producto deja de ser prioritario o se borra, el automático pendiente se borra (lógico si ya se sincronizó; físico si nunca salió).
- Editar un `AUTO_PRIORITY` (nombre o cantidad) lo convierte en `MANUAL` para que el recálculo no pise la edición.
- Borrar un automático no lo recrea en el acto; sí en el siguiente cambio de stock/prioridad o al pulsar "recalcular".
- Al marcar comprado, el ítem pasa a `BOUGHT` (historial de solo lectura, sin UI en Fase 4). Si tras ingresar el lote el producto sigue por debajo del mínimo, el recálculo crea un nuevo `AUTO_PRIORITY` por lo que falte.
- En SQLite, el cambio de inventario y los cambios de `shopping_items` se guardan en la **misma transacción**.
- Disparantes del recálculo: `createItem`, `updateItem`, `consumeItem`, `discardItem`, `deleteItem`, `buyShoppingItem`, alta/edición/borrado de producto y `refresh`. `move`, `open` y `thaw` no cambian la cantidad total y no recalculan.
- El pull no recalcula: los cambios llegan ya resueltos por el servidor (REST) o por el cliente que los originó (sync).

## Modelo, API y sync (contrato para 4b/4c)

- **Migración `V8` (`shopping_items`):** `id`, `household_id`, `product_id` nullable, `name`, `quantity NUMERIC(12,3) > 0`, `unit`, `source` (`AUTO_PRIORITY|MANUAL|RECIPE|DIET_SUGGESTION`), `status` (`PENDING|BOUGHT`), `added_by`, `bought_by`, `bought_at`, `created_at`, `updated_at`, `updated_by`, `deleted_at`, FKs a hogar/producto/usuario. Índice único parcial `(product_id) WHERE status='PENDING' AND deleted_at IS NULL`. `BOUGHT` exige `bought_at`; `PENDING` lo prohíbe. Índice `(household_id, updated_at)` para el pull.
- **Endpoints** (cualquier miembro; recurso ajeno 404; bloqueo de la fila del hogar antes de escribir para el cursor):
  - `GET /shopping-items?status=PENDING` paginado; por defecto solo pendientes.
  - `PUT /shopping-items/{id}` upsert manual; `DELETE /shopping-items/{id}` borrado lógico. Un `BOUGHT` no se edita.
  - `POST /shopping-items/{id}/buy`: body con UUID del lote, cantidad real, ubicación, fechas/`expirySource` calculados por el cliente y `productId` o `newProduct` si el ítem no tenía producto. En una transacción crea producto si hace falta, lote `INGREDIENTE`, movimiento `ADD`, marca `BOUGHT` con `boughtAt`/`boughtBy` y asigna `productId` al ítem. Si ya estaba comprado, 409.
  - `POST /shopping/refresh`: recalcula todos los automáticos y devuelve 204.
  - `GET /shopping/diet-suggestions` queda diferido a Fase 6.
- **REST existente:** `consume`, `discard`, `PUT/DELETE` de lote y cambios de producto recalculan la lista automática en la misma transacción. Inventario expone consultas de solo lectura (productos prioritarios y stock) e invoca un puerto de recálculo implementado por `shopping`; ArchUnit verifica que no se usen repositorios de otro módulo.
- **Sync:** nueva entidad `shopping_item` en pull/push. Orden del push: productos UPSERT → lotes UPSERT → movimientos → lotes DELETE → shopping UPSERT → shopping DELETE → productos DELETE. El servidor fija `updated_at` y la auditoría desde el usuario autenticado; en pull se aplica LWW respetando filas locales pendientes y se limpian fantasmas rechazados. Rechazos nuevos: duplicado pendiente por producto y edición de un `BOUGHT` (`SHOPPING_ITEM_IMMUTABLE`). El borrado de producto cancela los automáticos pendientes del producto y deja los manuales como snapshot.

## Tramo 4a — Consumir, descartar y prioritarios en la app

### Dominio y datos
- `consumeItem(store, context, householdId, itemId, quantityMilli)` y `discardItem(store, context, householdId, itemId, quantityMilli, reason)`: validan lote activo, cantidad `> 0` y no superior a la restante; motivo de descarte obligatorio (1..255 tras recortar).
- Reducción parcial: actualizan cantidad, `updatedAt`, `PENDING_UPSERT`, `localRevision++`, `rejectedReason = null` y generan movimiento `CONSUME`/`DISCARD` con delta negativo (`reason` en descarte).
- Reducción hasta 0: si el lote ya se sincronizó alguna vez (`everSynced`), queda con cantidad 0, `deletedAt = ahora`, `PENDING_DELETE` y movimiento pendiente; si nunca se sincronizó, se borra físicamente con sus movimientos (no viaja al servidor). El sincronizador ya envía el movimiento antes del `DELETE` del lote.
- `discardItem` guarda el motivo recortado; `consumeItem` lo deja `null`. Error de dominio `insufficient_quantity` cuando se pide más de lo disponible.

### UI
- Formulario de producto (`ProductsScreen`): interruptor "Prioritario" y campo de cantidad mínima en la unidad por defecto; validación (mínimo obligatorio > 0 con hasta 9 enteros y 3 decimales), etiqueta en la lista (`Prioritario · mínimo 2 kg`). Al desactivar la prioridad, el mínimo se limpia.
- Detalle/edición de lote (`ItemFormScreen`): acciones "Consumir" y "Tirar" con cantidad (precargada con lo que queda, editable), motivo obligatorio en "Tirar", confirmación y errores de validación/dominio; tras reducción parcial se queda en el formulario con la cantidad actualizada y tras llegar a 0 vuelve atrás. Textos es/en con paridad.

**Hecho cuando:** `consumeItem`/`discardItem` funcionan offline y sincronizan (movimiento + reducción o `DELETE`), descartar exige motivo, un producto se marca prioritario con mínimo, se conserva y viaja por sync; tests Jest, `lint` y `tsc` en verde.

**Completado:** dominio (`consumeItem`/`discardItem`, `QuantityActionResult`, validaciones de cantidad/motivo/mínimo y error `insufficient_quantity`), UI de detalle de lote (Consumir/Tirar con cantidad precargada y motivo obligatorio en descarte) y de productos (prioritario/mínimo con etiqueta), textos es/en; tests de dominio, formularios, pantallas y sync (orden `CONSUME` antes del `DELETE` del lote y `DISCARD` con motivo). 220 tests en verde en 18 suites con Node 22, lint y `tsc` limpios; sin cambios de backend ni nativas. Verificación manual en emulador pendiente de la sesión de dispositivo.

## Tramo 4b — Backend de lista y contrato de sync (completado)

- `V8`, entidad/mapper/repositorio `shopping_items`, `ShoppingService` con CRUD manual, `buy`, `refresh` y recálculo; puerto de recálculo invocado por inventario; controlador y DTOs; validaciones y permisos.
- Entidad `shopping_item` en sync pull/push, orden, validaciones, auditoría, rechazos y limpieza de automáticos al borrar producto; actualizar `docs/03-modelo-datos.md`, `docs/05-api.md` y tests de deserialización.
- Tests de integración: stock por unidad exacta y todas las ubicaciones, automático frente a manual, sin duplicados, compra atómica, compra parcial con resto pendiente, refresh idempotente, cambios REST de inventario/producto, 404 entre hogares, sync push/pull, duplicado rechazado y ArchUnit.
- **Hecho cuando:** `mvn verify` en verde; Swagger permite marcar prioritario, consumir, ver el automático, comprarlo y refrescar; el sync transporta la lista y rechaza duplicados correctamente.

**Completado:** migración `V8__shopping_list.sql` (`shopping_items` con FK compuesta a producto/hogar, CHECK de `BOUGHT`/`PENDING` y `AUTO_PRIORITY` con producto, índice único parcial `(product_id) WHERE status='PENDING' AND deleted_at IS NULL` e índice `(household_id, updated_at)`), módulo `shopping` (entidad, enums, mapper, repositorio, DTOs, `ShoppingController`, `ShoppingService` y `ShoppingRecalculator`). Endpoints `GET/PUT/DELETE /shopping-items`, `POST /shopping-items/{id}/buy` (producto nuevo o existente, lote `INGREDIENTE` `SEALED` con movimiento `ADD`, marca `BOUGHT` y recálculo en una transacción) y `POST /shopping/refresh` (204); `diet-suggestions` queda diferido a Fase 6. El recálculo vive tras el puerto `ShoppingRecalculationPort` que invocan los servicios REST de inventario/producto; `InventoryQueryService` expone stock por unidad exacta y productos de solo lectura; los cambios por sync no regeneran automáticos y el borrado de producto por sync cancela solo los automáticos de ese producto dejando los manuales como snapshot. Sync: entidad `shopping_item` en pull/push con auditoría del servidor, rechazos `SHOPPING_ITEM_DUPLICATE`/`SHOPPING_ITEM_IMMUTABLE` y `INVALID_PAYLOAD`/`NOT_FOUND`; el motor de la app (4c) enviará en orden productos → lotes → movimientos → lotes DELETE → shopping UPSERT → shopping DELETE → productos DELETE. Errores REST nuevos `error.invalid.shopping.data` (400), `error.shopping.item.duplicate` e `error.shopping.item.immutable` (409), con textos es/en. ArchUnit comprueba que `shopping` no use repositorios de otros módulos y que `inventory` no use `shopping.repository`. Docs `03`, `05`, `10` y `AGENTS.md` actualizados. **94 tests en verde con `mvn verify`** (7 de integración nuevos en `ShoppingIntegrationTest`, más deserialización de `ShoppingItemPayload` y 2 reglas ArchUnit); sin cambios en la app ni librerías nativas.

## Tramo 4c — Lista de la compra en la app offline-first (completado)

- Migración Drizzle `0004_shopping_items.sql`, dominio puro de stock/recálculo, store/repositorio local con transacción compartida inventario+shopping, casos de uso de ítems manuales, compra local (producto existente o creación rápida, ubicación obligatoria, cantidad real, caducidad con el motor de la Fase 3, aviso si falta regla) y enganche atómico del recálculo en los casos de uso de inventario/producto.
- `wire.ts`/`syncTypes.ts`/`syncRepository.ts` con `shopping_item` (push, pull, fantasmas, conflictos), `MemoryInventoryStore` de tests y actualización del notificador de cambios locales.
- Pantalla de lista accesible desde Inventario: pendientes con origen, alta/edición manual, borrado, botón recalcular, flujo de compra, estados vacío/error/offline y textos es/en.
- Tests Jest de dominio, store, sync y pantallas; prueba manual en emulador con dos clientes (app + API): consumir lo último de un prioritario crea el automático en ambos sin duplicados, offline aparece al instante, compra ingresa el lote y quita el pendiente, manual manda sobre automático, refresh.
- Actualizar `AGENTS.md`, `docs/07-fases.md` y `docs/09`/docs afectados; proponer commit y etiqueta de cierre.
- **Hecho cuando:** criterio de "hecho" de la fase verificado en emulador, tests/lint/`tsc` verdes y `mvn verify` en verde.

**Completado:** migración Drizzle `0004_shopping_items.sql` (`shopping_items` con `source`/`status`, CHECK de `BOUGHT`/`PENDING`, `AUTO_PRIORITY` con producto, `ever_synced`/`sync_status`/`local_revision`/`rejected_reason`, índices por hogar/actualizado y hogar/estado; snapshot y `migrations.js` actualizados). Dominio puro en `features/shopping/domain`: enums con test de paridad, `ShoppingError`, validaciones, `planAutoPriorityRecalculation`/`recalculateAutoPriorityItems` (stock por unidad exacta en todas las ubicaciones, manual manda, conserva el UUID del automático y solo toca `updated_at` si cambia, borrado lógico si `everSynced` y físico si no), casos de uso manuales (convierten `AUTO_PRIORITY` en `MANUAL`, rechazan duplicado pendiente del mismo producto y `BOUGHT` inmutable), borrado y `buyShoppingItem` (producto existente o creación rápida, ubicación obligatoria, cantidad real, lote `INGREDIENTE` `SEALED` + movimiento `ADD`, caducidad con el motor de la Fase 3 y origen manual/aviso de regla ausente, marca `BOUGHT`, recálculo). `AppStore` + `runInTransaction` comparten transacción SQLite entre inventario y lista; `createProduct`/`updateProduct`/`deleteProduct`/`createItem`/`updateItem`/`consumeItem`/`discardItem`/`deleteItem` recalculan atómicamente y `move`/`open`/`thaw` no; `withLocalChangeNotifier` notifica una vez tras confirmar; el borrado de un producto nunca sincronizado desvincula los manuales. Sync: entidad `shopping_item` en `syncTypes`/`wire`/`syncRepository`/`MemoryInventoryStore`, orden de push productos UPSERT → lotes UPSERT → movimientos → lotes DELETE → shopping UPSERT → shopping DELETE → productos DELETE, pull LWW respetando pendientes locales, limpieza de fantasmas `REJECTED`, rechazos `SHOPPING_ITEM_DUPLICATE`/`SHOPPING_ITEM_IMMUTABLE` y conteos de pendientes/rechazados. UI: `ShoppingScreen` en `/shopping` accesible desde Inventario, pendientes con origen, alta/edición/borrado con confirmación, botón recalcular, flujo de compra con ubicación/cantidad/producto existente o nuevo/catálogo/vista previa de caducidad, estados vacío/error/offline y textos es/en. Tests: **250 en verde en 22 suites** con Node 22, lint y `tsc` limpios (`shopping-domain`, `shopping-sync`, `shopping-screen`, `shopping-mappers`); backend **94 tests** en verde con `mvn verify`. Prueba manual en emulador `Medium_Phone_API_37.0` con el development build actual (sin rebuild EAS): migración `0004` aplicada sobre la base SQLite existente; backend Docker reconstruido con el código actual; el cliente API creó un producto prioritario de 2 L y un lote de 1 L que la app trajo por pull; en modo avión, consumir el último lote dejó `Offline · 3 pending` y añadió al instante `Leche 4c · 2 L · Automático`; al volver la red se sincronizaron el movimiento `CONSUME`, el `DELETE` del lote y el `AUTO_PRIORITY` y la API devolvió un único pendiente con el mismo UUID y el lote agotado; editar el automático a 1,5 L en la app lo pasó a `MANUAL` y `POST /shopping/refresh` no creó otro; comprar en Despensa (1,5 L) creó el lote y un nuevo `AUTO_PRIORITY` de 0,5 L, sacó el comprado de pendientes y `Recalcular` en la app fue idempotente sin duplicados; el formulario de compra mostró el aviso de regla ausente. Sin nativas nuevas ni cambios de backend en 4c.

## Riesgos y verificaciones

- **Doble generación offline:** dos clientes pueden crear automáticos distintos para el mismo producto; el índice único parcial + rechazo + pull completo deben converger sin duplicados. Probar en 4b (backend) y 4c (dos clientes).
- **Unidades:** sin conversión; documentar en la UI del mínimo que se mide en la unidad por defecto del producto y que solo cuentan lotes con esa unidad.
- **Migraciones sobre datos existentes:** `V8` y `0004` son aditivas; probar la migración local sobre una base con datos como se hizo con `0001`.
- **Orden de sync:** los movimientos de un consumo deben aplicarse antes del `DELETE` del lote; el push debe enviar los cambios de shopping después de los de inventario que los originan y antes de borrar productos.
- **Sin nativas:** no añadir dependencias nativas ni rebuild de EAS.
