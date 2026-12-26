# Fase 9 — Pulido, estadísticas, seguridad y presentación (tramos 9a–9g)

> Plan definitivo acordado antes de implementar la Fase 9. El estado global está en `docs/07-fases.md` y `AGENTS.md`; el historial de las fases 2–6 está en `docs/08-tramos-fases-2-6.md`, el plan de la Fase 7 en `docs/12-fase-7-tramos.md` y el de la Fase 8 en `docs/13-fase-8-tramos.md`.
> La etiqueta prevista de cierre de la fase es **`v1.0`**.
> Al cerrar cada tramo se añadirá aquí su sección «Implementación X (completada)» con recuentos reales y verificación; las cifras de este plan son el punto de partida, no recuentos futuros inventados.

## Alcance y decisiones cerradas

- **Spring Boot 4.1 como puerta previa (deuda de fases anteriores).** El backend está en Spring Boot 3.5.16, sin soporte OSS desde junio de 2026, y no debe exponerse a internet sin migrar. La Fase 9 migra a la línea **4.1** (última 4.1.x estable verificada al iniciar 9a; a fecha de redacción del plan, 4.1.4) manteniendo Java 21. Boot 4.2 existe, pero se mantiene la decisión del proyecto de quedarse en 4.1, que tiene soporte hasta 2027. La migración es un tramo aislado con puerta de salida: si alguna dependencia crítica impide dejar `mvn verify` en verde, se detiene y se proponen alternativas antes de seguir; no se continúa con el resto de la fase sobre 3.5.
- **Recuperación de contraseña: sí, con proveedor de email detrás de interfaz propia.** Se implementa el flujo completo (`/auth/password/forgot`, `/auth/password/reset` y pantallas en la app) para que la autenticación esté completa. El envío real va por SMTP (`spring-boot-starter-mail`) detrás de `PasswordResetSender`, con implementaciones `SmtpPasswordResetSender`, `LoggingPasswordResetSender` (solo desarrollo) y `NoopPasswordResetSender` (tests). En local se añade **Mailpit** al `docker compose` para ver los correos sin credenciales externas; en producción el arranque exige SMTP configurado. Nunca se revela si un correo existe (`202` genérico).
- **Rate limiting en memoria para `/auth/*` y `/barcodes/{code}`.** Se implementa con la Caffeine ya presente (sin librería nueva): buckets por clave, límites configurables y ventana deslizante/fija acotada, filtro tras `JwtAuthenticationFilter`, respuesta `429` en `ProblemDetail` con `Retry-After` y códigos es/en. En tests existentes se desactiva o se suben los límites para no volverlos frágiles; las pruebas dedicadas usan límites bajos. Es un límite por instancia (un único backend en el alcance del proyecto); un despliegue horizontal necesitaría almacén compartido y queda documentado.
- **Recuperación de contraseña en la app con deep link.** Esquema existente `onionseer://reset-password?token=...`; la URL se abre en frío o en caliente y llega a la pantalla de nueva contraseña. `expo-linking` ya está instalado: no hay librerías nativas nuevas ni rebuild de development build por esta funcionalidad.
- **Borrado de cuenta desde la app.** El backend ya expone `DELETE /users/me`; la Fase 9 añade la entrada en Ajustes con confirmación destructiva, manejo de rechazos (p. ej. único administrador o único miembro) y limpieza de tokens, SQLite y notificaciones al completarse. Requiere conexión; sin red se explica y no se encola.
- **Estadísticas de desperdicio offline-first con paridad en backend.** Nuevo módulo backend `stats` y nueva `features/stats` en la app, con las mismas reglas puras en Java y TypeScript. La pantalla `/stats` lee solo SQLite (movimientos `CONSUME`/`DISCARD`, lotes, productos, catálogo y tickets confirmados para estimar precio) y el backend expone `GET /households/{hid}/stats/waste` para paridad de API. No hay tabla nueva ni migración Drizzle: los datos ya existen. El valor es **estimado** con el último precio confirmado del propio hogar; las cantidades siempre se muestran aunque no haya precio.
- **Modo oscuro con preferencia explícita.** El tema claro/oscuro ya existe y sigue el sistema; se añade en Ajustes la preferencia `Sistema / Claro / Oscuro`, persistida en `app_settings` (`theme_mode`, por defecto `system`) y aplicada en el layout raíz. El modo oscuro se audita en todas las pantallas, incluidos cámara, modales, estados y gráficos.
- **Pulido de accesibilidad y estados.** Auditoría pantalla por pantalla de estados vacío/carga/error/offline/reintento, contraste WCAG AA de los tokens en claro y oscuro (con test de contraste), objetivos táctiles de 48 dp, etiquetas/roles de TalkBack, regiones vivas para errores, información no dependiente solo del color y escalado de fuente hasta 200 % sin cortar textos ni botones.
- **Puerta de revisión visual antes del cierre.** Al terminar el pulido (9f) y antes de lanzar los builds de producción, el README o la verificación final (9g), se capturan **todas las pantallas de la app** en el emulador `Medium_Phone_API_37.0` (claro y oscuro, sin datos personales) y se comparten con el usuario para que revise si hay que cambiar algo. Solo se pasa a 9g cuando el usuario da el visto bueno tras aplicar, si procede, los ajustes acordados; las capturas aprobadas se reutilizan después en `docs/screenshots/` del README.
- **Build de producción con EAS al final.** Se añaden perfiles `preview` (APK release interno para probar en emulador) y `production` (AAB firmado por EAS, con `versionCode` gestionado y `EXPO_PUBLIC_API_URL` HTTPS de producción). Se reservan los builds en la nube para 9g (el development build actual `79a15bdd-5fc7-4cfd-ac71-8a851cce6eb0` sirve para todo el desarrollo). En 9g se mide por fin el tamaño real del OCR en el AAB de producción (deuda de 7a).
- **README, ADRs y cierre `v1.0`.** README profesional con capturas, diagrama de arquitectura (Mermaid), arranque en un comando y recorrido de cinco minutos; ADRs nuevos 0005–0008; actualización de toda la documentación y `AGENTS.md`; commit Conventional Commits y etiqueta `v1.0`.
- **Fuera de alcance de la Fase 9:** iOS, publicar en Google Play (se genera el AAB y se documenta, no se sube a la tienda), hospedaje/dominio/TLS reales (se documenta el despliegue y se valida el perfil `prod` en local), almacén distribuido de rate limiting, `expo-background-task`, recetas, WebSockets, estadísticas distintas del desperdicio, nuevos proveedores externos de precios o tickets y cambios en las reglas de negocio de fases anteriores.

