# Fase 6 — Dieta equilibrada (tramos 6a–6d)

> Plan acordado antes de implementar la Fase 6. El estado global está en `docs/07-fases.md`.
> La etiqueta de cierre de la fase es **`v0.7`**.

## Alcance y decisiones cerradas

- **Sin recetas ni proveedores externos.** Se descartan `RecipeProvider`, `recipe_cache`, los endpoints `/recipes/*`, la acción «cocinar», la traducción y la cuarta pestaña Recetas. No hay claves, cuotas ni atribuciones nuevas de recetas. El origen `RECIPE` de `shopping_items.source` queda reservado sin uso (se conserva por compatibilidad de esquema y sync).
- **La Fase 6 pasa a ser «Dieta equilibrada»** con análisis por grupos de alimentos (referencia tipo «plato saludable»). No se añaden tabla de nutrientes/vitaminas ni objetivos calóricos: la app muestra el equilibrio entre grupos (fruta, verdura, proteína, cereal, legumbre, lácteo, grasa, plato preparado y otros).
- **Objetivos y raciones como configuración del backend (no tabla).** Los objetivos por grupo, las equivalencias para convertir cantidades a raciones y la versión de la configuración viven en `application.yml`/variables de entorno. La app los cachea en SQLite para funcionar sin red.
- **Offline-first:** el análisis se calcula en la app desde SQLite con un dominio TypeScript puro. El backend replica las mismas reglas en `GET /households/{hid}/nutrition/balance?period=week` para paridad de API; las pantallas leen siempre de SQLite, nunca de la red.
- **Qué cuenta como consumo:** solo movimientos `CONSUME` (los `DISCARD` no cuentan). Los platos preparados consumidos cuentan como grupo `PLATO_PREPARADO` usando sus raciones/unidades; al no existir acción automática de cocinar no hay doble conteo con ingredientes. Los productos sin grupo resoluble se muestran como `SIN_CLASIFICAR`, sin inventar grupo.
- **Periodo y calendario:** la semana es la **semana natural lunes–domingo** en la zona horaria del hogar (`weekStart` = lunes local; límites 00:00 lunes a 23:59 domingo). El calendario permite consultar la semana en curso y hasta **4 semanas anteriores** (5 semanas visibles, ~1 mes atrás); `weekStart` debe ser lunes, no futuro y no anterior a 4 semanas antes de la semana actual. El objetivo es siempre el **objetivo semanal completo** (sin prorratear). En la semana en curso **no se avisa de déficit hasta el viernes**: de lunes a jueves el estado es `IN_PROGRESS`/sin aviso; desde el viernes se evalúa `LOW`/`BALANCED`/`HIGH` frente al objetivo semanal completo. Las semanas anteriores se muestran completas. Toda la aritmética de fechas es de calendario local (sin dividir milisegundos), contemplando años bisiestos, cambios de mes/año y cambios de hora.
- **Perfil dietético y alergias:** sin recetas no se usan para filtrar; se mantiene la API actual de `/users/me/dietary-profile` sin UI nueva ni migración de `diet_type` en esta fase.
- **Navegación:** la cuarta pestaña pasa a ser **Dieta** (sustituye a la reserva de Recetas). Se aplica la regla de estilo ya prevista para 4 pestañas con textos es/en y escalado.
- **Nativas/EAS:** no se prevén librerías nativas nuevas ni rebuild de EAS. La lista de la compra reutiliza `source = DIET_SUGGESTION`.
- **Sin atribución nueva:** no se integran datos externos; Licencias mantiene Figtree y Open Food Facts.

## Tramo 6a — Configuración nutricional local y contratos

### Backend
- Propiedades `nutrition` en `application.yml` (valores por defecto de desarrollo configurables por entorno): objetivos semanales por grupo, equivalencia de raciones por grupo/unidad (g, ml, unidad) y valores por defecto para `PLATO_PREPARADO`/`OTROS`.
- Endpoint de solo lectura `GET /api/v1/nutrition/targets` (requiere sesión; no depende del hogar) que devuelve `{ version, updatedAt, groups: [{ group, weeklyTargetRations, serving: { grams?, milliliters?, units? } }] }`; validación de configuración al arrancar (grupos conocidos, valores > 0) y textos de error es/en.
- Pruebas unitarias de propiedades/validación y test de integración del endpoint (401 sin sesión, 200, versión). Sin migración Flyway (no hay tabla nueva).

