# Fase 7 — Escaneo de tickets (tramos 7a–7d)

> Plan definitivo acordado antes de implementar la Fase 7. El estado global está en `docs/07-fases.md` y `AGENTS.md`; el historial de las fases 2–6 está en `docs/08-tramos-fases-2-6.md`.
> La etiqueta prevista de cierre de la fase es **`v0.8`**.

## Alcance y decisiones cerradas

- **OCR 100 % en el móvil.** La imagen del ticket se procesa localmente con ML Kit Text Recognition v2 (modelo latín empaquetado, `ocrModels: ["latin"]` y `ocrUseBundled: true`). Solo viaja el texto OCR al backend; la imagen temporal se borra al terminar el OCR, tanto si funciona como si falla. No hay OCR en la nube ni subida de imágenes.
- **Librería OCR:** candidata principal `rn-mlkit-ocr` (MIT, plugin de Expo, modelo latín empaquetado y disponible sin red). Alternativas si no supera la puerta 7a: `@infinitered/react-native-mlkit-text-recognition`, `expo-ocr-kit` o un módulo local de Expo sobre ML Kit. La versión y la API exactas se verifican en documentación oficial antes de instalar. En el APK universal de desarrollo medido en 7a, `libmlkit_google_ocr_pipeline.so` ocupa ≈11 MB por ABI de 64 bits y ≈6,8 MB en 32 bits (la documentación de Google orienta a ~4 MB por arquitectura en release; se volverá a medir el AAB de producción en la Fase 9).
- **Build nuevo:** un único development build de EAS en 7a con la librería OCR, `expo-image-picker` (elegir foto de galería además de la cámara) y `expo-camera` (ya configurado sin micrófono). En 7a se comprueban permisos del manifiesto (CÁMARA sí; `RECORD_AUDIO` no; sin permisos de almacenamiento amplios). La prueba con cámara física (escáner de códigos de barras y captura de tickets) se reserva para la comprobación final en el dispositivo del usuario con ese mismo build.
- **Cadenas y parsers:** **Mercadona y Lidl** con parser propio desde 7b (hay tickets reales verificados). **Carrefour** queda pendiente de una imagen/fixture mejor; hasta entonces se cubre con el genérico y su parser se añadirá cuando exista un fixture representativo. **Spar** probablemente se cubra con `GenericParser` porque sus formatos varían por región; no se hará un parser específico salvo que aparezca un formato estable y reproducible. `GenericParser` es siempre el respaldo.
- **Revisión obligatoria:** el servidor devuelve un borrador `PENDING_REVIEW`; ningún ticket crea lotes ni observaciones de precio hasta que el usuario revisa y pulsa confirmar. La revisión permite corregir tienda, fecha, total, líneas, emparejamiento con producto, ubicación y caducidad, añadir líneas y eliminar líneas (p. ej. parking o no alimentación).
- **Caducidad en el cliente:** al confirmar, la app calcula la caducidad con el dominio existente de inventario; si no hay regla, pide fecha manual. El servidor solo guarda y valida que sea razonable.
- **Offline-first en la app:** las pantallas de tickets leen de SQLite local. Los borradores, ediciones y confirmaciones se guardan localmente. El análisis del texto requiere red (el parser está en el backend); sin red el ticket queda como `PENDING_PARSE` y se reintenta al recuperar conexión. La confirmación puede hacerse sin red: se crean los lotes localmente y se encola el envío; los UUID de productos, lotes y movimientos son los mismos en local, en el confirm y en el sync para que los reintentos sean idempotentes y no dupliquen movimientos.
- **Backend modular:** módulos `receipts` (tiendas, tickets, líneas, parsers y API) y `prices` (observaciones de precio y normalización). `receipts` usa servicios o puertos de `inventory` y `prices`, nunca sus repositorios. `prices` no expone aún endpoints de comparación: eso queda para la Fase 8.
- **Solo tickets confirmados:** las `price_observations` se crean únicamente al confirmar. Si un ticket se borra lógicamente, sus observaciones se eliminan.
- **Sin servicios externos nuevos ni claves.** Los parsers son Java puro y deterministas. La licencia de la librería OCR/ML Kit se añade a Licencias y README según corresponda.
- **Navegación:** rutas `/receipts` (lista), `/receipts/[id]` (revisión/detalle) y `/receipts/scan` (captura). Acceso desde Inventario y/o Ajustes; se mantienen las 4 pestañas inferiores actuales.
- **Fuera de alcance de la Fase 7:** endpoints de historial/comparador/gasto mensual (Fase 8), estadísticas (Fase 9), OCR en servidor y cualquier envío de imagen fuera del móvil.