## Punto de partida

- **Backend:** Spring Boot 3.5.16, Java 21, **180 tests** en `mvn verify` (Spotless y ArchUnit incluidos); módulo `stats` reservado con `.gitkeep`; recuperación de contraseña y rate limiting sin implementar; `DELETE /users/me` ya implementado.
- **App:** **460 tests en 43 suites** con Node 22 (`npm run lint`, `npx tsc --noEmit`, `npm test`); 4 pestañas (Inventario, Compra, Dieta, Ajustes); modo claro/oscuro automático por sistema; Ajustes sin recuperación de contraseña, sin borrado de cuenta y sin preferencia de tema; sin pantalla de estadísticas; `rn-mlkit-ocr`, `expo-camera`, `expo-image-picker` y `expo-file-system` ya instalados; development build `79a15bdd-5fc7-4cfd-ac71-8a851cce6eb0`.
- **Infra:** `docker compose` con PostgreSQL + backend; CI con `backend.yml` y `mobile.yml`; EAS solo con perfil `development`; `.env.example` sin variables de producción nuevas; ADRs 0001–0004; README funcional pero sin capturas, diagrama ni sección de producción.

## Decisiones de diseño

### Spring Boot 4.1 y perfil `prod`

- Migración a Boot 4.1.x con Java 21: starters modulares de Boot 4 (`spring-boot-starter-webmvc`, starters de test correspondientes), Jackson 3 (`tools.jackson`) en el código propio, Spring Security 7.1 e Hibernate 7.4. Se revisan en documentación oficial las versiones compatibles de **springdoc** (matriz oficial: Boot 4.1.x usa springdoc 3.1.x–3.2.x; se elige la última compatible verificada), **MapStruct**, **JJWT 0.13.0**, **Firebase Admin**, **ArchUnit**, **Testcontainers** y **Spotless** antes de tocar código. Si Firebase Admin (Jackson 2) o springdoc obligan a ajustes de classpath, se resuelven con exclusiones/configuración o se reporta el bloqueo como puerta de 9a.
- `application-prod.yml` y un validador de arranque en `common.config` (perfil `prod`) que **falla al iniciar** si:
  - falta `JWT_SECRET`, es el valor de desarrollo o mide menos de 32 bytes;
  - falta `DB_PASSWORD` o es el valor de desarrollo;
  - no hay credenciales FCM reales (`NOTIFICATIONS_PUSH_MODE` por defecto pasa a `firebase` en `prod` y el arranque falla si faltan, comportamiento ya existente que se refuerza con test);
  - `OPENFOODFACTS_USER_AGENT` es el de desarrollo/ejemplo o no tiene formato `App/Version (contacto)`;
  - no hay SMTP configurado para recuperación de contraseña (`password-reset.mode` en `prod` exige `smtp`).
- En `prod`: Swagger/OpenAPI deshabilitados (`springdoc.api-docs.enabled=false`, `springdoc.swagger-ui.enabled=false`), actuator expone solo `health`, respuestas de error sin `message`/stacktrace internos, cabeceras de seguridad de Spring Security y HSTS delegado en el proxy TLS (documentado). La app sigue usando `EXPO_PUBLIC_API_URL` HTTPS; no se habilita tráfico en claro en producción.
- `docker-compose.yml` (desarrollo) añade **Mailpit** como servicio local para el correo de recuperación (SMTP y bandeja web; versión de imagen verificada en su documentación oficial al implementar) y pasa al backend las variables `SPRING_MAIL_*`/`PASSWORD_RESET_MODE` de desarrollo. Sin Mailpit o fuera de Docker, `LoggingPasswordResetSender` escribe el enlace en el log solo en desarrollo/test, nunca en `prod`.

### Seguridad: rate limiting y recuperación de contraseña

- **Rate limiting (`common.security`):** filtro `RateLimitFilter` después de `JwtAuthenticationFilter`; reglas configurables en `security.rate-limit.*` con ventana y límite por regla, almacenadas en cachés Caffeine acotadas con expiración. Clave por IP remota (`RemoteAddr`); solo si `security.rate-limit.trust-forwarded-for=true` (desactivado por defecto, activar solo tras proxy propio que sobrescriba el header) se usa `X-Forwarded-For`. Límites por defecto orientativos (ajustables por entorno): login 10/min, registro 5/min, `password/forgot` 5/min, `password/reset` 10/min, `refresh`/`logout` 60/min, todos por IP; `GET /barcodes/**` 30/min por usuario autenticado (o IP si no hay usuario) para proteger Open Food Facts. Al superar: `429` `application/problem+json` con `Retry-After` (segundos), código estable `error.rate.limit` y mensaje es/en. `OPTIONS` y health no se limitan. En tests existentes los límites se desactivan o se elevan; los tests de rate limiting usan propiedades bajas y un reloj/ventana controlable.
- **Recuperación de contraseña (módulo `auth`):** migración `V12__password_reset_tokens.sql`; `POST /api/v1/auth/password/forgot` con `{ email }` valida formato y responde **siempre `202` vacío** exista o no la cuenta y aunque el envío falle (se registra el error sin filtrar al cliente); si el usuario existe crea un token aleatorio de 32 bytes (solo se guarda su SHA-256), invalida los tokens anteriores no usados del usuario y llama a `PasswordResetSender` con el enlace `onionseer://reset-password?token=...`. TTL por defecto 30 minutos (`security.password-reset.ttl-minutes`). `POST /api/v1/auth/password/reset` con `{ token, newPassword }` valida política de contraseña (8–72, la misma del registro), consume el token una sola vez de forma transaccional, actualiza el hash BCrypt, revoca todos los refresh tokens del usuario y el resto de tokens de recuperación; token inválido/caducado/usado → `400` `error.invalid.password.reset` es/en. Los tokens nunca se registran en logs de producción; el enlace completo solo aparece en el log de desarrollo con `LoggingPasswordResetSender`.
- **Borrado de cuenta:** se reutiliza `DELETE /api/v1/users/me`; la app limpia tokens de SecureStore, SQLite local, registro FCM local y estado de sesión; si el backend responde rechazo (409 de único admin/único miembro u otro error de hogar) se muestra el mensaje localizado sin borrar datos locales.