### App
- Tipos y validación espejo del catálogo de grupos (`FOOD_GROUPS`), parseo de la respuesta y servicio de caché de la configuración en SQLite (clave versionada en `app_settings` o tabla propia si se necesita; migración Drizzle aditiva solo si aplica).
- Disparadores de refresco con la misma política que el catálogo (al autenticar/entrar o cambiar de hogar, volver a primer plano y recuperar red), sin bloquear la UI y conservando la última configuración válida si falla la red; sin red y sin caché se muestra estado vacío controlado, nunca valores inventados.
- Tests de parseo, validación, caché y fallback sin red.

### Hecho cuando
La app arranca sin red con una configuración válida previamente cacheada; el endpoint devuelve la misma configuración y rechaza valores inválidos; `mvn verify` y los tests de la app pasan.

### Implementación 6a (completada)
- **Backend:** `nutrition.config` (`NutritionProperties`, `NutritionConfiguration`) con `nutrition.version`, `nutrition.updated-at` y los 9 grupos en `application.yml` (objetivos semanales: FRUTA 14, VERDURA 21, PROTEINA 7, CEREAL 14, LEGUMBRE 4, LACTEO 7, GRASA 7, PLATO_PREPARADO 3, OTROS 0; equivalencias de ración por grupo). `NutritionService` valida al arrancar (versión/fecha, grupos conocidos, sin duplicados, los 9 presentes, objetivo ≥ 0, ración con al menos una unidad positiva) y `GET /api/v1/nutrition/targets` devuelve `NutritionTargetsResponse` (requiere sesión; sin migración Flyway).
- **App:** `features/nutrition` con `domain/nutritionTargets.ts` (tipos, parseo espejo y validación de los 9 grupos sin duplicados), `data/nutritionApi.ts` (`GET /nutrition/targets`), `data/nutritionTargetsRepository.ts` (caché JSON validada en `app_settings`), `data/nutritionTargetsService.ts` (single-flight, sin red no llama a la API y devuelve caché, si la API falla no pisa la caché) y `ui/useNutritionTargetsSyncTriggers.ts` (mismos disparadores que el catálogo: sesión/hogar, primer plano y red), conectado en `services.ts` y `(app)/_layout.tsx`. Sin migración Drizzle ni librerías nativas.
- **Verificación:** backend **129 tests** en `mvn verify` (Spotless y ArchUnit incluidos; 5 unitarios de `NutritionService` y 2 de integración de `NutritionIntegrationTest` nuevos); app **320 tests en 29 suites** con Node 22 (`npm run lint`, `npx tsc --noEmit`, `npm test`; 8 tests nuevos en `nutrition-targets.test.ts`). Sin rebuild de EAS; la comprobación manual en emulador del arranque offline con caché queda para la verificación manual del tramo o de la fase.

## Tramo 6b — Motor de consumo y equilibrio (dominio puro + paridad backend)

### Dominio de la app (`features/nutrition/domain`, TypeScript puro)
- Cálculo de la semana natural lunes–domingo en la zona horaria del hogar (`weekStart` lunes local; límites 00:00–23:59 locales) con aritmética de calendario local, sin depender de la zona del dispositivo y sin operar con milisegundos; tests de años bisiestos (28/29 de febrero), fin de año, cambio de mes y cambios de hora.
- Agregación de movimientos `CONSUME` del hogar en el rango: resuelve el grupo por `product.catalogFoodId → food_catalog.food_group`, después `product.foodGroup`; `PREPARED_DISH` cuenta como `PLATO_PREPARADO` con sus `portions`/unidad; sin grupo resoluble → `SIN_CLASIFICAR`. Los `DISCARD` y movimientos ajenos al rango no cuentan.
- Conversión de cantidad consumida a raciones con la configuración de 6a: `KG↔G` y `L↔ML` exactos; `UNIT` según la equivalencia por grupo; cantidades no convertibles se informan como `SIN_CLASIFICAR`/no computable sin inventar densidades. Se documenta que son estimaciones.
- Resultado tipado: por grupo `{ group, rations, targetRations, status }`, más `unclassifiedRations`, totales y avisos; `status` es `LOW|BALANCED|HIGH` en semanas completas y en la semana en curso desde el viernes (día 5), y `IN_PROGRESS` de lunes a jueves (sin aviso de déficit); `targetRations` es siempre el objetivo semanal completo. Funciones puras testeadas (casos de grupos vacíos, platos preparados, productos sin catálogo, unidades mixtas, cambio de estado el viernes).