## Fixtures de tickets reales aportados

- **Mercadona (07/10/2025):** `FACTURA SIMPLIFICADA`, total 19,41 €, entrega 20,00 € y devolución 0,59 €. Incluye una línea de varias unidades con precio unitario (`3 S. NEVADA GARRAFA 8L — 0,92 — 2,76`), líneas con solo importe total (`1 DELICIAS MAR — 1,80`, `24 HUEVOS FRESCOS — 5,75`), peso/formato en el nombre (`1 PATATA 5 KG — 6,15`, `1 CEBOLLA 2 KG — 2,95`) y una línea no alimentaria a cero (`1 PARKING — 0,00`). Confirma que `unit_price` debe ser opcional en borrador y que las líneas a importe <= 0 no son productos.
- **Lidl (22/12/2026):** cabecera `LIDL SUPERMERCADOS S.A.U`, `EUR`, total 31,76 €, entrega 50,00 €, cambio -18,24 €, IGIC 0 %. Incluye líneas con formato `1,49 x 2`, líneas de peso con continuación (`0,647 kg x 8,69 EUR/kg`) y productos con precio total directo. Buen caso para cantidades, unidades y líneas de continuación.
- **Carrefour (05/10/2024):** hay una imagen de referencia, pero se buscará una mejor para fixture/parser; hasta entonces Carrefour se cubre con el genérico. **En el tramo 7c el usuario aportará un ticket real de Carrefour (solo en local, nunca versionado) para probarlo en el emulador junto con el resto de verificaciones (OCR, borrador, revisión); con ese fixture se decidirá si se añade `CarrefourReceiptParser` o se mantiene el genérico.** Formato observado: `Centros Comerciales Carrefour S.A`, total 34,57 € (`9 ART. TOTAL A PAGAR`), desglose de IVA y pago con tarjeta.
- **Spar:** sin fixture real; formatos variables por región. Se cubrirá con `GenericParser` salvo que llegue un formato estable y reproducible.

Las imágenes originales se quedan **solo en local** y nunca se versionan ni se publican en el repo. Para los tests del backend se usarán textos OCR anonimizados (sin CIF/NIF, códigos de barras, teléfonos, direcciones ni datos personales) en `backend/src/test/resources/receipts/`.

## Modelo de datos

### Backend (migración `V10__receipts_and_price_observations.sql`)

- **`stores`**: `id UUID PK`, `household_id` FK en cascada, `name VARCHAR(120)`, `normalized_name VARCHAR(120)`, `created_at`; único `(household_id, normalized_name)`.
- **`receipts`**: `id UUID PK` (cliente), `household_id`, `store_id` nullable (obligatoria al confirmar), `purchased_at DATE` nullable (obligatoria al confirmar), `total NUMERIC(10,2)` nullable (obligatorio y > 0 al confirmar), `raw_ocr_text TEXT NOT NULL`, `status VARCHAR(20) CHECK ('PENDING_REVIEW','CONFIRMED')`, `parser_key VARCHAR(40)`, `uploaded_by`, `confirmed_by`, `created_at`, `updated_at`, `confirmed_at`, `deleted_at`; índices `(household_id, updated_at)` y `(household_id, status)`.
- **`receipt_lines`**: `id UUID PK`, `receipt_id` FK en cascada, `line_no INT`, `raw_text`, `parsed_name VARCHAR(200)`, `quantity NUMERIC(12,3) > 0`, `unit VARCHAR(10) CHECK ('UNIT','G','KG','ML','L')`, `unit_price NUMERIC(10,2) >= 0 NULL` (opcional: los tickets no siempre lo imprimen), `total_price NUMERIC(10,2) > 0`, `matched_product_id` FK nullable a `products` del hogar, auditoría.
- **`price_observations`**: `id UUID PK`, `household_id`, `product_id`, `store_id`, `receipt_line_id` FK único, `observed_on DATE`, `unit_price NUMERIC(10,2)`, `normalized_price NUMERIC(12,4)`, `base_unit CHECK ('KG','L','UNIT')`, `created_at`; índice `(household_id, product_id, observed_on)`.

