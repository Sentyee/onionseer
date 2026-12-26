# Fase 8 — Historial y comparador de precios (tramos 8a–8c)

> Plan definitivo acordado antes de implementar la Fase 8. El estado global está en `docs/07-fases.md` y `AGENTS.md`; el historial de las fases 2–6 está en `docs/08-tramos-fases-2-6.md` y el plan de la Fase 7 en `docs/12-fase-7-tramos.md`.
> La etiqueta prevista de cierre de la fase es **`v0.9`**.

## Alcance y decisiones cerradas

- **Solo tickets confirmados del propio hogar.** Las `price_observations` ya se crean únicamente al confirmar un ticket (tramo 7b), una por línea, y se eliminan cuando el ticket se borra lógicamente. La Fase 8 no crea observaciones desde borradores, tickets pendientes, datos externos, scraping ni APIs de terceros. En la app solo cuentan los tickets con `localStatus = 'CONFIRMED'` (ya aceptados por el servidor); `CONFIRM_PENDING`, `ERROR`, borradores y tickets de otros hogares quedan excluidos. Un ticket confirmado offline aparece en cuanto el `POST /confirm` devuelve 200 y la caché local se actualiza.
- **Normalización ya resuelta en 7b.** Se mantiene `PriceNormalizer`: `UNIT → UNIT`, `G`/`KG → KG`, `ML`/`L → L`; `normalized_price = total_price / cantidad en unidad base`, redondeo `HALF_UP` a 4 decimales. La observación conserva `unit_price` (precio unitario impreso o `total_price / quantity` a 2 decimales) y `normalized_price`.
- **Gasto mensual = líneas confirmadas, no el total impreso del ticket.** Se suma `total_price` de cada línea confirmada. Así `total = Σ byStore = Σ byGroup` y quedan fuera las líneas no alimentarias eliminadas en la revisión obligatoria; los descuentos o redondeos globales del ticket que no se reparten en líneas no se reflejan. La pantalla lo explica de forma breve. Esta decisión exige guardar `total_price` en `price_observations`.
- **App offline-first con paridad en backend.** Las pantallas leen solo SQLite y calculan historial, comparador y gasto mensual con dominio TypeScript puro sobre los tickets confirmados, líneas, tiendas, productos y catálogo ya cacheados. No se añade tabla local ni migración Drizzle. El backend replica los mismos cálculos (Java puro) y expone endpoints para paridad de API y otros clientes; la app no consulta esos endpoints para pintar la pantalla. Un refresco manual o los disparadores existentes actualizan la caché de tickets mediante `ReceiptService.refreshCache` y después se relee SQLite.
- **Backend modular.** El módulo `prices` es dueño de las observaciones, reglas puras y endpoints de consulta. No depende de `receipts` ni accede a repositorios ajenos (ArchUnit): resuelve nombres de tienda y datos de producto mediante puertos propios implementados por los módulos dueños (`PriceStorePort` en `receipts` y `PriceProductPort` en `inventory`), siguiendo el patrón de `ReceiptInventoryPort`/`NutritionLedgerPort`.
- **Comparación solo dentro de la misma unidad base.** Un producto puede tener observaciones en `KG`, `L` o `UNIT` (p. ej. comprado al peso y envasado); nunca se comparan precios entre unidades base distintas. Se agrupa por `baseUnit`.
- **Grupo de alimentos con la misma resolución que dieta/caducidad.** Si el producto tiene `catalogFoodId`, manda el grupo del alimento del catálogo; si no, `products.food_group`; si tampoco existe, `SIN_CLASIFICAR` (no se mezcla con `OTROS`). Los productos borrados lógicamente siguen resolviendo nombre y grupo en el historial.
- **Navegación:** ruta `/prices` (resumen de gasto mensual y lista/buscador de productos con precios) y `/prices/[productId]` (comparador por tienda e historial de un producto), accesibles desde la cabecera de Compra y desde Ajustes. Se mantienen las 4 pestañas inferiores actuales; no se añade una pestaña nueva.
- **Sin librerías nativas, sin rebuild de EAS y sin proveedores externos.** Todo es TypeScript/Java puro y SQLite/PostgreSQL ya existentes. Los gráficos son barras simples y resumen textual accesible; no se usa librería de gráficos.
- **Fuera de alcance de la Fase 8:** estadísticas de desperdicio (Fase 9), OCR en servidor, Proveedores de precios externos, comparación entre hogares, edición manual de precios y sincronización de observaciones por `/sync` (son datos derivados del servidor y de los tickets locales).