### Backend
- `GET /households/{hid}/nutrition/balance?weekStart=YYYY-MM-DD` (cualquier miembro; hogar ajeno 404; `weekStart` opcional con la semana actual por defecto; si no es lunes, es futuro o supera 4 semanas atrás → 400 `error.invalid.nutrition.period`) que calcula lo mismo sobre los movimientos guardados, con la zona horaria del hogar y la configuración de 6a. La semana en curso devuelve el objetivo semanal completo e indicador `inProgress`; las anteriores van completas.
- DTO de respuesta documentado en OpenAPI: `{ weekStart, weekEnd, inProgress, elapsedDays, groups: [{ group, rations, targetRations, status }], unclassifiedRations }`, con `status` `IN_PROGRESS` de lunes a jueves de la semana en curso y `LOW|BALANCED|HIGH` desde el viernes o en semanas cerradas, siempre frente al objetivo semanal completo; números redondeados/formatos coherentes con la app; textos es/en y errores estables.
- Pruebas de integración y unitarias con los mismos casos que el dominio TS (paridad de reglas), incluyendo `DISCARD` excluido, platos preparados, zona horaria, años bisiestos, ausencia de aviso de déficit de lunes a jueves y aviso desde el viernes, y hogar ajeno.

### Hecho cuando
App y backend devuelven el mismo resultado para los mismos movimientos y configuración; `mvn verify`, lint, `tsc` y tests de la app pasan.

### Implementación 6b (completada)
- **Calendario y reglas (backend puro):** `NutritionCalendar` resuelve la semana natural lunes-domingo con `LocalDate`/`ZoneId` del hogar (sin operar con milisegundos; bisiestos, fin de año y cambios de hora cubiertos), valida lunes/no futuro/máximo 4 semanas atrás y calcula `inProgress`/`elapsedDays`. `NutritionBalanceCalculator` agrega solo `CONSUME` del hogar dentro de la semana local y resuelve el grupo por catálogo → `foodGroup` del producto → `SIN_CLASIFICAR`. Los platos preparados cuentan como `PLATO_PREPARADO`: si tienen `portions`, se reparten proporcionalmente a la cantidad original del lote antes de su primer consumo/descarte (el descarte no suma); si no, se usan las equivalencias de ración. `G`/`KG` y `ML`/`L` son exactos y `UNIT` usa la equivalencia por grupo; las cantidades sin grupo o sin equivalencia se convierten a `unclassifiedRations` con el conversor genérico de `OTROS` (sin asignar ese grupo) o se avisan como inconvertibles, sin inventar densidades. Raciones redondeadas a 3 decimales (`HALF_UP`) y estado `LOW`/`BALANCED`/`HIGH` por comparación exacta frente al objetivo semanal completo (`IN_PROGRESS` de lunes a jueves en la semana en curso, evaluación desde el viernes). El resultado puro incluye totales y avisos; la API expone el contrato `{ weekStart, weekEnd, inProgress, elapsedDays, groups, unclassifiedRations }`.
- **Backend API:** `GET /api/v1/households/{hid}/nutrition/balance?weekStart=YYYY-MM-DD` en `NutritionBalanceController`/`NutritionBalanceService` (cualquier miembro; hogar ajeno 404; `weekStart` opcional con la semana actual; inválido → 400 `error.invalid.nutrition.period` con textos es/en; DTO documentado con anotaciones OpenAPI). `NutritionLedgerPort` evita que `nutrition` use repositorios de otros módulos y lo implementa `InventoryNutritionLedgerAdapter` en `inventory` (incluye lotes/productos borrados lógicamente para el historial y usa `CatalogService.findFoodGroups`); se añadió la regla ArchUnit de aislamiento de `nutrition`.
- **App (dominio puro):** `features/nutrition/domain/nutritionCalendar.ts` (fechas civiles enteras, semana natural, validación y fecha local por zona horaria) y `nutritionBalance.ts` (mismo motor de agregación, conversión, porciones, redondeo, estados, totales y avisos, más `toNutritionBalanceResponse` para paridad con la API). Sin migración Drizzle, sin librerías nativas y sin cambios de UI (la pantalla llega en 6c).
- **Verificación:** backend **142 tests** en `mvn verify` (Spotless y ArchUnit incluidos; 9 unitarios de `NutritionBalanceCalculatorTest`, 3 de integración de `NutritionBalanceIntegrationTest` con consumo real, `DISCARD`, platos preparados, sin clasificar, periodos inválidos, permisos, hogar ajeno y zona horaria `Pacific/Kiritimati`, y 1 regla ArchUnit nuevos); app **331 tests en 30 suites** con Node 22 (`npm run lint`, `npx tsc --noEmit`, `npm test`; 11 tests nuevos en `nutrition-balance.test.ts`). Sin rebuild de EAS; la comprobación en emulador queda para la pantalla de 6c.