### Estadísticas de desperdicio

- **Fuente de datos:** movimientos de inventario `CONSUME` y `DISCARD` del hogar en el periodo; se ignoran `ADD`, `MOVE`, `OPEN`, `THAW`, `ADJUST`. La cantidad es `abs(quantity_delta)` en la unidad del lote (`inventory_items.unit`). Los lotes/productos borrados lógicamente siguen resolviendo unidad, nombre y grupo. Platos preparados (`product_id` nulo) → grupo `PLATO_PREPARADO` y nombre nulo. Grupo de producto: `food_catalog.food_group` si hay `catalog_food_id` → `products.food_group` → `SIN_CLASIFICAR` (misma regla que dieta/precios). Si falta el lote de un movimiento, se omite de forma defensiva.
- **Periodo:** fechas locales `YYYY-MM-DD` inclusivas en la zona horaria del hogar; si no se envían `from`/`to`, mes natural actual del hogar; si se envía solo una de las dos, rango máximo de 366 días o fechas inválidas → `400` `error.invalid.stats.range` es/en. El filtrado por `created_at` se hace con los instantes UTC límite calculados desde la zona del hogar (inicio de `from` local a inicio del día siguiente a `to` local).
- **Valor estimado:** para cada movimiento con producto, se buscan las observaciones de precio del hogar (backend `price_observations`; app desde tickets `CONFIRMED` con la misma construcción que `features/prices`) del mismo producto y misma unidad base (`G/KG→KG`, `ML/L→L`, `UNIT→UNIT`), con `observed_on <= to` (no hace falta que sea >= `from`); se elige la de mayor `observed_on` y, en empate, `receiptLineId` ascendente (misma regla que el «último precio» del comparador). Se convierte la cantidad a unidad base (G/ML entre 1000) y se multiplica por `normalized_price`; el valor de cada movimiento se redondea `HALF_UP` a 2 decimales y después se suma. Si no hay observación aplicable, el movimiento **no** suma valor y se contabiliza en `unpricedConsumedMovements`/`unpricedDiscardedMovements`. Los platos preparados no tienen precio de producto → siempre sin valorar. Los importes están en la moneda del hogar (la UI formatea como el resto de precios, hoy EUR).
- **Indicadores:** `wasteRate = discardedValue / (consumedValue + discardedValue)` redondeado `HALF_UP` a 4 decimales; `null` si el denominador es 0. Las cantidades se agrupan por unidad (`G`, `KG`, `ML`, `L`, `UNIT` en ese orden canónico) y por grupo (orden canónico de siempre, incluido `SIN_CLASIFICAR`). `topDiscarded` agrupa descartes por `(productId, unit)` (productos nulos para platos preparados/no resueltos), hasta 5 filas: `estimatedValue` es `null` si ningún descarte de esa fila tiene precio; orden: con valor primero por valor descendente, luego sin valor por cantidad descendente, y desempates por orden de grupo, nombre (nulos al final), `productId` (nulos al final) y unidad.
- **App offline-first:** `features/stats/domain` puro con aritmética entera/`BigInt` y `HALF_UP` (paridad con Java); reutiliza las funciones puras de normalización/observaciones de `features/prices/domain` sin acoplarse a su UI ni a su repositorio. `features/stats/data/statsLocalRepository.ts` lee solo SQLite del hogar activo (`inventory_movements`, `inventory_items` activos y borrados lógicos, `products` incluidos borrados, `food_catalog`, `receipts` `CONFIRMED` + `receipt_lines` + `stores`, `households.timezone`). Sin migración Drizzle ni escrituras. Al abrir/volver a primer plano/refrescar con red se usa `ReceiptService.refreshCache` y se relee SQLite (nunca se pinta desde red); las escrituras locales de inventario notifican por `localChangeNotifier` para recalcular.
- **Navegación:** ruta `/stats`, accesible desde Ajustes («Estadísticas de desperdicio») y desde la cabecera de Inventario, manteniendo 4 pestañas. Selector de mes (como `/prices`), resumen de consumido/tirado (movimientos, cantidades por unidad, valor estimado y % de desperdicio), desglose por grupo en barras simples accesibles + texto, top 5 descartado y nota explícita de valor estimado con el último precio confirmado del propio hogar y de que lo no valorado se cuenta aparte. Estados vacío/carga/error/offline con reintento; textos es/en; sin librería de gráficos.
- **Backend modular:** `stats` no accede a repositorios ajenos. Puertos propios en `stats.service`: `WasteInventoryPort` (movimientos + metadatos de lote/producto/grupo, implementado por `InventoryWasteAdapter` en `inventory` usando sus repositorios y `CatalogService`) y `WastePricePort` (últimas observaciones aplicables por producto/unidad base y fecha, implementado por `PriceWasteAdapter` en `prices` usando `PriceObservationRepository`). `prices` sigue sin depender de `receipts`. Nueva regla ArchUnit para `stats`.

### Producción, documentación y presentación

