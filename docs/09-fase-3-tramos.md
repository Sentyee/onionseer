# Fase 3 — Caducidad inteligente y notificaciones (plan por tramos)

> Documento de orientación para las sesiones que trabajen en la Fase 3. Resume alcance, decisiones cerradas y criterios de cada tramo. El criterio de "hecho" de la fase está en `docs/07-fases.md`; las reglas de cálculo, en `docs/04-caducidad.md`.
>
> **Estado:** tramos **3a**, **3b** y **3c** completados. 3c incluye migración `V7__notification_preferences_and_log.sql`, endpoints de tokens FCM y preferencias, `PushSender` (`FirebasePushSender`/`NoopPushSender`), job programado con zona horaria del hogar y deduplicación en `notification_log`, pantalla de preferencias, ciclo de registro/baja del token FCM y handler de primer plano en la app. El development build nuevo de EAS (`310ab22e-cacd-48a0-881c-8e9178aa0aa4`) arranca en el emulador y se verificó el permiso (concedido/denegado), las preferencias, y la prueba manual de 3b (sugerencia editable de alimento, mover calabaza al congelador con recálculo ignorando la fecha impresa, abrir y descongelar). La entrega real por FCM quedó verificada después con Firebase (`onionseer-5e000`): `google-services.json` y secreto de fichero `GOOGLE_SERVICES_JSON` en EAS, development build `0cbc822c-ae04-4183-bc7e-0e2e91d514e9`, token FCM registrado y notificaciones `EXPIRING`/`DAILY_SUMMARY` recibidas en el emulador; `FIREBASE_CREDENTIALS_PATH` sigue como alternativa al trío `FIREBASE_*`. El aviso FCM silencioso de sync se descartó y `docs/02-arquitectura.md` refleja el pull explícito.

## Estado y decisión de tramos

La Fase 3 se separa en **tres tramos** (3a, 3b y 3c) porque es más grande que 2c+2d juntos y porque solo el último añade librerías nativas y credenciales FCM (rebuild de EAS y verificación en emulador). Los dos primeros no añaden nativas: se prueban en el emulador con el development build actual.

| Tramo | Contenido | Nativas / EAS | Criterio corto |
|---|---|---|---|
| **3a** | Catálogo semilla + reglas de vida útil (backend + caché SQLite en la app) | No | Endpoints y seed probados; reglas disponibles offline en SQLite |
| **3b** | Motor de caducidad TS puro + acciones abrir/descongelar/mover + UI | No | Mover calabaza al congelador recalcula su fecha; tests exhaustivos |
| **3c** | Preferencias, tokens de dispositivo, job diario y envío FCM | Sí (nuevo dev build) | La notificación de caducidad llega a todos los miembros que tengan token y respeta preferencias |

No adelantar trabajo de un tramo posterior. Cada tramo termina con tests en verde, lint/`tsc` limpios y algo verificable en el emulador; el commit y la etiqueta de la fase se proponen al cerrar 3c.

## Alcance de la Fase 3

**Entra:**
- Catálogo global inicial de ~200 alimentos (es/en, grupo, unidad por defecto) y reglas de vida útil por alimento o grupo, ubicación y estado.
- Cálculo de caducidad en TypeScript puro con tests exhaustivos; estados `OPENED` y `THAWED`; platos preparados con regla de grupo `PLATO_PREPARADO`.
- Acciones de lote `move` (recalcula según destino), `open` y `thaw` en dominio y UI; alta/edición con cálculo automático y override manual; selección de alimento del catálogo en productos para poder aplicar reglas.
- Avisos de caducidad en la UI y textos de seguridad alimentaria.
- Backend: tokens FCM, preferencias de notificación, job diario (alertas de caducidad próximas + resumen diario opcional) y envío por FCM tras una interfaz propia.
- App: permiso y registro de token FCM, baja al cerrar sesión, pantalla de preferencias por hogar y recepción de notificaciones.

