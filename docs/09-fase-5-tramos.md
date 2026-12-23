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