- **EAS:** `eas.json` con `development` (sin cambios), `preview` (APK release interno, sin dev client, misma configuración que producción salvo URL de API de pruebas) y `production` (AAB, `versionCode` incremental/local de EAS, `EXPO_PUBLIC_API_URL` HTTPS obligatoria en el entorno del build). `app.json`/`package.json` pasan a versión `1.0.0`. `google-services.json` sigue fuera de git y se aporta a EAS como archivo/entorno. Si el APK release bloquea HTTP local para el smoke test, se usa un túnel HTTPS temporal o, solo en el perfil `preview`, la configuración mínima soportada verificada en documentación oficial; nunca se habilita cleartext en `production`.
- **README:** reescritura con propuesta de valor, capturas reales del emulador (claro y oscuro, sin datos personales) en `docs/screenshots/`, diagrama de arquitectura en Mermaid, arranque rápido en un comando, recorrido de la app en cinco minutos, variables de entorno, endpoints/Swagger, tests, decisiones técnicas, seguridad y privacidad, compilación de producción con EAS, atribuciones/licencias y limitaciones conocidas. Se valida clonando en una carpeta temporal limpia y siguiendo el README literalmente.
- **ADRs nuevos (cortos, en `docs/adr/`):** 0005 OCR local y solo texto al servidor; 0006 precios solo de tickets confirmados del hogar con cálculo offline-first y paridad backend; 0007 estadísticas de desperdicio offline-first con valor estimado; 0008 seguridad y ciclo de vida en producción (Boot 4.1, perfil `prod` fail-fast, rate limiting en memoria, recuperación por SMTP tras interfaz y builds EAS).
- **Licencias/atribuciones:** revisar en 9g la pantalla Licencias y README con las dependencias nuevas (Spring Mail es Apache 2.0 del propio Spring; Mailpit es solo herramienta de desarrollo, no se distribuye en la app; se añade mención si corresponde) manteniendo Figtree OFL, `rn-mlkit-ocr` MIT y Open Food Facts ODbL.

## Modelo de datos

### Backend (migración `V12__password_reset_tokens.sql`)

- **`password_reset_tokens`:** `id UUID PK` (servidor), `user_id UUID NOT NULL` FK a `users` en cascada, `token_hash VARCHAR(64) NOT NULL UNIQUE` (SHA-256 hex del token en claro, nunca el token), `expires_at TIMESTAMPTZ NOT NULL`, `used_at TIMESTAMPTZ NULL`, `created_at TIMESTAMPTZ NOT NULL`; índice `(user_id, expires_at)`. Sin tabla nueva para estadísticas: se leen movimientos/lotes/productos y observaciones existentes.

### App

- **Sin migración Drizzle.** Se reutilizan `app_settings` (clave `theme_mode`: `system|light|dark`) y las tablas ya existentes (`inventory_movements`, `inventory_items`, `products`, `food_catalog`, `receipts`, `receipt_lines`, `stores`, `households`). Nada nuevo que sincronizar.

## Contratos de API

Base `/api/v1`; los endpoints de hogar exigen sesión y membresía (hogar/recurso ajeno 404). Errores `ProblemDetail` con códigos es/en y documentación OpenAPI.

| Método | Ruta | Descripción |
|---|---|---|
| `POST` | `/auth/password/forgot` | Cuerpo `{ email }`. Valida formato; responde **siempre `202` vacío** exista o no la cuenta (sin enumeración). Si existe, crea token de un solo uso (30 min por defecto) e invoca a `PasswordResetSender`. Sujeto a rate limiting. |
| `POST` | `/auth/password/reset` | Cuerpo `{ token, newPassword }`. Política de contraseña 8–72; token válido, no usado y vigente. Consume el token, cambia la contraseña y revoca refresh tokens y otros tokens de recuperación; `204`. Token inválido/caducado/usado → `400` `error.invalid.password.reset` es/en. Sujeto a rate limiting. |
| `GET` | `/households/{hid}/stats/waste?from=YYYY-MM-DD&to=YYYY-MM-DD` | Estadísticas de desperdicio del periodo (ambos parámetros opcionales; por defecto mes natural actual del hogar; si falta uno, fechas inválidas, `from > to` o rango > 366 días → `400` `error.invalid.stats.range` es/en). Cualquier miembro; hogar ajeno 404. Devuelve un objeto como el siguiente. |

```json
{
  "from": "2026-12-01",
  "to": "2026-12-31",
  "consumedMovements": 12,
  "discardedMovements": 3,
  "byUnit": [
    { "unit": "G", "consumedQuantity": 1500.000, "discardedQuantity": 200.000 }
  ],
  "estimatedValue": {
    "consumed": 42.10,
    "discarded": 3.25,
    "wasteRate": 0.0717,
    "unpricedConsumedMovements": 1,
    "unpricedDiscardedMovements": 1
  },
  "byGroup": [
    {
      "group": "FRUTA",
      "consumedMovements": 4,
      "discardedMovements": 1,
      "consumedValue": 10.00,
      "discardedValue": 2.50
    }
  ],
  "topDiscarded": [
    {
      "productId": "uuid-o-null",
      "name": "Manzana-o-null",
      "group": "FRUTA",
      "unit": "KG",
      "discardedQuantity": 0.500,
      "estimatedValue": 1.50
    }
  ]
}
```

- `byUnit` solo incluye unidades con algún movimiento `CONSUME`/`DISCARD` en el periodo, en orden `G`, `KG`, `ML`, `L`, `UNIT`; cantidades a 3 decimales. `byGroup` solo incluye grupos con algún movimiento, en orden canónico `FRUTA`, `VERDURA`, `PROTEINA`, `CEREAL`, `LEGUMBRE`, `LACTEO`, `GRASA`, `PLATO_PREPARADO`, `OTROS`, `SIN_CLASIFICAR`; importes a 2 decimales (0.00 si no hay valor). `topDiscarded` hasta 5 filas, `estimatedValue` `null` si no hay precio aplicable. Periodo vacío → 200 con contadores 0, arrays vacíos, valores 0 y `wasteRate: null`.
- **Rate limiting transversal:** al superar cualquier regla → `429` `application/problem+json` con cabecera `Retry-After` (segundos enteros), `code: "error.rate.limit"` y mensaje localizado es/en. En perfiles de test existentes se eleva el límite o se desactiva; en `dev`/`prod` está activo por defecto.
- **Producción:** con perfil `prod`, `/v3/api-docs/**` y `/swagger-ui/**` no están disponibles (404) y actuator solo expone `health`.