**No entra (se queda para su fase):**
- `consume`/`discard` en la UI y lista de la compra automática: Fase 4 (los endpoints REST ya existen; el motor de sync ya admite movimientos `CONSUME`/`DISCARD`).
- Cocinar desde recetas: Fase 6. Los platos preparados se siguen creando a mano y su caducidad usa la regla del grupo `PLATO_PREPARADO`.
- Estadísticas de desperdicio: Fase 9.
- **Recuperación de contraseña:** estaba anotada como diferida a Fase 3 en `AGENTS.md`, pero el plan de la fase nunca la incluyó y exige un proveedor de email que no está en el stack. Se difiere a Fase 9/seguridad; no bloquea el MVP.
- **Aviso FCM silencioso tras cada cambio para provocar pull en los demás móviles:** `docs/02-arquitectura.md` lo describe, pero la sincronización ya funciona con pull al abrir/primer plano/red/manual. Se evaluará en 3c solo si la documentación oficial de Expo SDK 58 y Android garantiza ejecutar código en segundo plano de forma fiable; si no, se pospone y se actualiza `docs/02-arquitectura.md`. No es criterio de "hecho" de la Fase 3.

## Decisiones de caducidad (contrato para 3a/3b)

Estas decisiones completan `docs/04-caducidad.md` y fijan la frontera entre dominio, servidor y UI.

### Datos y fechas
- `purchased_on`, `printed_expiry`, `expires_on` son fechas sin hora (`YYYY-MM-DD`).
- `location_since`, `opened_at` y `thawed_at` son instantes UTC. Para sumar días se convierten a fecha local usando la **zona horaria del hogar** (`households.timezone`), no UTC ni la zona del dispositivo; todos los miembros y el job del servidor calculan el mismo "hoy". La app ya cachea la zona del hogar.
- La aritmética de fechas es por días naturales sobre `YYYY-MM-DD` (sin horas); los tests cubren fin de año, bisiesto y cambio de hora, y que el resultado no dependa de la zona del dispositivo.
- Se añaden a `inventory_items` las columnas opcionales `opened_at` y `thawed_at` (instantes UTC, `NULL` si no se ha abierto/descongelado) en backend y SQLite local, y se incluyen en el DTO de lote y en el contrato de sync. Son aditivas: filas y clientes anteriores pueden tenerlas `NULL`.
- `open` fija `opened_at = ahora`; `thaw` fija `thawed_at = ahora`. En REST las acciones usan la hora del servidor; en la app offline se fija la hora local y se envía en el upsert del lote. El servidor no recalcula reglas, solo guarda y valida cordura (instantes válidos y fechas razonables). Para no romper filas antiguas (2c permitía marcar `OPENED`/`THAWED` a mano sin fecha), las columnas son opcionales y **no se rellenan inventando fechas** en la migración: si un lote abre/descongela sin timestamp, el cálculo devuelve "sin fecha calculable" y pide fecha manual, conservando la fecha existente hasta que el usuario la edite o cambie ubicación/estado.

### Reglas de vida útil
- Tabla `shelf_life_rules`: `food_id` **o** `food_group` (exactamente uno), `location` (`PANTRY|FRIDGE|FREEZER`, `NULL` solo para reglas `THAWED`), `state` (`SEALED|OPENED|THAWED`), `days > 0`, notas opcionales es/en. No puede haber dos reglas para el mismo ámbito/ubicación/estado.
- Búsqueda: primero regla del **alimento** (`food_catalog.id` del producto), si no existe se usa la del **grupo** (`food_group`). Dentro de cada nivel se exige la combinación exacta de ubicación y estado; para `THAWED` la ubicación es irrelevante (`location IS NULL`).
- El seed de 3a incluye reglas de grupo de respaldo para los grupos existentes y combinaciones de uso habitual (`SEALED`/`OPENED` en las tres ubicaciones y `THAWED`), además de reglas específicas como Calabaza. Un producto personalizado sin `catalog_food_id` no tiene grupo y puede quedarse sin regla.
- **Regla ausente:** nunca se inventa ni se usa un valor por defecto. El cálculo devuelve "sin fecha calculable" y la UI avisa y pide al usuario que introduzca la fecha; el usuario puede dejarla vacía si no la sabe. Si hay `printed_expiry`, la UI puede mostrarla como referencia, pero no se da por calculada sin regla cuando se necesita.
- Los productos deben poder enlazarse a un alimento del catálogo (`catalog_food_id`) desde la app para que las reglas por alimento/grupo funcionen. El catálogo se cachea en SQLite y la búsqueda funciona offline. Al escribir el nombre del producto se sugiere automáticamente el alimento más probable (p. ej. “Leche Pascual desnatada” → `Leche`), pero el vínculo es editable: se puede cambiar por otro alimento o dejar sin catálogo, y una elección manual del usuario no se sobrescribe al seguir escribiendo. Ver “Selección de alimento y sugerencia” en 3b.