## Tramo 6c — Pantalla Dieta equilibrada y cuarta pestaña

- Nueva `features/nutrition/ui`: pantalla `/nutrition` accesible como cuarta pestaña **Dieta** (Inventario · Compra · Dieta · Ajustes), con el tratamiento visual y de escalado de `docs/10-estilo-visual.md`; si el ancho/escalado no permite 4 etiquetas, se mantiene el acceso sin truncar textos.
- Panel semanal por grupo con calendario de hasta 1 mes atrás (semana en curso + 4 anteriores): navegación anterior/siguiente, estado «en curso» sin aviso de déficit de lunes a jueves (avisos desde el viernes), raciones frente al objetivo semanal completo con estado textual (`IN_PROGRESS`/`LOW`/`BALANCED`/`HIGH`), proporciones simples accesibles (sin depender solo del color), resumen de `SIN_CLASIFICAR`, aviso de estimaciones y estado vacío si aún no hay consumos.
- **Detalle de alimentos consumidos** por día/semana dentro del calendario (buscable por alimento/producto), calculado localmente desde los movimientos `CONSUME` y los nombres de producto/plato ya presentes en SQLite, sin tablas ni red nuevas; permite comprobar si ha pasado tiempo desde la última vez que se comió un alimento concreto (p. ej. uno que no conviene repetir más de una vez al mes).
- Avisos de equilibrio con la despensa actual: p. ej. «no tienes fruta ni verdura fresca» cuando no hay stock activo de esos grupos y/o el consumo semanal está bajo (solo desde el viernes en la semana en curso); se calculan localmente desde SQLite.
- Estados de carga/error/offline con los componentes existentes, textos es/en en i18n, refresco al volver a primer plano y tras cambios locales de inventario.
- Tests de dominio/UI con datos de ejemplo y verificación manual en emulador con el development build actual (sin rebuild EAS): consumir lotes de varios grupos y comprobar el panel y los avisos sin red.

### Hecho cuando
En emulador la pantalla muestra el equilibrio semanal real desde SQLite, cambia al consumir/descartar y avisa de grupos ausentes o bajos sin conexión.

## Tramo 6d — Sugerencias de compra equilibradas y cierre

- Dominio puro y backend (`GET /households/{hid}/shopping/diet-suggestions`) para generar sugerencias deterministas por grupo deficitario o sin stock, con cantidad/unidad propuestas a partir de la configuración y alimentos candidatos del catálogo local; sin datos externos ni valores inventados.
- Alta en la lista de la compra con `source = DIET_SUGGESTION` (desde la pantalla Dieta y/o Compra): ítem pendiente con producto/catálogo cuando exista o nombre/unidad si no; evitar duplicados pendientes por producto/nombre normalizado; editar un `DIET_SUGGESTION` lo convierte en `MANUAL` para que no se pise; sin regeneración automática en sync y sin interferir con `AUTO_PRIORITY`, `buy` ni `refresh`.
- Ajustes necesarios en REST/sync de `shopping_items` si la validación actual no admite `DIET_SUGGESTION` en alta/edición, con códigos de error estables y tests.
- Textos es/en, estados vacío/error/offline, documentación actualizada (`01-producto`, `02-arquitectura`, `03-modelo-datos`, `05-api`, `07-fases`, `10-estilo-visual`, `AGENTS.md`, README si aplica), contadores de tests, commit siguiendo Conventional Commits y etiqueta **`v0.7`**.
- Verificación manual de cierre en emulador: consumir grupos, ver aviso, añadir sugerencia a la compra, comprobar deduplicación/edición y sincronización entre dos clientes/API.

### Hecho cuando
Añadir una sugerencia crea o reutiliza el pendiente correcto sin duplicados y se sincroniza; el criterio de hecho de la fase se cumple (la app analiza la dieta por grupos y avisa de lo que falta para equilibrar); backend y app en verde con Node 22.