## Tramos y orden de ejecución

### Tramo 9a — Backend: migración a Spring Boot 4.1 y perfil `prod` seguro (puerta de viabilidad)

- Verificar en documentación oficial/Maven Central la última 4.1.x (referencia del plan: 4.1.4) y las versiones compatibles de springdoc, MapStruct, JJWT, Firebase Admin, ArchUnit, Testcontainers y Spotless. Actualizar `pom.xml`, starters modulares de Boot 4, imports/APIs afectadas (Jackson 3 si aplica, Spring Security 7.1, tests) y `Dockerfile` si cambia el nombre/versión del artefacto.
- Añadir `application-prod.yml` y el validador de arranque fail-fast (JWT_SECRET, DB_PASSWORD, FCM, User-Agent de Open Food Facts, SMTP de recuperación) con mensajes claros; deshabilitar Swagger/OpenAPI y actuador no esencial en `prod`; revisar cabeceras/errores de producción.
- Tests nuevos: `prod` falla con secreto JWT de desarrollo/ausente/corto, contraseña de BD por defecto, FCM ausente, User-Agent de desarrollo y SMTP ausente; `prod` arranca con entorno válido y Swagger no responde; toda la suite existente en verde con Boot 4.1 (Spotless y ArchUnit incluidos).
- **Hecho cuando:** `mvn verify` pasa en Boot 4.1.x (sin tests eliminados para conseguirlo); `docker compose up --build` sigue funcionando en desarrollo; el perfil `prod` rechaza secretos de desarrollo y arranca con variables reales. Si una dependencia crítica bloquea el cambio, se documenta el bloqueo y se para antes de 9b.

### Implementación 9a (completada)

- **Migración Spring Boot 4.1:** `pom.xml` pasa a parent `4.1.4`, `spring-boot-starter-webmvc`, `spring-boot-starter-flyway`, `spring-boot-starter-webmvc-test` y `spring-boot-starter-security-test`; Testcontainers 2.0.5 con `testcontainers-junit-jupiter` y `testcontainers-postgresql`; springdoc `3.2.0` (compatible con Boot 4.1.x). Código y tests migrados a Jackson 3 (`tools.jackson.databind.*`, `JsonProcessingException` → `JacksonException`, `findValuesAsText` → `findValuesAsString`, `JsonMapper.builder().findAndAddModules()` en el test de deserialización) manteniendo las anotaciones `com.fasterxml.jackson.annotation`. Ajustados `UserDetailsServiceAutoConfiguration` (`org.springframework.boot.security.autoconfigure`) y `@AutoConfigureMockMvc` (`org.springframework.boot.webmvc.test.autoconfigure`). No se eliminó ningún test.
- **Perfil `prod` fail-fast:** `application-prod.yml` quita los valores de desarrollo de datasource/JWT/FCM/User-Agent de Open Food Facts, exige SMTP para recuperación de contraseña (`password-reset.mode=smtp`, `spring.mail.host`, `password-reset.from`, propiedades preparadas para 9b), desactiva springdoc (`/v3/api-docs`, `/swagger-ui/**`), expone solo `health` en actuator con detalles ocultos y evita mensajes/stacktrace internos en errores. `ProductionConfigValidator` (`common.config`, `@Profile("prod")`, `BeanFactoryPostProcessor`) valida antes de instanciar beans y falla con la lista completa de variables ausentes o de desarrollo (JWT_SECRET ausente/corto/de desarrollo, DB_URL/DB_PASSWORD ausentes o de desarrollo, FCM sin modo `firebase` o sin credenciales, User-Agent de OFF ausente/de desarrollo/con formato inválido, SMTP/reset incompletos).
- **Error 404 uniforme:** `GlobalExceptionHandler` mapea `NoResourceFoundException`/`NoHandlerFoundException` a `404` `ProblemDetail` `error.not.found` (antes el handler genérico los convertía en 500; necesario para que Swagger/actuator deshabilitados respondan 404).
- **Calidad y verificación:** backend con **190 tests** en `mvn verify` (180 previos + 10 nuevos: 7 unitarios de `ProductionConfigValidatorTest` y 3 de integración en `ProdProfileIntegrationTest`, con Postgres Testcontainers, clave RSA de prueba para Firebase y perfil `prod` activo); Spotless y ArchUnit en verde. `ProdProfileIntegrationTest` verifica arranque con secretos válidos, Swagger/OpenAPI 404, actuator solo `health` (info/env 404 con sesión), detalles de health ocultos y cabeceras de seguridad (`X-Content-Type-Options`, `X-Frame-Options`). Verificado `java -jar --spring.profiles.active=prod` sin variables: falla en el arranque con la lista de errores de configuración; `docker compose build backend` y `docker compose up -d --build` en desarrollo: health `UP` y `/v3/api-docs` 200. App sin cambios (460 tests en 43 suites); documentación afectada actualizada.

### Tramo 9b — Backend: rate limiting y recuperación de contraseña