## Modelo de datos

### Backend (migración `V11__price_observation_totals.sql`)

- **`price_observations.total_price`:** `NUMERIC(10,2)` no nulo, `CHECK (total_price > 0)`. Se añade, se rellena desde `receipt_lines.total_price` emparejando por `receipt_line_id` y después se marca `NOT NULL`. `PriceObservationInput` ya trae `totalPrice`; `PriceObservationService` lo propaga al crear cada observación. La idempotencia por `receipt_line_id` y el borrado por ticket no cambian.
- **Índices:** `(household_id, observed_on)` para el gasto mensual y `(household_id, store_id, observed_on)` para agrupar por tienda; se conserva `(household_id, product_id, observed_on)` para historial y comparador.
- **Sin nombres ni grupos desnormalizados:** las consultas resuelven el nombre/grupo actual del producto y el nombre actual de la tienda mediante los puertos; los importes y fechas de cada observación son inmutables. Los productos borrados lógicamente siguen existiendo y resolviendo metadatos; un borrado físico (no usado por la app) elimina en cascada sus observaciones.
- **Puertos:**
  - `PriceProductPort` (en `prices.service`): carga por `householdId` e ids de producto el nombre y grupo resuelto (`PriceProductInfo`). Implementación `InventoryPriceProductAdapter` en `inventory` con `ProductRepository` y `CatalogService`, incluyendo productos con `deleted_at` no nulo.
  - `PriceStorePort` (en `prices.service`): carga por `householdId` e ids de tienda el nombre. Implementación `ReceiptPriceStoreAdapter` en `receipts` con `StoreRepository` propio.
- **Reglas ArchUnit:** `prices` sigue sin depender de `receipts` ni de repositorios ajenos; los adaptadores viven en los módulos dueños de sus repositorios. Se añaden tests que cubran las nuevas clases de servicio/adaptador.

### App (sin migración Drizzle)

La fuente local ya contiene todo lo necesario:

- `receipts`: tickets del hogar activo con `local_status = 'CONFIRMED'` (excluye borradores, `CONFIRM_PENDING` y `ERROR`), `store_id`, `purchased_at` y `total_cents` (el total del ticket no se usa para el gasto mensual).
- `receipt_lines`: por cada ticket confirmado, `matched_product_id` o, como respaldo, `new_product_id`; `quantity_milli`, `unit`, `unit_price_cents`, `total_price_cents`.
- `receipt_stores`: nombre de tienda por `store_id`; `stores.name`/`storeName` del ticket como respaldo si faltara la fila.
- `products`: nombre y grupo, incluidas filas con `deleted_at` no nulo; `catalog_food_id`.
- `food_catalog`: grupo del alimento para resolver `catalog_food_id`.
- `households.timezone`: mes natural por defecto del gasto mensual igual que en backend.

No se guardan observaciones locales separadas ni se duplica el cálculo en SQL: el repositorio local lee las filas confirmadas y el dominio puro calcula las vistas.

## Reglas de cálculo (paridad Java/TypeScript)

Todas las reglas son deterministas y se prueban con los mismos casos en backend y app:

