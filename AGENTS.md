# Onionseer — Contexto del proyecto

App Android (React Native + Expo) con backend Spring Boot para que un hogar gestione su comida en tres ubicaciones (Despensa, Nevera, Congelador), evite el desperdicio, coordine las compras y coma de forma más equilibrada. Proyecto de portfolio completo. Idiomas: español e inglés.

## Entorno de trabajo
- Shell: PowerShell en Windows. Los comandos que se propongan deben ser exactos y compatibles con PowerShell.
- Builds de la app: en la nube con EAS. Las pruebas durante el desarrollo se hacen en un emulador Android (por ejemplo, el AVD `Medium_Phone_API_37.0`); las pruebas en móvil físico se reservan para el final del desarrollo, cuando sean necesarias (notificaciones reales, cámara, rendimiento, etc.).
- Emulador: el backend local se alcanza en `http://10.0.2.2:8080/api/v1` (poner esa URL en `mobile/.env`). `adb` puede invocarse como `$env:ANDROID_HOME\platform-tools\adb.exe`. No incluir rutas personales, IPs de LAN ni credenciales en la documentación.
- Node 22 LTS está fijado en `mobile/.nvmrc`, `engines.node` y CI/EAS; el sistema puede tener otra versión por defecto.

## Reglas de trabajo
1. Trabaja por FASES (ver `docs/07-fases.md`). No avances a la siguiente fase ni escribas código de una fase sin confirmación expresa del usuario.
2. En cada fase empieza con un plan breve (qué y en qué orden) y espera el OK antes de generar código.
3. Explica el código en detalle y en lenguaje natural: qué hace, POR QUÉ se toma cada decisión y cuál es el proceso.
4. Si algo es ambiguo, pregunta antes de asumir (máximo una o dos preguntas a la vez).
5. Si ves un error de diseño o una forma mejor, indícalo con argumentos aunque contradiga estos documentos.
6. Cada fase termina con algo ejecutable, tests pasando y su criterio de "hecho" verificado. Al cerrarla, propón el commit y la etiqueta de versión.
7. No inventes versiones de librerías ni APIs. Expo y React Native cambian rápido: verifica en la documentación oficial y avisa si no estás seguro.
8. TypeScript en modo estricto en la app, sin `any` salvo justificación.
9. Si el primer mensaje pide ejecutar una fase, significa que el plan se trazó en una sesión anterior.
10. Sé eficiente: no releas archivos grandes sin necesidad y no inventes lo que puedas comprobar.

## Stack (resumen)
- **Backend:** Java 21, Spring Boot 3.5.16, Spring Security + JWT (JJWT 0.13.0), Spring Data JPA, PostgreSQL 16, Flyway, MapStruct, Caffeine (caché en memoria de códigos de barras desde 5a), springdoc-openapi.
- **App:** React Native + Expo SDK 58 (development build) + TypeScript, React Native Paper, Expo Router, TanStack Query, Zustand, expo-sqlite + Drizzle, expo-notifications (FCM), expo-camera (escáner, 5b), expo-secure-store, i18next. `expo-background-task` no está instalada todavía.
- **Infra:** Docker Compose (backend + PostgreSQL), EAS Build en la nube, GitHub Actions, Firebase Cloud Messaging.
- Detalle y arquitectura en `docs/02-arquitectura.md`.

## Invariantes (no negociables salvo indicación expresa del usuario)
- Monolito modular en el backend; sincronización por deltas pull/push, SIN WebSockets.
- App offline-first: las pantallas leen solo de SQLite local, nunca de la red.
- UUID generados en el cliente; `updated_at` lo pone SIEMPRE el servidor; borrado lógico (`deleted_at`).
- La caducidad se calcula en el cliente (TypeScript puro); el servidor la guarda y valida que sea razonable.
- Las notificaciones de caducidad las envía el servidor, no el móvil.
- Un recurso de otro hogar devuelve 404 (no 403).
- La imagen de un ticket nunca sale del móvil: solo viaja el texto OCR.
- El comparador de precios usa ÚNICAMENTE los tickets confirmados del propio hogar.
- Servicios externos siempre detrás de una interfaz propia.
- Secretos fuera de git (`.env`, `google-services.json`, claves y keystores).