### App (migración Drizzle `0006_receipts.sql`)

Tablas locales `stores`, `receipts`, `receipt_lines` (caché y borradores; no forman parte del sync de inventario). Importes en céntimos enteros y cantidades en milésimas. `receipts` local lleva estado local `PENDING_PARSE | PENDING_REVIEW | CONFIRM_PENDING | CONFIRMED | ERROR` (con motivo), estado del servidor, texto OCR, parser, tienda, fechas, total y marca de confirmación pendiente. `receipt_lines` local añade ubicación elegida, caducidad calculada o forzada (`PRINTED`/`RULE`/`USER`), producto emparejado o producto nuevo local.

## Contratos de API

Base `/api/v1/households/{hid}/...`; cualquier miembro; hogar o recurso ajeno 404; sesión obligatoria.

| Método | Ruta | Descripción |
|---|---|---|
| `POST` | `/households/{hid}/receipts` | Envía `{ id, rawText }` (1–20 000 caracteres); selecciona parser, crea/actualiza tienda si se detecta y devuelve borrador `PENDING_REVIEW`. Idempotente por `id`: mismo `id` y texto devuelve el existente; mismo `id` con texto distinto → 409. |
| `GET` | `/households/{hid}/receipts?status=&page=&size=` | Listado paginado no borrado, más reciente primero; resumen sin texto OCR. |
| `GET` | `/households/{hid}/receipts/{id}` | Detalle con texto OCR, tienda, fecha, total, estado y líneas. |
| `PUT` | `/households/{hid}/receipts/{id}` | Guarda correcciones del borrador (`storeId`/`storeName`, `purchasedAt`, `total`, líneas completas). Solo `PENDING_REVIEW`; confirmado → 409 `error.receipt.immutable`. |
| `POST` | `/households/{hid}/receipts/{id}/confirm` | Confirma y, en una transacción, crea/actualiza productos nuevos si procede, crea/verifica los lotes con caducidad calculada por el cliente y movimiento `ADD` con UUID del cliente, guarda líneas definitivas y crea una observación por línea. Idempotente: si ya está confirmado devuelve 200 sin efectos nuevos. |
| `DELETE` | `/households/{hid}/receipts/{id}` | Borrado lógico; si estaba confirmado elimina también sus observaciones. |
| `GET` | `/households/{hid}/stores` | Tiendas del hogar para el selector de revisión. |

**Confirmación:** incluye tienda, fecha, total y líneas con `product` (`productId` existente o `newProduct` con el formato de la compra de lista) y `lot` (`id`, `location`, `state=SEALED`, `purchasedOn`, `printedExpiry`, `expiresOn`, `expirySource`, `quantity`, `unit` en unidad por defecto del producto y `movementId`). La app convierte la cantidad a la unidad del producto cuando `G↔KG` o `ML↔L` es exacto; si no, la revisión exige corregir producto o unidad. Validaciones: tienda, fecha (no futura) y total obligatorios; todas las líneas con producto y lote válidos; caducidad razonable; errores `ProblemDetail` con campos inválidos y códigos estables es/en.

**Normalización de precios (`PriceNormalizer`, Java puro en `prices`):** `UNIT → UNIT`; `G`/`KG → KG`; `ML`/`L → L`; `normalized_price = total_price / cantidad en unidad base`, redondeo `HALF_UP` a 4 decimales. Una observación por línea confirmada con `observed_on = purchasedAt`; nunca antes de confirmar ni tras borrar el ticket.

