# Plan de implementación por fases

El MVP son las fases 0 a 4 más una versión reducida de la 9. Las fases 7 y 8 son opcionales. El motor de sincronización se construye en la Fase 2 (no después), porque la app es offline-first desde el principio. No empezar una fase sin cerrar la anterior. Cada fase termina con algo ejecutable, tests pasando y un commit etiquetado.

Los builds en la nube (EAS) tienen cola y cuota mensual limitada: compilar un development build nuevo solo al añadir una librería con código nativo o cambiar la configuración nativa, no en cada cambio.

**Estado:** Fases 0–8 completadas (7 y 8 opcionales; 8 cerrada con `v0.9`). Fase 9 en curso: **9a–9e completados**; siguiente 9f (plan en `docs/14-fase-9-tramos.md`).

| Fase | Contenido | Tamaño | MVP | Estado |
|---|---|---|---|---|
| 0 | Preparación del entorno y esqueletos | S | Sí | Completada |
| 1 | Backend base: cuentas, hogares, inventario | M | Sí | Completada |
| 2 | App base con offline y sincronización | L | Sí | Completada |
| 3 | Caducidad inteligente y notificaciones | M | Sí | Completada |
| 4 | Lista de la compra y prioritarios | M | Sí | Completada |
| 5 | Código de barras y catálogo ampliado | S | | Completada (5a–5b) |
| 6 | Dieta equilibrada | M | | Completada (6a–6d) |
| 7 | Escaneo de tickets | L | Opcional | Completada (7a–7d; `v0.8`) |
| 8 | Historial y comparador de precios | M | Opcional | Completada (8a–8c; `v0.9`) |
| 9 | Pulido, estadísticas y presentación | M | Sí | En curso (9a–9e completados; 9f–9g pendientes) |

## Fase 0 — Preparación
Monorepo, docker-compose con PostgreSQL, proyecto Firebase, esqueleto del backend, esqueleto Expo con TypeScript estricto, cuenta y configuración de EAS, primer development build instalado en el dispositivo Android de pruebas, CI funcionando con un test vacío en ambos proyectos.
**Hecho cuando:** `docker compose up` levanta el backend, la app de desarrollo se abre en el emulador conectada al servidor de Metro, y el CI está en verde.

## Fase 1 — Backend base
Registro, login, refresh, hogares, invitaciones, roles; productos y lotes con CRUD, acciones y movimientos; Flyway, errores estándar y Swagger.
**Hecho cuando:** el flujo completo se prueba desde Swagger y los tests de integración pasan, incluido que un usuario no pueda ver hogares ajenos.

## Fase 2 — App base y sincronización
Login, selección de hogar, pantallas de los tres inventarios con alta, edición y borrado; SQLite + Drizzle, pull/push, TanStack Query, almacenamiento seguro de tokens, navegación, tema y cadenas es/en.
**Decisiones, contratos y verificación de los tramos (2a–2e):** `docs/08-tramos-fases-2-6.md`.
**Hecho cuando:** dos móviles (o el móvil y un navegador contra la API) comparten un hogar y los cambios hechos sin conexión se sincronizan al volver la red.

## Fase 3 — Caducidad inteligente y notificaciones
Catálogo inicial de ~200 alimentos con reglas de vida útil, módulo de caducidad en TypeScript puro con tests exhaustivos, estados abierto y descongelado, platos preparados, job diario del servidor y envío por FCM con preferencias.
**Decisiones, contratos y verificación de los tramos (3a–3c):** `docs/08-tramos-fases-2-6.md`.
**Hecho cuando:** mover la calabaza al congelador cambia su fecha correctamente y la notificación llega a todos los miembros.

## Fase 4 — Lista de la compra y prioritarios
Prioritarios con mínimo, generación automática sin duplicados, lista compartida, marcar comprado e ingresar al inventario.
**Decisiones, contratos y verificación de los tramos (4a–4c):** `docs/08-tramos-fases-2-6.md`.
**Hecho cuando:** consumir lo último de un prioritario lo añade a la lista en todos los móviles.
**Completada:** tramos 4a, 4b y 4c; app con 250 tests en verde en 22 suites, backend con 94 tests con `mvn verify` y flujo manual verificado en emulador (app + API) con el development build actual, sin librerías nativas nuevas.