- **Observación local:** se construye por cada línea de ticket confirmado con `observedOn = purchasedAt`, `storeId = receipt.storeId`, `productId = line.matchedProductId ?? line.newProductId`, `totalPrice = totalPriceCents / 100`, `unitPrice = unitPriceCents` o, si falta, `totalPriceCents / quantity` redondeado a 2 decimales `HALF_UP`, y `normalizedPrice` con `PriceNormalizer`. Si el ticket no tiene tienda o fecha (no debería ocurrir en `CONFIRMED`), la línea se omite de forma defensiva.
- **Precisión en la app:** la normalización se calcula con aritmética entera (`BigInt` donde haga falta) usando `totalPriceCents`, `quantityMilli` y `unit`; nunca con coma flotante. El resultado se expresa como entero escalado a 4 decimales (`normalizedPriceScaled4`), equivalente a `BigDecimal.setScale(4, HALF_UP)` del backend. La media de precios normalizados también se redondea `HALF_UP` a 4 decimales.
- **Historial (`GET .../history`):** todas las observaciones del producto en el hogar (y rango `from`/`to` inclusivo si se indica), ordenadas por `observedOn` descendente y, en empate, `receiptLineId` ascendente. Cada entrada lleva tienda, fecha, `unitPrice`, `normalizedPrice` y `baseUnit`.
- **Comparador (`GET .../comparison`):** se agrupa por `baseUnit` (`KG`, `L`, `UNIT`) y, dentro de cada grupo, por tienda. Para cada tienda:
  - `latestNormalizedPrice`, `latestUnitPrice` y `latestObservedOn`: la observación con mayor `observedOn` (empate: `receiptLineId` ascendente).
  - `averageNormalizedPrice`: media aritmética de `normalizedPrice` de las observaciones de esa tienda y unidad base en el rango, redondeada `HALF_UP` a 4 decimales.
  - `observationCount`: número de observaciones consideradas.
  - `cheapest`: `true` si `latestNormalizedPrice` es el mínimo del grupo `baseUnit`; si hay empate, todas las tiendas empatadas lo llevan. En grupos con una sola tienda la única tienda queda marcada como más barata (la UI muestra «Solo una tienda» si no hay comparación).
  - Orden de tiendas: `latestNormalizedPrice` ascendente, `averageNormalizedPrice` ascendente, `storeId` ascendente (determinista). Orden de grupos: `KG`, `L`, `UNIT`.
- **Gasto mensual (`GET .../spending`):**
  - `month` opcional `YYYY-MM`; por defecto el mes actual en la zona horaria del hogar. Rango `from = YYYY-MM-01` a `to = último día del mes`, filtrando por `observed_on` inclusive.
  - `total` = suma de `total_price` de las observaciones del mes (suma exacta a 2 decimales). `lineCount` = número de observaciones.
  - `byStore`: suma de `total_price` agrupada por tienda; solo tiendas con total > 0; orden `total` descendente y `storeId` ascendente.
  - `byGroup`: suma de `total_price` agrupada por grupo resuelto (incluido `SIN_CLASIFICAR`); solo grupos con total > 0; orden canónico `FRUTA`, `VERDURA`, `PROTEINA`, `CEREAL`, `LEGUMBRE`, `LACTEO`, `GRASA`, `PLATO_PREPARADO`, `OTROS`, `SIN_CLASIFICAR`.
  - En la app, el mismo cálculo se hace desde `receipt_lines.totalPriceCents` agrupando por tienda del ticket y grupo del producto; el mes por defecto usa `households.timezone` con el mismo criterio de calendario local.
- **Resultados vacíos:** producto del hogar sin observaciones → 200 con `observations: []` o `groups: []`; mes sin compras → 200 con `total: 0`, `lineCount: 0`, listas vacías.

## Contratos de API