## Parsers

- Interfaz `ReceiptParser` con implementaciones `MercadonaReceiptParser`, `LidlReceiptParser`, `CarrefourReceiptParser`, `SparReceiptParser` (cuando exista fixture) y `GenericReceiptParser`, más selector por firma del texto y fallback genérico.
- Salida: `storeName`, `purchasedAt`, `total`, `parserKey` y líneas con `rawText`, `parsedName`, `quantity`, `unit`, `unitPrice` (opcional) y `totalPrice`.
- Reglas: normalizar saltos y espacios; coma decimal y `€`; detectar fecha real y total evitando subtotal/IVA/cambio; detectar tienda por cabecera; ignorar cabeceras, totales, IVA, pago, cambio, fidelización, descuentos y líneas a importe <= 0; extraer cantidades/unidades (`x`, `ud`, `kg`, `g`, `L`, `ml`) y líneas de continuación de peso. En ambigüedad, conservar valores conservadores o descartar; la revisión obligatoria permite corregir/añadir/eliminar. El parser nunca crea lotes ni observaciones.

## Tramos y orden de ejecución

### Tramo 7a — Puerta de viabilidad del OCR móvil (en curso)

- Verificar `rn-mlkit-ocr` y su versión/API en documentación oficial y paquete; comprobar compatibilidad con Expo SDK 58, React Native 0.88 y New Architecture, licencia, modelo latín offline, permisos y tamaño.
- Instalar `rn-mlkit-ocr` y `expo-image-picker` (y `expo-file-system` si hace falta para borrar el temporal), configurar `ocrModels: ["latin"]` y `ocrUseBundled: true`, generar el development build nuevo de EAS e instalar en `Medium_Phone_API_37.0`.
- Prototipo mínimo: capturar o elegir foto de ticket, ejecutar OCR en modo avión, mostrar texto y borrar la imagen temporal. Probar con las fotos reales de Mercadona, Lidl y Carrefour.
- Criterios de viabilidad: build correcto; OCR sin red; en los tickets reales se conservan al menos ~90 % de líneas de producto con nombre e importe, además de tienda/fecha/total legibles; tiempo razonable por ticket; sin permisos no deseados; sin subida de imagen; licencia compatible.
- Si no se alcanzan los criterios o la librería no es compatible: detener 7b y presentar alternativas (otra librería, módulo local sobre ML Kit o fallback de entrada manual/pegado de texto) antes de continuar.
- Medir y documentar el aumento real de tamaño del APK/AAB y los permisos del manifiesto.
- **Hecho cuando:** informe breve con librería y versión, métricas de prueba, tamaño/permisos, licencia y decisión go/no-go; build instalado en emulador.

### Implementación 7a (completada — GO)