## Fase 5 — Código de barras
Escáner con expo-camera (librería nativa: requiere un development build nuevo de EAS), consulta a Open Food Facts vía backend con caché y relleno automático.
**Decisiones, contratos y verificación de los tramos (5a–5b):** `docs/08-tramos-fases-2-6.md`.
**Hecho cuando:** escanear un producto común lo añade con nombre y categoría, y si no se encuentra se puede rellenar a mano.
**Completada:** tramos 5a y 5b; backend con 122 tests en `mvn verify` (5a) y app con 279 tests en 25 suites con Node 22 (`npm run lint`, `npx tsc --noEmit`, `npm test`). 5b añade `expo-camera` con plugin sin micrófono, `features/scanner` (permisos, escaneo único bloqueado, tipos EAN-8/13 y UPC-A/E), flujo local-first de relleno/fallback manual y migración Drizzle `0005_products_food_group.sql` (`products.food_group` como respaldo de caducidad). El criterio de hecho con un producto real y cámara física queda pendiente de prueba manual en un dispositivo con el development build nuevo de EAS.

## Fase 6 — Dieta equilibrada
Análisis por grupos de alimentos (referencia tipo «plato saludable», sin calorías ni vitaminas detalladas) con datos propios y sin proveedores externos; cuarta pestaña Dieta con calendario de semanas naturales hasta 1 mes atrás, cálculo offline-first desde SQLite con paridad en backend, objetivos por grupo configurables y sugerencias de compra para equilibrar.
**Decisiones, contratos y verificación de los tramos (6a–6d):** `docs/08-tramos-fases-2-6.md`.
**Hecho cuando:** la app analiza la dieta semanal por grupos, avisa de lo que falta para equilibrar y permite añadir sugerencias de compra sin duplicados.
**Completada:** tramos 6a (configuración y caché), 6b (motor semanal y endpoint), 6c (pantalla Dieta, detalle local y avisos) y 6d (sugerencias de compra `DIET_SUGGESTION`, deduplicación y cierre `v0.7`); backend con **148 tests** en `mvn verify` y app con **362 tests en 33 suites** con Node 22 (`npm run lint`, `npx tsc --noEmit`, `npm test`), sin migraciones nuevas ni librerías nativas. Verificación manual de cierre realizada en `Medium_Phone_API_37.0` con backend reconstruido: sugerencias y avisos, alta de `DIET_SUGGESTION` sin duplicar, consumo sincronizado y edición por una segunda cuenta/API convertida a `MANUAL` y recogida por la app.