Base `/api/v1/households/{hid}/...`; cualquier miembro del hogar; hogar ajeno o no miembro → 404; producto inexistente o de otro hogar → 404; sesión obligatoria. Endpoints documentados en OpenAPI.

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/households/{hid}/prices/products/{productId}/history?from=YYYY-MM-DD&to=YYYY-MM-DD` | Historial de observaciones del producto en el hogar. `from`/`to` opcionales e inclusivos; fechas ISO válidas con `from <= to`; si no, 400 `error.invalid.price.range` (textos es/en). Devuelve `{ productId, productName, foodGroup, from, to, observations: [{ receiptLineId, storeId, storeName, observedOn, unitPrice, normalizedPrice, baseUnit }] }`. |
| `GET` | `/households/{hid}/prices/products/{productId}/comparison?from=YYYY-MM-DD&to=YYYY-MM-DD` | Comparativa por tienda del producto agrupada por unidad base. Mismos parámetros/errores de rango. Devuelve `{ productId, productName, foodGroup, from, to, groups: [{ baseUnit, cheapestNormalizedPrice, stores: [{ storeId, storeName, latestNormalizedPrice, latestUnitPrice, latestObservedOn, averageNormalizedPrice, observationCount, cheapest }] }] }`. |
| `GET` | `/households/{hid}/prices/spending?month=YYYY-MM` | Gasto mensual por tienda y grupo de alimentos. `month` opcional; formato inválido o mes inexistente → 400 `error.invalid.price.month` (textos es/en). Devuelve `{ month, from, to, total, lineCount, byStore: [{ storeId, storeName, total }], byGroup: [{ group, total }] }`. |

- Importes y precios como números JSON con la escala indicada (`unitPrice`/`total` a 2 decimales; `normalizedPrice`/`latestNormalizedPrice`/`averageNormalizedPrice`/`cheapestNormalizedPrice` a 4 decimales); fechas `YYYY-MM-DD`.
- Respuestas vacías siempre 200; un producto existente en el hogar pero sin observaciones devuelve `observations: []`/`groups: []`, no 404.
- Los endpoints son de solo lectura; no existe endpoint para crear/editar precios ni para borrar observaciones (se borran con el ticket).

## Tramos y orden de ejecución

### Tramo 8a — Backend: observaciones con importe, consultas y endpoints

- Migración `V11__price_observation_totals.sql` con backfill, CHECK e índices; actualizar entidad `PriceObservation`, `PriceObservationService` y `PriceObservationRepository` (consultas por hogar/producto/rango y por hogar/rango).
- Puertos `PriceProductPort` y `PriceStorePort` + adaptadores `InventoryPriceProductAdapter` (incluye productos borrados y resuelve grupo con `CatalogService`) y `ReceiptPriceStoreAdapter`.
- Dominio Java puro para historial, comparador y gasto mensual (`PriceInsightsCalculator` o calculadores separados), con `HALF_UP` y desempates deterministas; servicio de consulta y controlador `prices/api` con DTOs, validación de `from`/`to`/`month`, textos es/en y anotaciones OpenAPI.
- Tests unitarios de calculadores (misma unidad base, empates, medias, `SIN_CLASIFICAR`, rangos/meses, vacíos) e integración (confirmar tickets en dos tiendas con formatos distintos y ver cuál es más barata; gasto por tienda y grupo; borradores/otro hogar/borrado excluidos; hogar ajeno y producto ajeno 404; errores 400 es/en; idempotencia/observaciones intactas). Mantener/ampliar ArchUnit.
- **Hecho cuando:** `mvn verify` (Spotless y ArchUnit incluidos) pasa; por Swagger un producto comprado en dos tiendas en tickets confirmados muestra cuál salió más barata en su unidad base y el gasto mensual cuadra con `total = Σ tiendas = Σ grupos`.

### Implementación 8a (completada)

- **Migración y observación:** `V11__price_observation_totals.sql` añade `price_observations.total_price` con backfill desde `receipt_lines.total_price`, `NOT NULL`, CHECK `> 0` e índices `(household_id, observed_on)` y `(household_id, store_id, observed_on)`. `PriceObservation` y `PriceObservationService` guardan el importe de línea al confirmar sin cambiar la idempotencia ni el borrado por ticket. El repositorio añade consultas por producto/hogar y rango de fechas.
- **Módulos y puertos:** `PriceInsightsCalculator` (Java puro) calcula historial, comparador por unidad base y gasto mensual con `HALF_UP`, desempates deterministas y `SIN_CLASIFICAR`; `PriceInsightsService` valida pertenencia, producto del hogar, rango (`error.invalid.price.range`) y mes (`error.invalid.price.month`, por defecto mes actual en la zona del hogar) y compone las respuestas. `PriceController` expone `GET /households/{hid}/prices/products/{productId}/history`, `.../comparison` y `GET /households/{hid}/prices/spending`. `PriceProductPort` se implementa en `inventory` (`InventoryPriceProductAdapter`, incluye productos borrados y resuelve el grupo por catálogo → producto → `SIN_CLASIFICAR`) y `PriceStorePort` en `receipts` (`ReceiptPriceStoreAdapter`); `prices` sigue sin depender de `receipts` ni de repositorios ajenos.
- **Errores y textos:** `InvalidPriceRangeException` e `InvalidPriceMonthException` en `common.domain`, mapeadas a 400 en `GlobalExceptionHandler`, con mensajes es/en en `messages_*.properties`; DTOs anotados con `@Schema`.
- **Calidad:** 5 tests unitarios nuevos de `PriceInsightsCalculator` (historial/rango/orden, comparador con empates y medias, grupos vacíos, gasto por tienda/grupo con `SIN_CLASIFICAR` y mes vacío) y 2 de integración en `PriceIntegrationTest` (dos tiendas con 500 g vs 1 kg y cuál es más barata, historial, gasto `total = Σ tiendas = Σ grupos`, borrado de ticket excluye observaciones, rango/mes inválidos es/en, membresía, hogar/producto ajeno 404, grupo por catálogo y resultados vacíos). Backend con **180 tests** en `mvn verify` (Spotless y ArchUnit incluidos); app sin cambios (429 tests en 40 suites).

### Tramo 8b — App: dominio puro, lectura local y paridad

- Nueva `features/prices/domain/`: tipos, normalización exacta con enteros/`BigInt`, construcción de observaciones locales, historial, comparador y gasto mensual con las mismas reglas, ordenaciones y redondeos que el backend; formateo de precios normalizados (`€/kg`, `€/L`, `€/ud`) y etiquetas de grupo/estado con textos es/en.
- Nueva `features/prices/data/pricesLocalRepository.ts`: lectura Drizzle/SQLite de tickets confirmados del hogar activo, líneas, tiendas, productos (incluidos borrados lógicamente) y `food_catalog`; resolución de grupo con la misma prioridad catálogo → producto → `SIN_CLASIFICAR`; sin inserción/actualización ni migración.
- Tests de dominio/paridad con fixtures equivalentes a los del backend (mismos importes, fechas y resultados), precisión `HALF_UP`, exclusión de borradores/`CONFIRM_PENDING`/`ERROR`/otros hogares, tickets borrados, productos borrados y tiendas; tests del repositorio local con SQLite de test.
- **Hecho cuando:** app con `npm run lint`, `npx tsc --noEmit` y `npm test` en verde (Node 22), sin migración Drizzle ni cambios nativos; los resultados locales coinciden con los del backend en los casos compartidos.

### Implementación 8b (completada)

- **Dominio puro:** `features/prices/domain/` añade `types.ts` (unidades base `KG`/`L`/`UNIT`, grupos con `SIN_CLASIFICAR`, observaciones y resultados), `normalization.ts` (normalización exacta con `BigInt` y redondeo `HALF_UP` a 4 decimales; precio unitario impreso o derivado a 2 decimales), `calendar.ts` (validación de rangos `YYYY-MM-DD`, mes `YYYY-MM` y mes actual en la zona horaria del hogar, con bisiestos), `insights.ts` (observaciones locales solo de tickets `CONFIRMED`, historial descendente, comparador por unidad base/tienda con medias `HALF_UP` y empates `cheapest`, gasto mensual con `total = Σ tiendas = Σ grupos` y resolución de grupo catálogo → producto → `SIN_CLASIFICAR`) y `format.ts` (formato de importes y precios normalizados `€/kg`, `€/L`, `€/ud` y claves de grupo/estado). Los desempates por UUID replican `UUID.compareTo` de Java. Textos es/en de grupos y estado de comparación en `core/i18n/locales/{es,en}.ts` (`prices.groups`, `prices.comparisonRank`).
- **Lectura local:** `features/prices/data/pricesLocalRepository.ts` consulta con Drizzle/SQLite solo `receipts` del hogar activo con `localStatus = 'CONFIRMED'`, sus líneas, tiendas del hogar, productos (incluidos `deletedAt` no nulo) y `food_catalog`; no inserta ni actualiza y no añade migración Drizzle. Usa el nombre actual de la tienda (`stores`) o, si falta la fila, `storeName` del ticket; las líneas sin tienda, fecha válida o producto se omiten de forma defensiva.
- **Calidad:** 14 tests de dominio/paridad en `prices-domain.test.ts` (mismos casos que `PriceNormalizer`, `PriceInsightsCalculator` y `PriceIntegrationTest`: 500 g vs 1 kg, medias, empates, `HALF_UP`, `SIN_CLASIFICAR`, orden canónico, rangos/meses, mes por zona horaria, bisiesto, vacíos, exclusiones y grupo catálogo → producto) y 2 tests de repositorio con SQLite real de test (`test-utils/testSqlite.ts`, `node:sqlite` de Node 22) en `prices-repository.test.ts` (solo confirmados del hogar, productos borrados, tiendas/fallback y recálculo al borrar un ticket). App con **445 tests en 42 suites** con Node 22 (`npm run lint`, `npx tsc --noEmit`, `npm test`); backend sin cambios (**180 tests** en `mvn verify`); sin migración Drizzle, librerías nativas ni rebuild de EAS. **Hecho cuando** verificado: los resultados locales coinciden con los del backend en los casos compartidos.

### Tramo 8c — App: pantallas, verificación manual y cierre `v0.9`

- Rutas `/prices` y `/prices/[productId]` con archivos finos de expo-router y pantallas en `features/prices/ui/` usando tokens y primitivas visuales existentes:
  - `/prices`: selector de mes (por defecto mes actual del hogar), tarjeta de gasto total con desglose por tienda y por grupo en barras simples + resumen textual accesible y nota de que se calcula sobre líneas confirmadas; buscador/lista de productos con precios confirmados (nombre, grupo, última fecha/precio y acceso al detalle); estados vacío/carga/error/offline.
  - `/prices/[productId]`: comparador por unidad base con tiendas ordenadas, precio último/medio, número de observaciones, fecha y marca textual «Más barata» (no solo color); aviso «Solo una tienda» si no hay comparación; historial descendente con fecha, tienda y precio normalizado/unitario; estados vacío/offline.
  - Acciones de acceso desde la cabecera de Compra y la fila de Ajustes; se mantienen las 4 pestañas y las rutas de tickets.
  - Refresco: al abrir/refrescar con red se reutiliza `ReceiptService.refreshCache` (o el refresco existente de tickets) y se relee SQLite; sin red se muestra el contenido local con banda informativa. Nunca se lee directamente de la red para pintar.
- Textos es/en, fechas localizadas, accesibilidad (objetivos 48 dp, TalkBack, no depender del color), sin librerías de gráficos.
- Tests de UI de ambas pantallas (spending, comparador con dos tiendas y empate, historial, vacío/offline, navegación) y actualización de contadores reales.
- Verificación manual en `Medium_Phone_API_37.0` con el development build actual (`79a15bdd-5fc7-4cfd-ac71-8a851cce6eb0`): confirmar tickets en dos tiendas para el mismo producto (si hace falta vía API/Swagger) y comprobar en `/prices` e `/prices/[productId]` que muestra cuál salió más barata con formatos distintos (p. ej. 500 g vs 1 kg), el gasto mensual por tienda/grupo, el funcionamiento en modo avión y que borrar un ticket confirmado lo excluye al refrescar.
- Actualizar `docs/01-producto.md`, `docs/02-arquitectura.md`, `docs/03-modelo-datos.md`, `docs/05-api.md`, `docs/06-calidad.md`, `docs/07-fases.md`, `docs/10-estilo-visual.md`, `AGENTS.md`, `README.md` si aplica y este documento con contadores reales y verificación.
- **Hecho cuando:** en emulador un producto comprado en dos tiendas muestra cuál salió más barata; backend y app en verde con Node 22 (`npm run lint`, `npx tsc --noEmit`, `npm test`); verificación manual registrada; commit Conventional Commits y etiqueta **`v0.9`**.

### Implementación 8c (completada)

- **Rutas y pantallas:** archivos finos `app/(app)/prices/index.tsx` y `app/(app)/prices/[productId].tsx` que montan `features/prices/ui/PricesScreen.tsx` y `features/prices/ui/PriceDetailScreen.tsx`; `usePricesData.ts` centraliza la lectura del snapshot local, la suscripción a cambios locales, los triggers de foco/primer plano y el refresco de la caché de tickets con `ReceiptService.refreshCache` seguido de relectura de SQLite. `services.ts` añade `getPricesLocalRepository()`.
- **`/prices`:** selector de mes (por defecto mes actual del hogar, con mes anterior/siguiente), tarjeta de gasto total con desglose por tienda y grupo en barras simples con resumen textual y `accessibilityRole="progressbar"`/etiquetas con importe y porcentaje, nota de que se calcula sobre líneas confirmadas, buscador y lista de productos con precios confirmados (nombre, grupo, último precio normalizado/fecha y acceso al detalle), y estados de carga, vacío, error, reintento y offline con banda informativa.
- **`/prices/[productId]`:** comparador agrupado por unidad base con tiendas ordenadas, precio último y medio, precio unitario, número de observaciones, fecha y badge textual de estado (`Más barata`, `Más cara`, `Solo una tienda`); historial descendente con tienda, fecha, precio normalizado y precio unitario; estados de producto inexistente, producto sin observaciones, error y offline.
- **Accesos y dominio:** botón «Ver precios» en la cabecera de Compra y fila «Precios y gasto» en Ajustes; se mantienen las 4 pestañas inferiores y las rutas de tickets. El dominio puro añade `listPricedProducts`/`filterPricedProducts`, `shiftPriceMonth`, `formatPriceDay` y `formatPriceMonth`; los textos es/en cubren todas las pantallas (`prices.*`, `settings.prices*`) y las fechas usan `Intl` con zona UTC para fechas civiles.
- **Calidad:** app con **460 tests en 43 suites** con Node 22 (`npm run lint`, `npx tsc --noEmit`, `npm test`), 15 tests nuevos (2 de dominio/formato y 13 de UI en `prices-screen.test.tsx`: gasto, barras accesibles, búsqueda, navegación de mes, detalle, empate, tienda única, vacíos, offline, errores, reintento y refresco manual); backend sin cambios (**180 tests** en `mvn verify`); sin migración Drizzle, librerías nativas ni rebuild de EAS.
- **Verificación manual en `Medium_Phone_API_37.0` (development build `79a15bdd-5fc7-4cfd-ac71-8a851cce6eb0`, backend local con V11 y PostgreSQL en Docker, Metro local):** cuenta y hogar de prueba «Precios 8c»; vía API se confirmaron Manzana en Mercadona (500 g, 1,50 €, 3,00 €/kg) y en Lidl (1 kg, 2,40 €, 2,40 €/kg) y Pan en Lidl (1,80 €). `/prices` (abierta desde la cabecera de Compra y desde la fila de Ajustes) mostró diciembre de 2026 con total `5,70 €`, 3 líneas confirmadas, Lidl `4,20 €` (74 %) y Mercadona `1,50 €` (26 %), Fruta `3,90 €` (68 %) y Cereal `1,80 €` (32 %), la nota de líneas confirmadas y los productos Manzana (último `2,40 €/kg`, 21 dic 2026) y Pan (`1,80 €/ud`, 22 dic 2026). `/prices/[productId]` mostró Manzana con «Price per kg» y Lidl marcada como más barata (Lidl `2,40 €/kg` último/media, 1 observación, 21 dic; Mercadona `3,00 €/kg`, 1 observación, 20 dic) e historial descendente con precios normalizados y unitarios (la UI estaba en inglés por el locale del emulador; los tests cubren los textos es/en). Con modo avión activado apareció la banda offline con los datos locales; tras forzar cierre y reabrir la app siguió mostrando el gasto y los productos persistidos en SQLite sin red. Al borrar vía API el ticket confirmado de Pan y deslizar para refrescar en `/prices`, el total bajó a `3,90 €` y 2 líneas, desapareció Cereal y Pan quedó fuera de la lista. Los endpoints `/prices/spending` y `/prices/products/{id}/comparison` devolvieron los mismos importes antes del borrado.
- **Cierre:** commit `feat(prices): add price screens and close phase 8` y etiqueta `v0.9`; el development build se mantiene sin cambios nativos.

## Riesgos y mitigaciones

- **Descuadre entre total del ticket y suma de líneas:** decisión explícita de usar líneas confirmadas; `total = Σ tiendas = Σ grupos`; la UI lo indica y el gasto no incluye descuentos globales ni líneas eliminadas en revisión.
- **Formatos y unidades mezclados:** comparación separada por `baseUnit`; normalización con `BigDecimal`/`BigInt` y tests de paridad con los mismos casos; nunca `float` para decidir el más barato.
- **Cambios de nombre o grupo del producto/tienda:** las consultas usan el metadato actual; los importes/fechas de la observación no cambian. Productos borrados lógicamente se incluyen para no perder historial.
- **Datos locales incompletos o antiguos:** solo cuentan tickets `CONFIRMED`; el refresco de tickets existente actualiza la caché; si un ticket se borra en otro móvil, desaparece al refrescar. En modo avión se muestra lo último cacheado sin errores.
- **Volumen de consultas:** hogares domésticos con pocos tickets; índices por hogar/fecha/producto; sin paginación en esta fase (si el volumen creciera, se añadiría en una fase posterior).
- **Aislamiento modular:** `prices` no accede a `receipts` ni a repositorios ajenos; los adaptadores viven en los módulos dueños y las reglas ArchUnit lo verifican.
- **Alcance:** no se implementan estadísticas de desperdicio (Fase 9), proveedores externos, gráficos nativos ni sincronización de observaciones; sin rebuild de EAS.