- **Dependencias:** `rn-mlkit-ocr@0.4.0` (MIT), `expo-image-picker@~58.0.10` y `expo-file-system@~58.0.18` (instaladas con `npx expo install`/npm bajo Node 22). `app.json` configura `rn-mlkit-ocr` con `ocrModels: ["latin"]` y `ocrUseBundled: true`, y `expo-image-picker` con `microphonePermission: false`; `expo-camera` sigue configurado sin micrófono. Prebuild verificado: `RnMlkitOcr_ocrModels=latin`, `RnMlkitOcr_ocrUseBundled=true` y `RECORD_AUDIO` bloqueado en el manifiesto.
- **Prototipo:** `features/receipts/domain/ocr.ts` (normalización, validación 1–20 000 caracteres, resumen, clasificación de errores y reconstrucción de filas por coordenadas), `data/receiptOcr.ts` (`rn-mlkit-ocr` con modelo latín y borrado best-effort de la imagen temporal con `expo-file-system`) y `ui/ReceiptOcrTestScreen.tsx` accesible en `/receipts-ocr-test` (fila de desarrollo en Ajustes): elige una foto de la galería, ejecuta OCR local, muestra texto, caracteres, líneas y duración, y borra la imagen temporal. Textos es/en y licencia de `rn-mlkit-ocr` añadida a Licencias (`assets/licenses/rn-mlkit-ocr-MIT.txt`).
- **Reconstrucción de filas:** ML Kit devuelve a veces las columnas del ticket como bloques separados (primero descripciones y luego importes). `reconstructOcrText` agrupa las palabras por solapamiento vertical de sus `frame` y las ordena por `x`; el texto enviado al backend conserva cada producto y su importe en la misma línea. Fallback al texto plano si no hay coordenadas.
- **Build de EAS:** build `79a15bdd-5fc7-4cfd-ac71-8a851cce6eb0` (perfil `development`, APK universal, 321 307 091 bytes; incluye `expo-camera`, `expo-image-picker`, `rn-mlkit-ocr` y `expo-file-system`). Manifiesto final: `CAMERA` presente y `RECORD_AUDIO` ausente; `READ/WRITE_EXTERNAL_STORAGE` solo con `maxSdkVersion=32` por el selector de imágenes.
- **Verificación en emulador (`Medium_Phone_API_37.0`):** instalado y arrancado; `/receipts-ocr-test` muestra `Available models: latin`; `/scan` abre la pantalla de permiso de cámara sin fallar por `expo-camera`. Con modo avión activado y una imagen de prueba con el formato del ticket de Mercadona, el OCR local tardó 607–813 ms y devolvió 14 líneas con producto e importe juntos (`3 S. NEVADA GARRAFA 8L 0,92 2,76`, `TOTAL (EUR) 19,41`, etc.), borrando la imagen temporal.
- **Verificación local:** app con **374 tests en 34 suites** con Node 22 (`npm run lint`, `npx tsc --noEmit`, `npm test`), 12 tests nuevos en `receipts-ocr.test.tsx`; backend sin cambios (**148 tests** en `mvn verify`).
- **Prueba con tickets reales en modo avión (`Medium_Phone_API_37.0`):**
  - **Lidl (captura nítida):** 721 ms, 34 líneas. Las 13 líneas de producto (incluidas las dos continuaciones de peso) salen con nombre e importe correctos; total 31,76 €, cabecera Lidl y fecha reconocibles. Único ruido menor: `IGIC O%` (letra O en vez de 0). Acierto de líneas de producto: 13/13.
  - **Mercadona (foto de baja resolución con brillos):** 766 ms, 22 líneas. Detecta las 6 líneas de producto como filas, el total 19,41 €, la fecha 07/10/2025 y la tienda. Nombres completos en 4/6 líneas (`PATATA` y `CEBOLLA` salen parciales por la calidad de la foto) e importes correctos en 5/6 (`PARKING 0,00` se lee como `6,00`). Todos los errores son corregibles en la revisión obligatoria.
  - **Conclusión:** GO técnico. El OCR local con modelo latín empaquetado es viable; la calidad depende de la foto (las capturas nítidas son casi perfectas y las fotos pobres necesitan revisión). La revisión obligatoria es imprescindible. Las imágenes originales no se copian al repo.
- **Para 7b:** crear fixtures de texto anonimizados desde estos tickets; parser propio para Mercadona y Lidl; Carrefour/Spar siguen cubiertos por el genérico hasta disponer de mejores fixtures. La cámara física y `/scan` en el dispositivo se prueban en la verificación final de la Fase 7.

### Tramo 7b — Backend: modelo, parsers, API y observaciones