### Cálculo por situación

| Situación | Fecha y origen |
|---|---|
| `SEALED` en `PANTRY`/`FRIDGE`, con `printed_expiry` | `printed_expiry` (`PRINTED`) |
| `SEALED` en `PANTRY`/`FRIDGE`, sin fecha impresa | fecha de compra (`purchased_on` o, si falta, día de alta) + regla `(alimento/grupo, ubicación, SEALED)` (`RULE`) |
| `OPENED` en `PANTRY`/`FRIDGE` | menor entre `printed_expiry` (si existe) y `fecha(opened_at) + regla (alimento/grupo, ubicación, OPENED)`; `PRINTED` si gana la impresa (empate incluido), `RULE` si gana la regla; sin regla → pedir fecha |
| En `FREEZER` (`SEALED` u `OPENED`) | `fecha(location_since) + regla (alimento/grupo, FREEZER, estado)`; **ignora** `printed_expiry` (`RULE`). Congelar reinicia la vida útil desde el día que se congela |
| `THAWED` | `fecha(thawed_at) + regla (alimento/grupo, THAWED)` (1-2 días; `RULE`); manda sobre la ubicación mientras el estado sea `THAWED` y no se recalcula al moverlo a Nevera/Despensa; **no recongelar sin cocinar** (aviso, no bloqueo) |
| Plato preparado (`PREPARED_DISH`) | grupo `PLATO_PREPARADO`; la fecha base es la de creación/ubicación actual (`location_since`) o la congelación/descongelación según el estado |
| Editado a mano | `expiresOn` fijado por el usuario con origen `USER`; se conserva hasta que cambie ubicación o estado (`move`, `open`, `thaw`), que recalculan y lo sustituyen |

- **Alta:** si el usuario no toca la fecha, se calcula según la tabla; si la toca, se guarda `USER`. Sin regla ni fecha impresa, queda vacía con aviso.
- **Edición:** si el usuario modifica la fecha se guarda `USER`; si no la toca y el origen era `PRINTED`/`RULE`, se recalcula con los campos editados (producto/fechas/estado); si era `USER`, se mantiene. La edición no cambia ubicación (para eso está `move`).
- **Mover:** siempre actualiza `location_since` y recalcula salvo estado `THAWED` (manda la regla de descongelado). Mover a `FREEZER` reinicia la caducidad desde la fecha de congelación e ignora la fecha impresa; un `THAWED` movido al congelador conserva la fecha de descongelado y muestra el aviso de no recongelar.
- **Abrir:** solo desde `SEALED`; estado `OPENED`, fija `opened_at` y recalcula. Solo se ofrece en Despensa/Nevera (no tiene sentido abrir en el congelador; el dominio lo trata de forma determinista si llega por sync).
- **Descongelar:** solo desde `FREEZER` y si no está ya `THAWED`; estado `THAWED`, fija `thawed_at`, no cambia la ubicación y fija la fecha con la regla de descongelado. Después la UI invita a moverlo a Nevera y muestra "consumir en 1-2 días, no recongelar sin cocinar".
- **Seguridad alimentaria:** la UI muestra que las duraciones son estimaciones y que hay que comprobar aspecto y olor, especialmente en platos preparados, abiertos o descongelados.

### Servidor y sync
- El servidor sigue sin aplicar reglas ni recalcular fechas: guarda `expires_on`/`expiry_source`/`opened_at`/`thawed_at` y valida cordura (rango 2000..hoy+50 años, `expires_on >= purchased_on`, pares `expires_on`/`expiry_source`, timestamps válidos).
- `open`/`thaw` por REST fijan su timestamp con `DatabaseClock`; `PUT /items/{id}` y `sync/push` aceptan los campos nuevos (aditivos) y `sync/pull` los devuelve. El movimiento `OPEN`/`THAW` viaja como evento nuevo del cliente en sync, igual que `ADD`/`ADJUST`/`MOVE`.
- El cálculo es determinista y testeable sin red; el servidor nunca necesita las reglas para atender peticiones.

## Tramo 3a — Catálogo y reglas de vida útil