- Implementar `RateLimitFilter` + configuración `security.rate-limit.*` con Caffeine, límites por ruta/IP/usuario autenticado, `Retry-After`, `ProblemDetail` 429 y textos es/en; integrarlo en `SecurityConfig` tras `JwtAuthenticationFilter`; proteger `/auth/*` y `/barcodes/**`.
- Migración `V12__password_reset_tokens.sql`, entidad/repositorio, `PasswordResetService`, DTOs `ForgotPasswordRequest`/`ResetPasswordRequest`, endpoints en `AuthController`, excepción `InvalidPasswordResetException` → 400 `error.invalid.password.reset`, `PasswordResetSender` + implementaciones SMTP/log/noop con `spring-boot-starter-mail`, configuración `password-reset.*` y Mailpit en `docker-compose.yml` (desarrollo). Actualizar `.env.example` con las variables nuevas (SMTP, modo de reset, límites si se quieren cambiar).
- Tests: rate limit 429 con `Retry-After` y textos es/en (login/register/forgot/reset/refresh/barcodes, claves independientes, desactivado en tests generales), recuperación (202 genérico exista o no, token hash en BD, caducidad, un solo uso, revoca refresh tokens y tokens previos, política de contraseña, errores 400, envío por sender fake/SMTP de test), `mvn verify` verde. Documentar el nuevo contrato en `docs/05-api.md` y el modelo en `docs/03-modelo-datos.md`.
- **Hecho cuando:** `mvn verify` verde; por Swagger/Docker local el flujo `forgot` → correo en Mailpit → `reset` cambia la contraseña y revoca sesiones; repetir `login`/`forgot` en bucle devuelve 429 con `Retry-After`; el perfil `prod` exige SMTP.

### Tramo 9c — App: recuperación de contraseña, borrado de cuenta y preferencia de tema

- Cliente API de auth: `forgotPassword(email)` y `resetPassword(token, newPassword)`; validaciones es/en (email, contraseña 8–72, confirmación) y manejo de 400/429/sin red.
- Pantallas `/forgot-password` (enlace desde Login, confirmación genérica tras 202) y `/reset-password` (token por deep link `onionseer://reset-password?token=...` y parámetro de ruta; nueva contraseña + confirmación; éxito con vuelta a login; token inválido/caducado). Verificar apertura en frío y en caliente desde `adb`/Mailpit.
- Ajustes → «Eliminar cuenta» con confirmación destructiva, aviso de irreversibilidad y requisitos (transferir administración/salir de hogares), llamada a `DELETE /users/me`, mensaje localizado en 409/errores, limpieza completa de tokens/SQLite/FCM/sesión y vuelta a login; sin red se deshabilita con explicación.
- Preferencia de apariencia `Sistema / Claro / Oscuro` persistida en `app_settings` (`theme_mode`) y aplicada en `Layout`/`StatusBar`/splash; por defecto `system`; cambio inmediato y persistente tras reinicio; textos es/en; accesibilidad de los nuevos controles.
- Tests de API/validación/UI (forgot/reset, deep link, códigos de error, borrado 204/409/offline, tema en las tres opciones y persistencia) y ajustes de mocks/snapshots existentes.
- **Hecho cuando:** `npm run lint`, `npx tsc --noEmit` y `npm test` verdes con Node 22; en emulador se completa el flujo real contra el backend + Mailpit abriendo el enlace, se borra una cuenta de prueba con limpieza local y la preferencia de tema sobrevive a un reinicio.

### Tramo 9d — Backend: módulo `stats` y estadísticas de desperdicio

- Implementar `WasteStatsCalculator` puro (reglas de cantidades, grupos, valor estimado, `HALF_UP`, `wasteRate`, `topDiscarded`, orden canónico y vacíos), DTOs, `WasteStatsService` (validación de rango/fechas/366 días, pertenencia al hogar), `WasteController` con `GET /households/{hid}/stats/waste` y `@Schema`; excepción `InvalidStatsRangeException` → 400 `error.invalid.stats.range` es/en.
- Puertos y adaptadores: `WasteInventoryPort`/`InventoryWasteAdapter` en `inventory` (movimientos `CONSUME`/`DISCARD` en rango, lotes/productos incluidos borrados lógicos, grupo catálogo → producto → `SIN_CLASIFICAR`, platos → `PLATO_PREPARADO`) y `WastePricePort`/`PriceWasteAdapter` en `prices` (última observación `observed_on <= to` por producto y unidad base, desempate `receiptLineId`); consultas de repositorio necesarias e índices existentes; regla ArchUnit de aislamiento de `stats`.
- Tests unitarios del calculador (unidades y conversiones, precio último por fecha y desempate, `HALF_UP` a 2 y 4 decimales, grupos, platos, `SIN_CLASIFICAR`, sin precio, rango/periodo vacío, top 5 y orden) e integración (movimientos reales por API, tickets confirmados en dos tiendas/unidades, borrado lógico de producto/lote conserva datos, borradores no valoran, hogar ajeno 404, rango inválido 400 es/en, mes por zona horaria y límite de 366 días).
- **Hecho cuando:** `mvn verify` verde; por Swagger el desperdicio de un mes cuadra con consumos/descartes reales y el valor estimado usa solo precios de tickets confirmados del hogar; fixtures y resultados compartidos con la app en 9e.

### Tramo 9e — App: dominio de desperdicio, lectura local y paridad

- `features/stats/domain`: tipos, calendario de periodo/mes por zona horaria del hogar, cálculo puro con las mismas reglas que `WasteStatsCalculator` (cantidades en milésimas, precios escalados, `BigInt`/`HALF_UP`, grupos, `topDiscarded` y vacíos) reutilizando las funciones puras de normalización/observaciones de `features/prices/domain`.
- `features/stats/data/statsLocalRepository.ts`: lectura Drizzle/SQLite de solo lectura del hogar activo (movimientos `CONSUME`/`DISCARD`, lotes incluidos borrados lógicos, productos incluidos borrados, `food_catalog`, tickets `CONFIRMED` + líneas + tiendas para observaciones locales, zona horaria del hogar); sin escrituras ni migración Drizzle. Registrar el repositorio en `services.ts`.
- Tests de dominio/paridad con los mismos casos/fixtures que el backend (mes, zona horaria, año bisiesto, unidades, precios, grupos, platos, borrados, sin precio, vacíos) y tests de repositorio con SQLite real de test (`test-utils/testSqlite.ts`, `node:sqlite` de Node 22): solo hogar activo, solo `CONSUME`/`DISCARD`, tickets no confirmados excluidos, productos/lotes borrados incluidos, corte `observed_on <= to`, cambio de datos al consumir/descartar.
- **Hecho cuando:** `npm run lint`, `npx tsc --noEmit` y `npm test` verdes con Node 22; los resultados locales coinciden con el backend en los casos compartidos, sin migración Drizzle ni cambios nativos.