## Mapa de documentación (leer solo lo que aplique; no cargar todo)
| Documento | Cuándo leerlo |
|---|---|
| `docs/01-producto.md` | Para entender funcionalidades y alcance |
| `docs/02-arquitectura.md` | Al crear estructura de carpetas o módulos nuevos |
| `docs/03-modelo-datos.md` | Fases 1, 2, 4, 6, 7, 8 (entidades, migraciones, esquema local) |
| `docs/04-caducidad.md` | Fase 3 y cualquier cambio en lotes o ubicaciones |
| `docs/05-api.md` | Fases 1, 2 y al añadir cualquier endpoint |
| `docs/06-calidad.md` | Fase 0, al montar CI y tests, y en la Fase 9 |
| `docs/07-fases.md` | Al empezar y cerrar cada fase |
| `docs/08-tramos-fases-2-4.md` | Al consultar decisiones, contratos y verificación de los tramos de las Fases 2–4 (2a–2e, 3a–3c, 4a–4c) |
| `docs/09-fase-5-tramos.md` | Al consultar decisiones, contratos y verificación de la Fase 5 (5a–5b) |
| `docs/10-estilo-visual.md` | Identidad visual, tokens, componentes, navegación, licencias y assets de marca |
| `docs/11-fase-6-tramos.md` | Decisiones, contratos y verificación de la Fase 6 (dieta equilibrada, 6a–6d) |
| `docs/adr/` | Decisiones de arquitectura (0001–0004) |

## Estado actual
- **Fases 0–5 completadas. Fase 6 en curso:** 6a (configuración nutricional global, `GET /api/v1/nutrition/targets` y caché local) y 6b (motor puro de consumo/equilibrio por semana natural y `GET /api/v1/households/{hid}/nutrition/balance`) completados; siguiente 6c pendiente de confirmación expresa (ver `docs/11-fase-6-tramos.md`).
- App actual: auth y hogares; inventario offline (Despensa/Nevera/Congelador) con catálogo, caducidad, abrir/descongelar/mover, consumir/tirar y productos prioritarios; escáner de códigos de barras con `expo-camera` (flujo local → backend → alta precargada/fallback manual); lista de la compra offline-first con compra y recálculo automático; sincronización de inventario y lista por deltas; notificaciones FCM y preferencias; configuración nutricional cacheada en SQLite y dominio puro semanal de equilibrio por grupos (sin pantalla aún). Backend con auth, usuarios, hogares, catálogo/reglas, inventario, lista, notificaciones, sync, consulta de códigos de barras con caché, configuración nutricional y equilibrio semanal por grupos.
- Verificación al cerrar 5b (cierre Fase 5, etiqueta `v0.6`): backend **122 tests** (`mvn verify`, Spotless y ArchUnit incluidos; sin cambios en 5b); app **279 tests en 25 suites** con Node 22 (`npm run lint`, `npx tsc --noEmit`, `npm test`); development build nuevo de EAS con `expo-camera` (perfil `development`, plugin sin micrófono ni `RECORD_AUDIO`). Criterio manual con productos reales y cámara física pendiente de probar en dispositivo; no se amplió el seed.
- Identidad visual (posterior a Fase 5, sin cerrar fase): assets de marca nuevos, Figtree con licencia OFL en `mobile/assets/fonts/`, tokens/tema claro-oscuro, primitivas en `mobile/src/core/ui/` y pantallas actuales migradas a la nueva estructura; Ajustes (`/settings`) y Licencias (`/licenses`) creadas y barra inferior de 3 pestañas activa (Inventario, Compra, Ajustes; 4.ª reservada para Dieta en Fase 6). App con **312 tests en 28 suites** con Node 22 (`npm run lint`, `npx tsc --noEmit`, `npm test`). **No se ha lanzado un development build nuevo** para icono/splash/fuente: se hará junto al próximo build que exija una funcionalidad nativa.
- Tramo 6a (configuración nutricional): backend **129 tests** en `mvn verify`; app **320 tests en 29 suites** con Node 22 (`npm run lint`, `npx tsc --noEmit`, `npm test`); sin migración Drizzle, sin librerías nativas y sin rebuild de EAS; la configuración se cachea en `app_settings` y se refresca con los mismos disparadores que el catálogo.
- Tramo 6b (motor de consumo y equilibrio): backend **142 tests** en `mvn verify` (9 unitarios del calculador, 3 de integración del endpoint y 1 regla ArchUnit nuevos); app **331 tests en 30 suites** con Node 22 (`npm run lint`, `npx tsc --noEmit`, `npm test`; 11 tests nuevos en `nutrition-balance.test.ts`); sin migración Drizzle ni rebuild de EAS. La semana es natural lunes-domingo en la zona del hogar; solo cuentan `CONSUME`; los platos preparados usan `portions` sobre el lote original o las equivalencias de ración; `SIN_CLASIFICAR` usa `OTROS` solo como conversor genérico; raciones a 3 decimales (`HALF_UP`) y estado exacto frente al objetivo completo (`IN_PROGRESS` lunes-jueves en la semana en curso).
- No hay `expo-background-task` ni recuperación de contraseña implementados. Rate limiting en `/auth/*` pendiente. `expo-camera` ya está instalada (requiere el development build nuevo).