### Backend
- Migración Flyway para `shelf_life_rules` y seed inicial (~200 alimentos con UUID estables, nombres es/en, grupo y unidad por defecto; reglas específicas y de grupo). El seed vive en migraciones/recursos versionados, no en código de arranque; `food_catalog` ya existe vacía desde V4.
- `CatalogService`/controlador: `GET /catalog/foods?q=` (listado/autocompletado; tamaño pequeño, sin paginación; requiere usuario autenticado) y `GET /catalog/shelf-life-rules?since=` (reglas nuevas/actualizadas desde un instante; sin `since` devuelve todas). DTOs con `updatedAt`; respuesta estable para caché/idempotencia.
- Tests: validación del seed (nombres no vacíos, grupos/unidades válidos, reglas con ámbito válido, sin duplicados, días positivos, cobertura de `PLATO_PREPARADO` y reglas de ejemplo de Calabaza), endpoints y validación de `since`. ArchUnit: inventario no toca repositorios de catálogo.

### App
- Migración Drizzle nueva (típicamente `0002`) con tablas locales `food_catalog` y `shelf_life_rules` (solo lectura en la app) y metadatos de última sincronización del catálogo.
- Repositorio local de catálogo/reglas y sincronización al iniciar sesión, entrar en hogar o recuperar red (servicio aparte del sync por hogar: el catálogo es global y no viaja en pull/push de hogar). Upsert idempotente por UUID; se toleran respuestas repetidas.
- Tests con API falsa: primera descarga, incremental posterior, caché disponible sin red y búsqueda local. Sin cambios de UI obligatorios ni librerías nativas.

**Hecho cuando:** `mvn verify` y tests de la app en verde; los endpoints devuelven el catálogo y las reglas; la app guarda catálogo/reglas en SQLite y puede consultar la regla de Calabaza sin red; lint y `tsc` limpios.

## Tramo 3b — Motor de caducidad y acciones de lote

### Dominio y datos
- Módulo puro en `features/inventory/domain` (p. ej. `expiry/`): tipos de regla, búsqueda alimento→grupo, función de cálculo con fecha de referencia/zona del hogar inyectada, resultado `{expiresOn, expirySource}` o `missingRule`, y tests exhaustivos de todas las filas de la tabla anterior, regla ausente, prioridad impresa/regla, `USER`, platos preparados, zona horaria y límites.
- Migración Flyway y migración Drizzle siguiente (`0003` si 3a usa `0002`): `opened_at` y `thawed_at` opcionales en `inventory_items`; mapeadores del dominio, DTOs (`UpsertItemRequest`/respuesta), mappers y contrato de sync actualizados (aditivo). `open`/`thaw` REST fijan el timestamp; tests de integración de sync y REST incluyen los campos.
- Casos de uso: `createItem`/`updateItem` calculan o conservan fecha/origen con regla/`USER`; `moveItem` recalcula; nuevos `openItem` y `thawItem` con sus movimientos `OPEN`/`THAW`, validación de estado/ubicación y transacción SQLite (borrador local + `PENDING_UPSERT` + `local_revision++`, notificador de sync).
- Producto: `ProductInput` y creación rápida aceptan `catalogFoodId` opcional; los casos de uso guardan el enlace y el sync ya envía `catalogFoodId`.

### Selección de alimento y sugerencia

- **Sugerencia al escribir el nombre:** mientras se escribe el nombre de un producto (en Productos o en la creación rápida desde un lote), la app busca en el catálogo cacheado `name_es` y `name_en` normalizando mayúsculas, acentos y tokens (sin red). Si encuentra una coincidencia clara, rellena el campo “Alimento del catálogo” con esa sugerencia marcada como automática; si no hay coincidencia clara, lo deja vacío y no inventa.
- **Siempre editable:** la sugerencia se puede cambiar buscando otro alimento o quitándola (“sin catálogo / producto personalizado”). La sugerencia solo es un valor inicial del formulario; el usuario decide antes de guardar.
- **No pisar la elección del usuario:** mientras el campo siga en modo automático, cambiar el nombre recalcula la sugerencia. En cuanto el usuario elige un alimento a mano o lo borra, esa edición queda bloqueada y la app no vuelve a sobrescribirla aunque siga escribiendo el nombre. Al editar un producto que ya tiene `catalog_food_id`, no se cambia automáticamente (solo se sugiere si el vínculo está vacío y el usuario no ha elegido nada manualmente).
- **Búsqueda manual:** el selector/autocompletado permite filtrar el catálogo es/en y elegir explícitamente otro alimento. Si el catálogo aún no se ha sincronizado o está vacío, no hay sugerencia ni error: se comporta como producto personalizado y se pedirá fecha manual.
- **Aciertos y errores del heurístico:** p. ej. “Leche Pascual desnatada” sugiere `Leche`, “Calabaza de mi huerto” sugiere `Calabaza`; si una marca o palabra genérica provoca una sugerencia equivocada, el usuario la cambia o la quita. Los tests fijan estos casos, el de nombre sin coincidencia, el de usuario que cambia la sugerencia y el de usuario que la borra.

