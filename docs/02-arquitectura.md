# Arquitectura y stack

## Stack detallado
- **Backend:** Java 17+ (preferible 21), Spring Boot 3, Spring Web, Spring Security + JWT (access token de ~15 min y refresh token rotatorio), Spring Data JPA, PostgreSQL, Flyway, MapStruct, Caffeine (caché), springdoc-openapi (Swagger).
- **App móvil:** React Native con Expo (managed workflow + development build) y TypeScript estricto. React Native Paper (Material 3), Expo Router, TanStack Query (datos del servidor), Zustand (estado local), expo-sqlite + Drizzle ORM (base local, fuente de verdad offline), expo-camera (escáner), expo-notifications (FCM), expo-background-task, expo-secure-store (tokens), i18next (es/en).
- **Builds:** EAS Build en la nube (APK para pruebas, AAB para publicar). Sin Android Studio. Las notificaciones push requieren un development build propio (Expo Go no sirve). EAS tiene cola y cuota mensual limitada: compilar un development build nuevo solo al añadir una librería con código nativo.
- **Notificaciones:** Firebase Cloud Messaging.
- **Infra local:** Docker Compose (backend + PostgreSQL). CI: GitHub Actions.
- **Plataforma:** solo Android. **Autenticación:** email y contraseña (BCrypt), sin login social.
- **Servicios externos** (siempre tras una interfaz propia): API de recetas (Spoonacular o Edamam, a decidir en la Fase 6), Open Food Facts y FCM (interfaz `PushSender` con implementación Firebase y una falsa/no-op para tests y desarrollo local).

## Estructura del repositorio (monorepo)
```
despensa/
├── backend/            # Spring Boot
├── mobile/             # Expo + TypeScript
├── docs/               # Documentación, ADRs, capturas
├── docker-compose.yml
├── .github/workflows/  # backend.yml y mobile.yml
├── AGENTS.md
└── README.md
```

## Backend: monolito modular
Paquete base `io.github.sentyee.despensa`. Un paquete por módulo: `auth`, `users`, `households`, `catalog`, `inventory`, `shopping`, `notifications`, `recipes`, `nutrition`, `receipts`, `prices`, `stats`, `sync`, más `common` (config, error, security, sync, i18n).

Cada módulo se organiza en:
```
api/         # Controladores REST y DTOs (records de Java)
domain/      # Entidades JPA, enums y reglas de negocio
service/     # Casos de uso (lógica y transacciones)
repository/  # Interfaces Spring Data JPA
mapper/      # Entidad <-> DTO (MapStruct)
client/      # Solo si usa servicios externos: interfaz propia + implementación
```
- Servicios externos: p. ej. `RecipeProvider` (interfaz) y `SpoonacularRecipeProvider` (implementación). El resto del código solo conoce la interfaz.
- Tickets: interfaz `ReceiptParser` con una implementación por cadena y un `GenericParser` de respaldo; un selector elige según el texto.
- Reglas de dependencia (comprobadas con ArchUnit): `api` -> `service`, nunca al revés; `domain` sin dependencias de Spring; un módulo no usa los repositorios de otro, solo sus servicios.
- Recursos: `db/migration` (Flyway), `messages_es/en.properties`, `seed/` (alimentos y reglas de vida útil iniciales).

## App móvil
Proyecto Expo único en `mobile/`, organizado por funcionalidad y, dentro, por capas:
```
mobile/src/
├── core/        # database (Drizzle), network, sync, i18n, ui (tema, componentes), util
└── features/    # auth, household, inventory, shopping, recipes, nutrition,
                 # scanner, receipts, prices, settings
    └── inventory/
        ├── ui/       # Pantallas y hooks de estado
        ├── domain/   # Modelos y casos de uso (TypeScript puro)
        └── data/     # Repositorio que une SQLite y la API
```
- Las pantallas leen solo de SQLite local; la sincronización escribe en SQLite y la UI se actualiza desde ahí.
- Una acción del usuario (p. ej. congelar) la ejecuta un caso de uso: calcula la caducidad con las reglas locales, guarda en SQLite y marca el cambio como pendiente de sincronizar.
- La lógica de caducidad vive en `domain` como TypeScript puro, sin dependencias de React ni Expo.
- Textos en recursos de i18next (es/en), nunca escritos en el código.

## Sincronización offline-first
- Pull/push por deltas, sin WebSockets. Cada entidad sincronizada lleva `updated_at` y `deleted_at`.
- La app hace pull al abrir, volver a primer plano, recuperar red o pulsar refrescar. El aviso FCM silencioso tras un cambio se descartó en la Fase 3: `expo-notifications` en Android no garantiza ejecutar código propio en segundo plano con la app cerrada y el pull explícito ya cubre la sincronización; las notificaciones FCM se usan solo para avisos visibles de caducidad/resumen generados por el servidor.
- La subida en segundo plano (`expo-background-task`) es de mejor esfuerzo: el diseño no debe depender de que se ejecute en un momento exacto. Las notificaciones de caducidad las envía el servidor (job programado), no el móvil.
- Conflictos: gana la última modificación según el orden de llegada al servidor.

## Seguridad
- Toda petición a `/households/{hid}/...` verifica la pertenencia al hogar; un recurso ajeno devuelve 404.
- Rate limiting en `/auth/*` y en llamadas a APIs externas.
- Tokens en `expo-secure-store`, nunca en AsyncStorage.
- Contraseñas con BCrypt; invitaciones de un solo uso con caducidad.