## Decisiones y notas operativas
- Spring Boot 3.5.16 se mantiene a propósito (último 3.x; sin soporte OSS desde junio 2026). Migración a Spring Boot 4.1 prevista en la Fase 9. No exponer el backend en internet sin migrar antes.
- Identificadores existentes del proyecto: monorepo `onionseer/`, paquete Java `io.github.sentyee.despensa`, app Android `com.sentyee.onionseer`, proyecto Expo `@sentyee/onionseer`.
- Integraciones externas detrás de interfaces propias: `PushSender` (`FirebasePushSender`/`NoopPushSender`), `BarcodeProductProvider` (`OpenFoodFactsBarcodeProvider` v3 con `RestClient`, timeouts, `User-Agent` configurable y caché Caffeine en `BarcodeCache`) y futuros proveedores de tickets. No hay proveedor externo de recetas: las recetas se descartaron y la Fase 6 usa datos propios. FCM se configura con variables de entorno (`FIREBASE_CREDENTIALS_PATH` o `FIREBASE_PROJECT_ID`/`FIREBASE_CLIENT_EMAIL`/`FIREBASE_PRIVATE_KEY`); en perfil `prod` o modo `firebase` el arranque falla si faltan. `mobile/google-services.json` y `mobile/.env` están ignorados por git.
- Secretos de producción fuera de git y por variables de entorno: `JWT_SECRET` y `DB_PASSWORD`. El secreto JWT de `application.yml` y la contraseña de `docker-compose.yml` son solo valores de desarrollo local.
- Códigos de barras (5a): `GET /api/v1/barcodes/{code}` (requiere sesión, sin hogar) valida 8–14 dígitos, consulta Open Food Facts v3 con caché Caffeine en memoria (`barcodes.provider.*` y `barcodes.cache.*` en `application.yml`; `OPENFOODFACTS_*`/`BARCODES_*` por entorno; `User-Agent` con contacto real en producción, valor por defecto solo de desarrollo), cachea positivos y negativos pero no errores y responde 200/400/404/503 con códigos `error.invalid.barcode`, `error.barcode.not.found` y `error.barcode.provider.unavailable`. El mapeo `OffCategoryMapper` → `food_group` y `CatalogFoodMatcher` → alimento concreto es determinista y no inventa; `products.food_group` es opcional (V9) y respaldo cuando no hay `catalog_food_id` (si lo hay, el grupo se deriva del alimento y un grupo distinto da 400). Datos de OFF bajo ODbL (atribución en README). Sin rate limiting propio aún (caché + timeouts lo mitigan; Fase 9).
- Escáner (5b): `features/scanner` (`domain/barcode.ts`, `data/barcodeApi.ts`, `ui/ScannerScreen.tsx`) + ruta `/scan` y botón «Escanear» en inventario. Primero busca en SQLite entre productos activos del hogar por `barcode`; si no está, consulta `GET /barcodes/{code}`; si OFF no lo tiene, no hay red o falla el backend, abre `ItemFormScreen` en alta manual con el código precargado y aviso (`not_found`/`offline`/`unavailable`). La consulta a OFF solo rellena el formulario: nunca es estado del inventario. Escaneo único con bloqueo, tipos `ean13`/`ean8`/`upc_a`/`upc_e`, permisos con `canAskAgain` y denegado permanente → ajustes, cámara desmontada al escanear/salir. `expo-camera` se instaló con plugin sin micrófono (`microphonePermission: false`, `recordAudioAndroid: false`); requiere el development build nuevo de EAS. En el app, `products.food_group` (Drizzle `0005`, columna con CHECK) viaja en sync y alimenta el respaldo de caducidad junto con `FoodGroupPicker`; con alimento concreto manda el grupo del catálogo.
- Fase 6 (dieta equilibrada): sin recetas ni proveedor externo (se descartan `RecipeProvider`, `recipe_cache`, `/recipes/*`, acción cocinar y pestaña Recetas; `shopping_items.source = RECIPE` queda reservado). Análisis solo por grupos de alimentos (referencia tipo «plato saludable»), sin tabla de nutrientes/vitaminas ni calorías; objetivos y equivalencias de raciones en configuración del backend (`nutrition.*`, no tabla); la app calcula offline desde SQLite y el backend replica en `GET /households/{hid}/nutrition/balance?weekStart=YYYY-MM-DD` (semana natural lunes–domingo en zona horaria del hogar, calendario hasta 4 semanas atrás, año bisiesto contemplado, objetivo semanal completo y sin aviso de déficit hasta el viernes; detalle de alimentos consumidos por semana/mes incluido en 6c); solo cuentan movimientos `CONSUME` y los platos preparados como `PLATO_PREPARADO`; sugerencias de compra con `DIET_SUGGESTION`; la 4.ª pestaña pasa a ser **Dieta**. Detalle en `docs/11-fase-6-tramos.md`.
- `user_dietary_profile.diet_type` sigue sin CHECK porque los valores admitidos no están definidos; sin recetas no se usa para filtrar y no se amplía en la Fase 6.
- Fase 1 dejó pendientes explícitos: recuperación de contraseña diferida a la Fase 9 (requiere proveedor de email) y rate limiting en `/auth/*`.
- Sync: el cursor es opaco con tupla `(timestamp, entidad, id)`; el push respeta el orden productos UPSERT → lotes UPSERT → movimientos → lotes DELETE → shopping UPSERT → shopping DELETE → productos DELETE; el servidor fija `updated_at` y auditoría; un recurso ajeno da 404; los rechazos usan códigos estables y la app no los reintenta (fuerza pull completo y limpia fantasmas). El aviso FCM silencioso de sync se descartó en la Fase 3: la app hace pull/push al iniciar sesión o cambiar de hogar, volver a primer plano, recuperar red, con debounce tras cambios locales y con refresco manual.
- Lista de la compra: stock = suma de lotes activos `INGREDIENTE` con `unit == product.defaultUnit` en todas las ubicaciones (sin conversiones); `minQuantity` se mide en `defaultUnit`; manual manda sobre automático y editar un `AUTO_PRIORITY` lo convierte en `MANUAL`; el cliente calcula `AUTO_PRIORITY` offline y el servidor replica la regla en REST/compra/refresh (el push de sync no regenera).
- Caducidad: reglas en `shelf_life_rules` (alimento antes que grupo; combinación exacta ubicación/estado; `THAWED` ignora ubicación); fechas locales por zona del hogar; `PRINTED` gana empates con `RULE`; sin regla o timestamp no se inventa fecha y se pide fecha manual (ver `docs/04-caducidad.md` y `docs/08-tramos-fases-2-4.md`).
- **Atribución de terceros (siempre):** todo contenido o código de terceros debe llevar su atribución y licencia. Figtree va con `mobile/assets/fonts/Figtree-OFL.txt`; los datos de Open Food Facts son ODbL (atribución en README y en Ajustes → Acerca de / Licencias); los proveedores futuros (tickets, etc.) se revisan antes de integrarlos. La pantalla de licencias de Ajustes centralizará estas atribuciones.
- Política de pruebas de la app: emulador Android durante el desarrollo; móvil físico solo al final cuando sea necesario. Node 22 en CI/EAS (`mobile/.nvmrc`); si algo difiere entre la versión local y Node 22, comprobar esa diferencia primero.
- Al cerrar cada fase: actualizar este archivo, los documentos afectados, proponer commit siguiendo Conventional Commits y etiqueta de versión.