### UI
- Selector/autocompletado de alimento del catálogo (búsqueda por nombre es/en sobre SQLite) en alta/edición de producto y en la creación rápida desde el lote, con la sugerencia automática editable descrita arriba; opción de dejarlo sin catálogo (producto personalizado). En el formulario se ve si el vínculo es sugerido o elegido manualmente para que no parezca un dato oculto.
- Formulario de lote: muestra la fecha calculada y su origen (`printed`/`rule`/`user`), permite edición manual, avisa si no hay regla y aplica las fechas al cambiar producto/fechas/ubicación/estado; textos es/en con paridad de claves.
- Acciones en detalle/edición: **Abrir** (solo `SEALED`, no en congelador), **Descongelar** (solo en congelador y no `THAWED`), **Mover** (ya existe, ahora recalcula), con avisos de descongelado y seguridad alimentaria. `consume`/`discard` siguen fuera de la UI.
- Marca visual básica de caducidad (`caduca en N días`/`caducado`) en la lista y el detalle, sin lógica duplicada en componentes (todo sale del dominio).
- Sin librerías nativas nuevas: se verifica en el emulador con el development build actual.

**Hecho cuando:** al escribir “Leche Pascual desnatada” la app sugiere `Leche` y se puede cambiar o quitar sin que se vuelva a pisar; mover Calabaza (producto enlazado al alimento Calabaza, `SEALED` en Despensa) al congelador cambia `expires_on` a la fecha de congelación + regla de congelador (ignorando la fecha impresa) y se ve en la app y en el servidor; abrir y descongelar aplican sus reglas; plato preparado usa `PLATO_PREPARADO`; sin regla no se inventa fecha; `mvn verify`, lint, `tsc` y tests Jest en verde; prueba manual en emulador.

## Tramo 3c — Notificaciones, preferencias y FCM

### Backend
- Migración Flyway con `notification_preferences` (`user_id` + `household_id` como clave, `days_before_default` por defecto 3, `daily_summary` por defecto `false`, `summary_time` por defecto `09:00`) y `notification_log` (por usuario destinatario, hogar, `item_id` nullable para resumen, `kind` `EXPIRING|DAILY_SUMMARY`, `sent_on` en fecha local del hogar y marca de creación; unicidad por usuario/lote/tipo/día para alertas y por usuario/tipo/día para resumen). Actualizar `docs/03-modelo-datos.md`.
- Endpoints: `POST/DELETE /users/me/devices` con `{fcmToken}` (validación de longitud ≤512; upsert idempotente con `last_seen`; borrado idempotente; solo afecta al usuario autenticado) y `GET/PUT /households/{hid}/notification-preferences` para las preferencias del usuario autenticado en ese hogar (validar 1..30 días, hora `HH:mm`, `summaryTime` requerido/por defecto si el resumen está activo).
- `PushSender` como interfaz propia + `FirebasePushSender` con Firebase Admin SDK; credenciales fuera de git por variables de entorno (`FIREBASE_*`/ruta a service account). Implementación `NoopPushSender`/perfil de desarrollo si no hay credenciales para que local y tests no dependan de Firebase; en producción, fallo claro si faltan. Verificar la versión compatible de Firebase Admin SDK con Java 21/Spring Boot 3.5 en la documentación oficial, sin fijarla de memoria.
- Job programado (tick configurable, p. ej. cada 15 minutos; no asumir una única ejecución diaria exacta): usa la zona horaria del hogar, envía alertas `EXPIRING` una vez al día por hogar (hora configurable, p. ej. 09:00 local) a todos los miembros con token cuyo umbral incluya el lote (`hoy <= expires_on <= hoy + daysBefore`), y resumen `DAILY_SUMMARY` por usuario cuando `daily_summary` está activo y la hora local alcanza `summary_time`, omitiendo si no hay nada que resumir. Registra en `notification_log` para idempotencia ante reintentos y no notifica lotes borrados. Envía a los tokens de todos los miembros (cada usuario con su umbral preferido para alertas; el resumen es por usuario), localizando título/cuerpo con `users.locale`. Si FCM devuelve token inválido/no registrado, lo elimina. Un fallo en un hogar/token no aborta al resto.
- Tests de integración con reloj fijo, zona horaria (p. ej. hogar en `Europe/Madrid` y UTC) y `PushSender` falso: umbral por usuario, todos los miembros reciben, sin duplicados al repetir el tick, resumen diario/hora y omisión, tokens inválidos, preferencias. Un test unitario verifica el mapeo de mensajes FCM sin red; no se usan credenciales reales en CI.
- Aviso de cambio silencioso para pull: ver decisión en Alcance; si se descarta, actualizar `docs/02-arquitectura.md`.

