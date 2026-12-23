# Plan de implementación por fases

El MVP son las fases 0 a 4 más una versión reducida de la 9. Las fases 7 y 8 son opcionales. El motor de sincronización se construye en la Fase 2 (no después), porque la app es offline-first desde el principio. No empezar una fase sin cerrar la anterior. Cada fase termina con algo ejecutable, tests pasando y un commit etiquetado.

Los builds en la nube (EAS) tienen cola y cuota mensual limitada: compilar un development build nuevo solo al añadir una librería con código nativo, no en cada cambio.

| Fase | Contenido | Tamaño | MVP |
|---|---|---|---|
| 0 | Preparación del entorno y esqueletos | S | Sí |
| 1 | Backend base: cuentas, hogares, inventario | M | Sí |
| 2 | App base con offline y sincronización | L | Sí |
| 3 | Caducidad inteligente y notificaciones | M | Sí |
| 4 | Lista de la compra y prioritarios | M | Sí |
| 5 | Código de barras y catálogo ampliado | S | |
| 6 | Recetas y dieta equilibrada | L | |
| 7 | Escaneo de tickets | L | Opcional |
| 8 | Historial y comparador de precios | M | Opcional |
| 9 | Pulido, estadísticas y presentación | M | Sí |

## Fase 0 — Preparación
Monorepo, docker-compose con PostgreSQL, proyecto Firebase, esqueleto del backend, esqueleto Expo con TypeScript estricto, cuenta y configuración de EAS, primer development build instalado en mi móvil Android, CI funcionando con un test vacío en ambos proyectos.
**Hecho cuando:** `docker compose up` levanta el backend, la app de desarrollo se abre en mi móvil conectada al servidor de Metro, y el CI está en verde.

## Fase 1 — Backend base
Registro, login, refresh, hogares, invitaciones, roles; productos y lotes con CRUD, acciones y movimientos; Flyway, errores estándar y Swagger.
**Hecho cuando:** el flujo completo se prueba desde Swagger y los tests de integración pasan, incluido que un usuario no pueda ver hogares ajenos.

## Fase 2 — App base y sincronización
Login, selección de hogar, pantallas de los tres inventarios con alta, edición y borrado; SQLite + Drizzle, pull/push, TanStack Query, almacenamiento seguro de tokens, navegación, tema y cadenas es/en.
**Plan por tramos (2a–2e), decisiones cerradas y estado actual:** `docs/08-fase-2-tramos.md`.
**Hecho cuando:** dos móviles (o el móvil y un navegador contra la API) comparten un hogar y los cambios hechos sin conexión se sincronizan al volver la red.

## Fase 3 — Caducidad inteligente y notificaciones
Catálogo inicial de ~200 alimentos con reglas de vida útil, módulo de caducidad en TypeScript puro con tests exhaustivos, estados abierto y descongelado, platos preparados, job diario del servidor y envío por FCM con preferencias.
**Plan por tramos (3a–3c), decisiones y alcance:** `docs/09-fase-3-tramos.md`.
**Hecho cuando:** mover la calabaza al congelador cambia su fecha correctamente y la notificación llega a todos los miembros.

## Fase 4 — Lista de la compra y prioritarios
Prioritarios con mínimo, generación automática sin duplicados, lista compartida, marcar comprado e ingresar al inventario.
**Plan por tramos (4a–4c), decisiones y alcance:** `docs/10-fase-4-tramos.md`.
**Hecho cuando:** consumir lo último de un prioritario lo añade a la lista en todos los móviles.
**Completada:** tramos 4a, 4b y 4c; app con 250 tests en verde en 22 suites, backend con 94 tests con `mvn verify` y flujo manual verificado en emulador (app + API) con el development build actual, sin librerías nativas nuevas.

## Fase 5 — Código de barras
Escáner con expo-camera, consulta a Open Food Facts vía backend con caché y relleno automático.
**Hecho cuando:** escanear un producto común lo añade con nombre y categoría, y si no se encuentra se puede rellenar a mano.

## Fase 6 — Recetas y dieta equilibrada
Integración con la API de recetas tras `RecipeProvider` (decidir proveedor en esta fase), caché y traducción, sugerencias priorizando lo que caduca, filtro por alergias del hogar, acción "cocinar", análisis por grupos y sugerencias de compra.
**Hecho cuando:** la app propone recetas realistas con la despensa y avisa de lo que falta para equilibrar.

## Fase 7 (opcional) — Tickets
Primero evaluar la viabilidad del OCR en el móvil con la librería elegida (si no es viable, proponer alternativas antes de seguir); después envío del texto, parsers por cadena con genérico de respaldo y pantalla de revisión obligatoria. Empezar con una o dos cadenas que use yo.
**Hecho cuando:** un ticket real de una de las cadenas elegidas se convierte en lotes tras revisarlo.

## Fase 8 (opcional) — Historial y comparador de precios
Observaciones al confirmar tickets, normalización por kg/litro/unidad, comparativa por tienda y gasto mensual. Solo con mis propios tickets.
**Hecho cuando:** un producto comprado en dos tiendas muestra cuál salió más barata.

## Fase 9 — Pulido y presentación
Estadísticas de desperdicio, estados vacíos y de error, modo oscuro, accesibilidad, build de producción con EAS, README, ADRs y revisión de seguridad.
**Hecho cuando:** una persona externa puede clonar el repo, levantarlo con el README y entender el proyecto en cinco minutos.