## Fase 7 (opcional) — Tickets
Primero evaluar la viabilidad del OCR en el móvil con la librería elegida (si no es viable, proponer alternativas antes de seguir); después envío del texto, parsers por cadena con genérico de respaldo y pantalla de revisión obligatoria. Parsers propios: Mercadona, Lidl y Carrefour (verificados con tickets reales anonimizados); Spar queda cubierto por el genérico hasta disponer de un formato estable y reproducible. OCR con ML Kit Text Recognition v2 y modelo latín empaquetado; solo viaja el texto OCR, nunca la imagen (las fotos locales no se versionan).
**Plan definitivo y tramos (7a–7d):** `docs/12-fase-7-tramos.md`.
**Hecho cuando:** un ticket real de una de las cadenas elegidas se convierte en lotes tras revisarlo.
**7a completada (GO):** OCR local con `rn-mlkit-ocr` latín empaquetado, pantalla de prueba `/receipts-ocr-test`, reconstrucción de filas por coordenadas, build `79a15bdd-5fc7-4cfd-ac71-8a851cce6eb0` con `expo-camera`, `expo-image-picker` y OCR; verificado en emulador en modo avión con Lidl (13/13 líneas) y Mercadona (todas las filas, 4/6 nombres y 5/6 importes completos en foto de baja calidad).
**7b completada (backend):** migración V10 (`stores`, `receipts`, `receipt_lines`, `price_observations`), módulos `receipts` y `prices`, parsers Mercadona/Lidl/`GenericParser` con fixtures OCR anonimizados, API de tickets y tiendas, puerto `ReceiptInventoryPort` implementado en `inventory` (lotes/productos con UUID de cliente y movimiento `ADD` idempotente), observaciones normalizadas solo al confirmar y reglas ArchUnit; backend con **170 tests** en `mvn verify` (Spotless incluido). Verificación manual por HTTP/OpenAPI en Docker local: borrador, confirmación, reintento sin duplicados y hogar ajeno 404.
**7c completada (app):** `features/receipts` con migración Drizzle `0006_receipts.sql` (`stores`, `receipts`, `receipt_lines`), captura OCR local (`/receipts/scan`), lista offline (`/receipts`), revisión obligatoria (`/receipts/[id]`) con tienda/fecha/total/líneas editables, producto existente o nuevo, ubicación, caducidad y bloqueo de confirmar hasta que todo es válido; flujo offline-first con reintento al recuperar red/primer plano, refresco de caché que no pisa borradores locales y borrado. Se añadió `CarrefourReceiptParser` con fixture anonimizado `carrefour-2026-12-02.txt` a partir del ticket real aportado en local. App con **420 tests en 40 suites** (Node 22: `npm run lint`, `npx tsc --noEmit`, `npm test`); backend con **173 tests** en `mvn verify`. Verificación manual en `Medium_Phone_API_37.0`: OCR local en modo avión, borrador persistido en SQLite, análisis al recuperar red (`parserKey=CARREFOUR`, 2 líneas de alimentación tras descartar el jabón), lista revisada tras reinicio y confirmación bloqueada con errores visibles.
**7d completada (confirmación offline-first y cierre `v0.8`):** migración Drizzle `0007_receipt_confirmations.sql` con `lot_id`, `movement_id`, `lot_quantity_milli` y `lot_unit` en `receipt_lines`; `domain/confirmation.ts` valida y ejecuta la transacción local (`data/receiptConfirmationStore.ts` comparte la transacción SQLite con inventario) creando/actualizando productos nuevos y lotes `INGREDIENTE`/`SEALED` con movimiento `ADD`, caducidad revisada y los mismos UUID de cliente que viajan por confirm y sync; `ReceiptService` encola `CONFIRM_PENDING`, reintenta al recuperar red/primer plano/inicio de sesión, marca `CONFIRMED` con la respuesta idempotente del backend y deja `ERROR` visible con motivo ante rechazo permanente sin duplicar lotes. La revisión muestra el estado pendiente, el reintento manual y el resultado de la confirmación. App con **429 tests en 40 suites** con Node 22 (`npm run lint`, `npx tsc --noEmit`, `npm test`) y backend con **173 tests** en `mvn verify`. Verificación manual en `Medium_Phone_API_37.0` con el development build de 7a y backend Docker: sobre el ticket real de Carrefour ya analizado se completaron producto/ubicación/caducidad de las 2 líneas, se confirmó en modo avión (estado `Confirmación pendiente`, 2 lotes visibles en Inventario) y al recuperar la red se reintentó automáticamente (`Confirmed`; backend `CONFIRMED` con 2 líneas, 2 observaciones y los mismos lotes/movimientos `ADD`). La prueba de cámara física y escáner de barras queda pendiente en el dispositivo del usuario con el mismo build; el resto de criterios de hecho de la Fase 7 quedan verificados.