### App y build
- Añadir `expo-notifications` (y lo mínimo necesario para permiso/token, verificando `npx expo install` en la documentación oficial de SDK 58). Configurar `google-services.json` fuera de git (ignorado) y el plugin en `app.json`/EAS; es el único rebuild nativo de la fase (un development build nuevo de EAS). No tocar `google-services.json` en git.
- Flujo de dispositivo: pedir permiso de notificaciones en Android 13+; registrar token FCM con `POST /users/me/devices` al iniciar sesión/hogar activo si hay permiso y al renovarse el token; dar de baja (`DELETE`) al cerrar sesión y limpiar el token local; reintentar de forma segura cuando vuelva la red. Si el usuario deniega el permiso, la app sigue funcionando y no registra token.
- Pantalla de preferencias por hogar (accesible desde inventario/ajustes): días de antelación (1..30), resumen diario y hora; carga/guardado contra la API con estados de carga/error/offline (los ajustes son de servidor, no bloquean el inventario). Textos es/en.
- Recepción: handler en primer plano para mostrar la notificación; al tocar, abrir la app (opcionalmente navegar al hogar/inventario). Verificar en la documentación oficial de Expo SDK 58 qué soporte real hay de mensajes silenciosos en segundo plano antes de prometer sincronización instantánea.
- Pruebas en emulador; las pruebas en móvil físico siguen reservadas para el final del desarrollo. Si el emulador no permite verificar la entrega FCM real con Google Play Services, se documenta como verificación manual diferida y se aceptan los tests con `PushSender` falso + prueba de token real si es posible.

**Hecho cuando:** backend y app en verde; en integración con `PushSender` falso, un lote dentro del umbral genera una notificación a todos los miembros con token registrado, sin duplicarse al repetir el tick, respetando umbral, resumen y zona horaria; la app registra/da de baja el token y guarda preferencias; el development build nuevo arranca en el emulador; la entrega real FCM se comprueba en emulador si el entorno lo permite (o queda anotada como prueba manual diferida de acuerdo con la política de dispositivos). Incluir en esta verificación manual en emulador la comprobación de 3b: sugerencia editable de alimento, mover calabaza al congelador con recálculo, abrir/descongelar y marcas de caducidad.

## Riesgos y verificaciones antes de implementar

- **APIs nativas:** confirmar en la documentación oficial de Expo SDK 58/Firebase las APIs de permiso, token FCM, recepción y segundo plano; no asumir que `expo-notifications` ejecuta código arbitrario con la app cerrada. Si no es fiable, el aviso silencioso de sync no forma parte del MVP.
- **Secretos:** `google-services.json`, service account FCM y credenciales de EAS nunca en git; usar variables de entorno/EAS secrets. No romper la CI con credenciales reales: los tests usan un `PushSender` falso.
- **Zonas horarias:** el cálculo de caducidad y el job deben usar la zona del hogar; probar DST, cambio de día UTC vs local y hogares en zonas distintas.
- **Datos existentes:** las columnas nuevas de lote y las tablas de catálogo/notificaciones son aditivas; probar migraciones sobre una base existente (como se hizo con `0001` en 2e).
- **EAS:** un solo development build nuevo al entrar `expo-notifications`; no recompilar en cada tramo.
- **Alcance:** no mezclar recetas, lista de la compra ni recuperación de contraseña en Fase 3.
