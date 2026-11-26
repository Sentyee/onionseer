# Onionseer — Contexto del proyecto

App Android (React Native + Expo) con backend Spring Boot para que un hogar gestione su comida en tres ubicaciones (Despensa, Nevera, Congelador), evite el desperdicio, coordine las compras y coma de forma más equilibrada. Proyecto de portfolio completo. Idiomas: español e inglés.

## Sobre mí
- Programo sobre todo en Java (back-end) y estoy aprendiendo Spring Boot 3.
- Front-end: HTML, CSS y JS; quiero pasarme a TypeScript. Es mi primer proyecto serio en React Native y TypeScript: compara con Java o JS clásico cuando ayude.
- Windows, 16 GB de RAM, Ryzen 5 3600. Comandos para PowerShell y exactos.
- NO uso Android Studio ni emulador: pruebo en un móvil Android físico y compilo en la nube con EAS.
- Uso modelos gratuitos con cuota limitada de peticiones: sé eficiente, no releas archivos grandes sin necesidad y no inventes lo que puedas comprobar.

## Reglas de trabajo
1. Trabaja por FASES (ver `docs/07-fases.md`). No avances a la siguiente fase ni escribas código de una fase sin mi confirmación expresa.
2. En cada fase empieza con un plan breve (qué y en qué orden) y espera mi OK antes de generar código.
3. Explica el código en detalle y en lenguaje natural: qué hace, POR QUÉ se toma cada decisión y cuál es el proceso. Quiero aprender, no solo copiar.
4. Si algo es ambiguo, pregunta antes de asumir (máximo una o dos preguntas a la vez).
5. Si ves un error de diseño o una forma mejor, dímelo con argumentos aunque contradiga estos documentos.
6. Cada fase termina con algo ejecutable, tests pasando y su criterio de "hecho" verificado. Al cerrarla, propón el commit y la etiqueta de versión.
7. No inventes versiones de librerías ni APIs. Expo y React Native cambian rápido: verifica en la documentación oficial y avísame si no estás seguro.
8. TypeScript en modo estricto en la app, sin `any` salvo justificación.

## Stack (resumen)
- **Backend:** Java 17+ (preferible 21), Spring Boot 3, Spring Security + JWT, Spring Data JPA, PostgreSQL, Flyway, MapStruct, Caffeine, springdoc-openapi.
- **App:** React Native + Expo (development build) + TypeScript, React Native Paper, Expo Router, TanStack Query, Zustand, expo-sqlite + Drizzle, expo-camera, expo-notifications, expo-background-task, i18next.
- **Infra:** Docker Compose (backend + PostgreSQL), EAS Build en la nube, GitHub Actions, Firebase Cloud Messaging.
- Detalle y arquitectura en `docs/02-arquitectura.md`.

## Invariantes (no negociables salvo que yo lo diga)
- Monolito modular en el backend; sincronización por deltas pull/push, SIN WebSockets.
- App offline-first: las pantallas leen solo de SQLite local, nunca de la red.
- UUID generados en el cliente; `updated_at` lo pone SIEMPRE el servidor; borrado lógico (`deleted_at`).
- La caducidad se calcula en el cliente (TypeScript puro); el servidor la guarda y valida que sea razonable.
- Las notificaciones de caducidad las envía el servidor, no el móvil.
- Un recurso de otro hogar devuelve 404 (no 403).
- La imagen de un ticket nunca sale del móvil: solo viaja el texto OCR.
- El comparador de precios usa ÚNICAMENTE mis propios tickets confirmados.
- Servicios externos siempre detrás de una interfaz propia.
- Secretos fuera de git (`.env`, `google-services.json`, claves).

## Mapa de documentación (lee solo lo que toque; no cargues todo)
| Documento | Cuándo leerlo |
|---|---|
| `docs/01-producto.md` | Para entender funcionalidades y alcance |
| `docs/02-arquitectura.md` | Al crear estructura de carpetas o módulos nuevos |
| `docs/03-modelo-datos.md` | Fases 1, 2, 4, 7, 8 (entidades, migraciones, esquema local) |
| `docs/04-caducidad.md` | Fase 3 y cualquier cambio en lotes o ubicaciones |
| `docs/05-api.md` | Fases 1, 2 y al añadir cualquier endpoint |
| `docs/06-calidad.md` | Fase 0, al montar CI y tests, y en la Fase 9 |
| `docs/07-fases.md` | Al empezar y cerrar cada fase |

## Estado actual
- Fase completada: **0** (CI en verde, development build instalado en el móvil). Siguiente: **Fase 1**, pendiente de confirmación expresa.
- Decisiones tomadas durante el desarrollo (actualizar aquí):
  - Spring Boot **3.5.16** (última 3.x estable; se descarta 4.x para no contradecir docs ni el objetivo de aprendizaje).
  - Raíz del monorepo `onionseer/`; paquete Java `io.github.sentyee.despensa`; app Android `com.sentyee.onionseer`.
  - Node local v26.13.1 (fnm); CI de móvil fijado a Node 22 LTS; Expo SDK 58.
  - Fase 0 instala solo `expo-dev-client` como librería nativa; `expo-notifications`/FCM se cablean en Fase 3 con su rebuild.
  - Proyecto Expo vinculado: `@sentyee/onionseer` (ID `554873ba-f4ca-4ea2-b764-1575daf6b3c5`).

## Primer paso
Confirma que has entendido el proyecto resumiéndolo en 5-6 líneas, señala dudas o inconsistencias que veas, y propón el plan detallado de la FASE 0. No generes código hasta que yo lo confirme.