## Fase 8 (opcional) — Historial y comparador de precios
Observaciones al confirmar tickets, normalización por kg/litro/unidad, comparativa por tienda y gasto mensual. Solo con los tickets confirmados del propio hogar.
**Plan definitivo y tramos (8a–8c):** `docs/13-fase-8-tramos.md`.
**8a completada (backend):** migración `V11__price_observation_totals.sql` (`price_observations.total_price` con backfill e índices), `PriceInsightsCalculator` puro, puertos `PriceProductPort`/`PriceStorePort` implementados en `inventory`/`receipts`, `PriceInsightsService` y `PriceController` con historial, comparador por tienda y unidad base y gasto mensual; errores es/en y pruebas unitarias/integración. Backend con **180 tests** en `mvn verify` (Spotless y ArchUnit incluidos); app sin cambios (429 tests en 40 suites).
**8b completada (app):** dominio puro `features/prices/domain` (normalización exacta con `BigInt`/`HALF_UP`, observaciones locales, historial, comparador por tienda y unidad base, gasto mensual por tienda/grupo y formato/claves i18n es/en), repositorio de solo lectura `features/prices/data/pricesLocalRepository.ts` (tickets `CONFIRMED` del hogar activo, líneas, tiendas, productos incluidos borrados y `food_catalog`; resolución de grupo catálogo → producto → `SIN_CLASIFICAR`), sin migración Drizzle ni cambios nativos; **16 tests nuevos** (14 de dominio/paridad y 2 de repositorio con SQLite de test) y app con **445 tests en 42 suites** con Node 22 (`npm run lint`, `npx tsc --noEmit`, `npm test`); backend sin cambios (**180 tests** en `mvn verify`).
**8c completada (app, verificación manual y cierre `v0.9`):** rutas `/prices` y `/prices/[productId]` con pantallas en `features/prices/ui/` (`PricesScreen`, `PriceDetailScreen`) y `usePricesData` (lectura SQLite, refresco con `ReceiptService.refreshCache` sin pintar desde red y triggers de foco/primer plano); gasto mensual con selector de mes, total por tienda y grupo en barras accesibles, nota de líneas confirmadas, buscador/lista de productos con último precio y detalle; comparador por unidad base con precios último/medio, observaciones, fecha y marcas textuales `Más barata`/`Más cara`/`Solo una tienda`, e historial descendente con precio normalizado y unitario; acceso desde la cabecera de Compra y la fila de Ajustes manteniendo 4 pestañas; textos es/en y fechas `Intl`. App con **460 tests en 43 suites** con Node 22 (`npm run lint`, `npx tsc --noEmit`, `npm test`, 15 tests nuevos: 2 de dominio y 13 de UI), backend sin cambios (**180 tests** en `mvn verify`), sin migración Drizzle ni rebuild de EAS. Verificación manual en `Medium_Phone_API_37.0` con el build `79a15bdd-5fc7-4cfd-ac71-8a851cce6eb0`: Manzana confirmada en Mercadona (500 g → 3,00 €/kg) y Lidl (1 kg → 2,40 €/kg) mostró Lidl como más barata; gasto de diciembre 2026 `5,70 €` por tiendas (Lidl 4,20 / Mercadona 1,50) y grupos (Fruta 3,90 / Cereal 1,80); modo avión y reinicio con datos locales y banda offline; borrado del ticket confirmado de Pan y refresco por deslizamiento bajó el total a `3,90 €` y 2 líneas. Detalle en `docs/13-fase-8-tramos.md`.
**Hecho cuando:** un producto comprado en dos tiendas muestra cuál salió más barata. **Verificado en 8c.**

## Fase 9 — Pulido y presentación
Estadísticas de desperdicio, estados vacíos y de error, modo oscuro, accesibilidad, build de producción con EAS, README, ADRs y revisión de seguridad (incluye rate limiting en `/auth/*`, recuperación de contraseña si se decide y evitar secretos JWT de desarrollo en producción).
**Plan definitivo y tramos (9a–9g):** `docs/14-fase-9-tramos.md`.
**9a completada (backend):** Spring Boot 4.1.4, springdoc 3.2.0, Jackson 3 y Testcontainers 2.0.5; `application-prod.yml` con `ProductionConfigValidator` fail-fast (JWT/BD/FCM/User-Agent/SMTP), Swagger y actuator no esencial deshabilitados en `prod`; 404 uniforme para rutas inexistentes; backend con **190 tests** en `mvn verify` (10 nuevos) y app sin cambios (460 tests en 43 suites).
**9d completada (backend):** módulo `stats` con `WasteStatsCalculator` puro, `WasteController` (`GET /households/{hid}/stats/waste?from=&to=`), `WasteStatsService` (rango por defecto mes natural del hogar, máximo 366 días, 400 `error.invalid.stats.range` es/en, hogar ajeno 404), puertos `WasteInventoryPort`/`WastePricePort` implementados en `inventory`/`prices`, regla ArchUnit y 7 tests nuevos (4 unitarios, 2 de integración, 1 ArchUnit); backend con **220 tests** en `mvn verify` (Spotless verde), sin migración nueva y app sin cambios (**490 tests en 46 suites**).
**9e completada (app):** dominio puro `features/stats/domain` (`types.ts`, `calendar.ts` con mes/rango/366 días en zona del hogar reutilizando `prices`, `calculator.ts` espejo de `WasteStatsCalculator` con milésimas/céntimos/`BigInt`/`HALF_UP` y `computeWasteStats` sobre instantánea local reutilizando observaciones de `prices`) y repositorio de solo lectura `features/stats/data/statsLocalRepository.ts` (tickets `CONFIRMED`, movimientos `CONSUME`/`DISCARD`, lotes/productos incluidos borrados, sin migración Drizzle ni cambios nativos) registrado en `services.ts`; 11 tests nuevos (7 de dominio/paridad y 4 de repositorio con SQLite real), app con **501 tests en 48 suites** con Node 22 (`npm run lint`, `npx tsc --noEmit`, `npm test`), backend sin cambios (**220 tests**). Próximo tramo: 9f (pantalla `/stats`, pulido y revisión visual).
**Hecho cuando:** una persona externa puede clonar el repo, levantarlo con el README y entender el proyecto en cinco minutos.