- Migración `V10`, entidades, repositorios, DTOs y MapStruct de `stores`, `receipts`, `receipt_lines` y `price_observations`.
- Módulo `receipts`: `ReceiptService`, `StoreService`, `ReceiptParserSelector`, parsers por cadena y genérico, controladores y validaciones; puerto `ReceiptInventoryPort` implementado por `inventory` para crear/verificar productos y lotes con UUID del cliente y movimiento `ADD` idempotente; módulo `prices` con `PriceNormalizer`, entidad/repositorio y `PriceObservationService`.
- Endpoints de la sección anterior, documentados en OpenAPI, errores es/en y reglas ArchUnit de aislamiento de `receipts` y `prices`.
- Tests: unitarios de parsers con fixtures (Mercadona y Lidl; Carrefour y Spar cuando existan fixtures representativos), normalización de precios y validaciones; integración de crear/listar/ver/editar/borrar/confirmar, permisos, hogar ajeno 404, idempotencia de `POST` y `confirm`, confirm antes/después del push de sync sin duplicar movimientos ni observaciones, solo confirmados generan observaciones, borrado excluye observaciones y tiendas normalizadas únicas por hogar.
- **Hecho cuando:** `mvn verify` (Spotless y ArchUnit incluidos) pasa; por Swagger un texto OCR real genera borrador editable, confirmar crea lotes y observaciones una sola vez, reintentar no duplica y un hogar ajeno devuelve 404.

### Implementación 7b (completada)

- **Migración y módulos:** `V10__receipts_and_price_observations.sql` crea `stores`, `receipts`, `receipt_lines` y `price_observations` con CHECK de estado/importes/unidades, unicidad de tienda normalizada por hogar e índices de listado y de precios. Entidades/repositorios/DTOs en `receipts` y `prices`; `ReceiptMapper` con MapStruct para tiendas y líneas y composición de resumen/detalle.
- **Parsers y fixtures:** `ReceiptParser`, `MercadonaReceiptParser`, `LidlReceiptParser`, `GenericReceiptParser`, `ReceiptParserSelector` y `ReceiptTextSupport` (normalización, coma decimal/€, fecha real, total sin impuestos/pagos/cambio, cantidades/unidades, continuaciones de cantidad y peso, líneas a importe ≤ 0 descartadas y tolerancia a códigos de IVA tras importes). Fixtures OCR anonimizados en `backend/src/test/resources/receipts/` (Mercadona, Lidl y Carrefour genérico); las imágenes reales siguen solo en local.
- **Confirmación e inventario:** `ReceiptService`/`StoreService`/controladores implementan los endpoints de la tabla de contratos con bloqueo del hogar, errores es/en (`error.invalid.receipt.data`, `error.receipt.immutable`, `error.receipt.text.mismatch`) y borrado lógico. `ReceiptInventoryPort` se implementa en `inventory` (`ReceiptInventoryAdapter` + `createOrUpdateFromReceipt`/`ensureReceiptItem`) con UUID de cliente para producto, lote y movimiento `ADD` idempotente, reutilizando `ProductService`/`InventoryItemService` y sin tocar repositorios ajenos.
- **Precios:** `PriceNormalizer` puro (4 decimales, `HALF_UP`), entidad/repositorio y `PriceObservationService`; una observación por línea confirmada con `observed_on = purchasedAt`, solo al confirmar, idempotente por línea y eliminada al borrar el ticket.
- **Calidad:** reglas ArchUnit para `receipts` y `prices` (sin repositorios de otros módulos; `prices` aislado de `receipts`). Tests nuevos: parsers Mercadona/Lidl/genérico con fixtures y casos de continuación, `PriceNormalizer` (5), integración de tickets (6: ciclo de borrador/idempotencia, tiendas normalizadas, confirmación con productos/lotes/movimientos/observaciones y borrado, sync antes/después de confirm, validaciones/permisos/hogar ajeno/rollback) y 2 reglas ArchUnit. Backend con **170 tests** en `mvn verify`; app sin cambios (374 tests en 34 suites).
- **Verificación manual:** backend reconstruido en Docker sobre la base de desarrollo existente (Flyway migró de V9 a V10). Por HTTP/OpenAPI: `POST /receipts` con el texto de Mercadona devolvió borrador `PENDING_REVIEW` con 5 líneas y tienda `Mercadona`; `POST /confirm` creó 1 producto, 1 lote, 1 movimiento `ADD` y 1 observación; el reintento devolvió 200 sin duplicar (`products|items|movements|observations = 1|1|1|1`); un segundo hogar recibió 404. Los datos de prueba manual se limpiaron después.