### Tramo 9f — App: pantalla de estadísticas, pulido y puerta de revisión visual

- Ruta `/stats` y pantalla en `features/stats/ui/StatsScreen.tsx` con hook de datos: selector de mes, resumen de consumido/tirado (contadores, cantidades por unidad, valor estimado consumido/tirado y % de desperdicio), desglose por grupo en barras simples con resumen textual accesible, top 5 descartado (nombre localizado o «Plato preparado» si es nulo), nota de valor estimado y de movimientos sin precio; estados vacío/carga/error/offline/reintento; refresco con `ReceiptService.refreshCache` + relectura SQLite y suscripción a `localChangeNotifier`; accesos desde Ajustes y cabecera de Inventario manteniendo 4 pestañas; textos es/en y formato de números/fechas.
- Tests de UI de `/stats` (resumen, mes, vacío, offline, error, grupos, top, accesibilidad, navegación y refresco) y actualización de mocks de navegación/servicios.
- Auditoría de pulido en toda la app:
  - **Modo oscuro:** revisar todas las pantallas, navegación, Paper, cámara/escáner, modales, snackbars y estados; eliminar colores literales que rompan el tema; test de contraste WCAG AA de los pares de tokens de texto/fondo y badges en claro y oscuro (si algún par no llega, ajustar el token y `docs/10-estilo-visual.md`).
  - **Estados:** recorrer cada pantalla y completar estados vacío/carga/error/offline/reintento donde falten, con componentes de `StateViews`, textos localizados y `testID`; revisar que los errores de sync/confirmación sigan visibles y reintentables.
  - **Accesibilidad:** etiquetas y roles de TalkBack en botones de icono, campos, pestañas, píldoras, checks, gráficos y listas; `accessibilityLiveRegion`/rol de alerta en errores y avisos; objetivos táctiles de 48 dp; información nunca solo por color; escalado de fuente hasta 200 % sin truncar títulos, botones ni filas; orden de foco razonable; revisar `allowFontScaling` y alturas fijas. Añadir tests de etiquetas/roles y de escalado donde sea viable y documentar la checklist manual.
- **Hecho cuando:** `npm run lint`, `npx tsc --noEmit` y `npm test` verdes con Node 22; en emulador `/stats` muestra datos coherentes con el backend en claro y oscuro, modo avión y tras consumir/descartar; checklist de accesibilidad, contraste, estados y escalado de fuente revisada con TalkBack y fuente al 200 %; capturas entregadas y revisión visual aprobada por el usuario.

#### Puerta de revisión visual (obligatoria entre 9f y 9g)

- Con la app en el emulador `Medium_Phone_API_37.0` (development build actual y backend local con datos de prueba sin datos personales), capturar con `adb` todas las pantallas y estados principales, en **claro y oscuro**:
  - Auth: login, registro, recuperar contraseña, nueva contraseña (token válido y aviso de error).
  - Hogares: selección/alta de hogar, invitación y miembros si tienen pantalla propia.
  - Inventario: las tres ubicaciones, estados vacío y con datos, detalle/acciones de lote, alta/edición de lote, productos, escáner (permiso y vista de cámara) y estados offline/error/sync rechazado.
  - Compra: lista pendiente, comprado/historial, alta manual y sugerencias de dieta si aplica.
  - Dieta: panel semanal, grupos, detalle de alimentos, avisos y sugerencias.
  - Tickets: lista, captura/escaneo, revisión con errores de validación y estados pendiente/confirmado/error.
  - Precios: `/prices` con gasto y buscador, `/prices/[productId]` con comparador e historial, estados vacío/offline.
  - Estadísticas: `/stats` con resumen, grupos, top descartado, mes distinto, estados vacío/offline.
  - Ajustes: principal, apariencia (claro/oscuro/sistema), notificaciones, licencias, eliminar cuenta (confirmación), estados de error.
  - Transversales: una muestra representativa de estados carga, vacío, error con reintento y banda offline; fuente grande al 200 % en dos o tres pantallas clave.
- Guardar las capturas de revisión en una carpeta temporal/local fuera de git (o en `docs/screenshots/` solo si el usuario aprueba publicarlas; sin CIF, correos, direcciones ni importes reales). Entregarlas al usuario con una lista de rutas/estados y esperar su feedback.
- Aplicar los cambios visuales/funcionales que pida el usuario, mantener tests/calidad en verde y volver a capturar las pantallas afectadas. No iniciar 9g hasta tener el OK explícito.
- **Hecho cuando:** el usuario ha revisado las capturas de todas las pantallas y dado el visto bueno (o se han aplicado y revalidado los ajustes).

### Tramo 9g — Build de producción EAS, README, ADRs, verificación manual y cierre `v1.0`

- Configurar versión `1.0.0`, perfiles EAS `preview` (APK release interno) y `production` (AAB con `versionCode` y URL HTTPS de producción por entorno), documentar secretos/archivo `google-services.json` y compilar en EAS (reservando la cuota; el development build actual no se toca). Instalar el APK `preview` en `Medium_Phone_API_37.0` y verificar sin dev client/menús de desarrollo: arranque, icono/splash/fuente, login/offline, tema, permisos (CÁMARA sí, `RECORD_AUDIO` no), tamaño del APK/AAB y tamaño real de las librerías OCR `.so` por ABI (deuda de 7a). Verificar que `production` usa HTTPS y no habilita cleartext.
- Revisar README completo con las capturas aprobadas en la puerta de revisión visual (claro/oscuro, sin datos personales) en `docs/screenshots/`, diagrama Mermaid, arranque rápido con `docker compose up --build`, tabla de variables de entorno, recorrido de cinco minutos, tests, producción EAS, seguridad/privacidad, atribuciones/licencias y limitaciones. Probar el README clonando en una carpeta temporal limpia y levantando desde cero (sin `.env` ni `google-services.json` locales).
- Escribir ADRs 0005–0008 y actualizar `docs/01-producto.md`, `02-arquitectura.md`, `03-modelo-datos.md`, `05-api.md`, `06-calidad.md`, `07-fases.md`, `10-estilo-visual.md`, `AGENTS.md`, `.env.example`, `README.md` y este documento con implementación, contadores reales y verificación.
- Verificación manual de cierre en `Medium_Phone_API_37.0` con backend Docker en perfil de desarrollo y `prod` cuando aplique: recuperación de contraseña por Mailpit + deep link, borrado de cuenta de prueba, 429 de rate limiting, estadísticas de desperdicio con consumos/descartes y precios confirmados (claro/oscuro/offline/reinicio), preferencia de tema, TalkBack y fuente 200 %, APK `preview` instalado; AAB `production` generado y firmado por EAS; perfil `prod` arrancando solo con secretos reales y sin Swagger. Registrar IDs de build y tamaños.
- **Hecho cuando:** backend y app en verde con Node 22 (`mvn verify`; `npm run lint`, `npx tsc --noEmit`, `npm test`), CI en verde, build de producción EAS generado y smoke test registrado, README validado desde clon limpio, documentación y ADRs actualizados. Proponer commits Conventional Commits y etiqueta **`v1.0`**.

## Verificación manual de cierre (checklist)

1. **README desde cero:** copiar el repo en carpeta temporal limpia, seguir el README literalmente en PowerShell, levantar backend + PostgreSQL + Mailpit con `docker compose up --build` y comprobar Swagger/health; entender el proyecto y localizar arquitectura, tests, variables y producción en menos de cinco minutos.
2. **Seguridad:** en `prod` sin variables falla con mensajes claros; con variables reales arranca sin Swagger; en desarrollo repetir `login`/`forgot` produce `429` con `Retry-After` y mensaje es/en; recuperación con Mailpit cambia la contraseña, invalida sesiones previas y el enlace no se reutiliza; borrar cuenta desde la app limpia tokens/SQLite y un 409 por último admin se muestra sin borrar datos.
3. **Estadísticas:** escenario con un producto comprado en ticket confirmado, consumido en parte y descartado en parte (y otro movimiento sin precio): `/stats` y `GET /stats/waste` coinciden en cantidades por unidad, valor estimado, `wasteRate`, grupos y top; cambiar de mes; modo avión y reinicio; consumir/descartar actualiza en local; borrar lógicamente un producto conserva el histórico.
4. **Experiencia:** recorrer Inventario, Compra, Dieta, Ajustes, Tickets, Precios, Estadísticas y Licencias en claro y oscuro con TalkBack y fuente al 200 %; comprobar estados vacío/carga/error/offline; sin textos cortados ni acciones inaccesibles (previamente validado con el usuario en la puerta de revisión visual de 9f, con capturas de todas las pantallas).
5. **Producción:** APK `preview` release instalado en emulador (sin dev menu) con smoke funcional; AAB `production` generado y firmado por EAS con URL HTTPS; tamaños de APK/AAB y OCR medidos y documentados.

## Riesgos y mitigaciones

- **Migración Boot 4.1/Jackson 3/springdoc/Firebase:** mayor riesgo técnico de la fase; aislado en 9a con puerta de salida y verificación de versiones oficiales antes de tocar código. Si springdoc o Firebase bloquean, se reporta y se decide antes de continuar.
- **Rate limiting en memoria:** suficiente para una única instancia; se documenta la limitación y la configuración para proxy (`trust-forwarded-for` desactivado por defecto). No se usa para autorización, solo como protección de fuerza bruta/abuso.
- **Correo en producción:** requiere credenciales SMTP externas; se prueba en local con Mailpit y sender fake; el arranque `prod` falla claro si falta. El flujo es genérico y no filtra existencia de cuentas.
- **Estadísticas sin precio:** muchos productos no tendrán ticket confirmado; se muestran cantidades siempre, se cuenta lo no valorado aparte y la UI explica que el valor es estimado. La paridad Java/TS se protege con fixtures compartidos.
- **Cuota y credenciales de EAS:** 9g reserva como máximo los builds `preview` y `production`; el desarrollo usa el build actual. Si faltan credenciales de firma/URL de producción, se deja todo preparado y se pide al usuario en ese tramo antes de cerrar la fase.
- **HTTP en build release para smoke local:** si Android bloquea HTTP en release, se usa túnel HTTPS temporal o ajuste solo del perfil `preview`; `production` siempre HTTPS.

## Criterio de «hecho» de la Fase 9

- Backend en Spring Boot 4.1 con `mvn verify` verde (Spotless y ArchUnit incluidos), perfil `prod` fail-fast, rate limiting activo en `/auth/*` y `/barcodes/**`, recuperación de contraseña operativa y estadísticas de desperdicio con paridad.
- App con `npm run lint`, `npx tsc --noEmit` y `npm test` verdes en Node 22, recuperación de contraseña con deep link, borrado de cuenta, tema explícito, auditoría de accesibilidad/estados/modo oscuro, estadísticas `/stats` offline-first, capturas de todas las pantallas revisadas y aprobadas por el usuario, y build de producción EAS (`preview` APK + `production` AAB) verificado.
- README profesional con capturas y diagrama validado desde un clon limpio, ADRs 0005–0008, documentación y `AGENTS.md` actualizados, verificación manual registrada, commits Conventional Commits y etiqueta **`v1.0`**.
- **Hecho cuando:** una persona externa puede clonar el repo, levantarlo siguiendo el README y entender el proyecto en cinco minutos.