### Tramo 7c — App: captura OCR, borradores locales y revisión

- Nueva `features/receipts` con `domain/`, `data/` y `ui/`, migración Drizzle `0006`, API client y repositorio SQLite.
- Captura con `expo-camera`/`expo-image-picker`, permisos con estado denegado permanente, OCR local, borrado del temporal y validación del texto; nunca se envía la imagen.
- Flujo local: guardar borrador `PENDING_PARSE`, enviar texto a `POST /receipts`, guardar borrador `PENDING_REVIEW`; sin red se mantiene pendiente y se reintenta al recuperar conexión o volver a primer plano.
- Lista `/receipts` desde SQLite con estados, estados vacío/carga/error/offline y borrado; refresco de la caché local desde la API sin pisar borradores locales pendientes.
- Revisión obligatoria `/receipts/[id]`: tienda (existente o nueva), fecha, total, líneas editables (añadir/eliminar), emparejamiento con producto existente o creación de producto nuevo, ubicación, caducidad calculada por el cliente con aviso si falta fecha manual, validaciones y estados de error; textos es/en y componentes visuales existentes.
- **Ticket de Carrefour en 7c:** el usuario aportará en este tramo un ticket real de Carrefour (solo en local; nunca se versiona) para probarlo en el emulador junto con el resto de verificaciones (OCR, borrador local, revisión y estados). Según el resultado y el formato, se valorará añadir `CarrefourReceiptParser`; hasta entonces se mantiene el genérico.
- **Hecho cuando:** en emulador se captura o elige un ticket, el OCR local genera texto sin red, el borrador se conserva y se revisa en SQLite, la pantalla bloquea confirmar hasta que todo es válido y los tests de dominio/API/UI pasan.

### Tramo 7d — Confirmación offline-first, lotes, verificación real y cierre

- Al confirmar: transacción local que crea/actualiza productos y lotes (`INGREDIENTE`, `SEALED`, movimiento `ADD`, caducidad calculada o forzada) y marca el ticket como `CONFIRM_PENDING`; envío del confirm al backend y paso a `CONFIRMED`; sin red se encola y se reintenta al recuperar conexión, con los mismos UUID que viajarán por sync. Rechazo visible en el ticket sin duplicar lotes.
- Verificación manual en emulador con los tickets reales: OCR → revisión → correcciones → confirmar → lotes en inventario → ticket confirmado → observaciones creadas en backend. Probar en modo avión (confirmación pendiente y reintento), doble envío idempotente, hogar ajeno y eliminación. La cámara física y el escáner de barras se prueban en el dispositivo del usuario con el mismo build al cierre.
- Actualizar `docs/01-producto.md`, `02-arquitectura.md`, `03-modelo-datos.md`, `05-api.md`, `06-calidad.md`, `07-fases.md`, `10-estilo-visual.md`, `AGENTS.md`, `README.md`, Licencias si aplica y este documento; actualizar contadores reales de tests.
- Cierre con commit Conventional Commits y etiqueta **`v0.8`**.
- **Hecho cuando:** un ticket real de una cadena elegida se convierte en lotes tras revisarlo; backend y app en verde con Node 22 (`npm run lint`, `npx tsc --noEmit`, `npm test`); verificación manual registrada.

## Riesgos y mitigaciones

- **OCR no viable o incompatible con Expo SDK 58:** mitigado por la puerta 7a; no se escribe código de 7b hasta superarla. Alternativas: otra librería, módulo local sobre ML Kit o entrada manual/pegado de texto.
- **Calidad variable de tickets térmicos:** parsers conservadores + genérico + revisión obligatoria con edición/añadido de líneas; fixtures de tickets reales anonimizados.
- **Duplicados entre confirmación offline y sync:** UUID de producto, lote y movimiento generados en el cliente; confirm idempotente y tests de ambos órdenes.
- **Privacidad:** solo texto OCR por la API; imagen temporal borrada; fixtures y logs sin datos personales.
- **Alcance:** no implementar endpoints de precios/gasto de Fase 8; solo tabla/observaciones y normalización.
