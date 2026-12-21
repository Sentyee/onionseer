# Onionseer

Gestiona la comida de un hogar en tres ubicaciones —Despensa, Nevera y Congelador— para evitar el desperdicio, coordinar la lista de la compra y comer de forma más equilibrada. Proyecto de portfolio con app Android offline-first y backend Spring Boot. Español e inglés desde el primer día.

## Stack

- **Backend:** Java 21, Spring Boot 3.5.16, Spring Security, Spring Data JPA, PostgreSQL, Flyway, MapStruct, Caffeine, springdoc-openapi. Monolito modular (`io.github.sentyee.despensa`).
- **App:** Expo SDK (React Native + TypeScript estricto), Expo Router, React Native Paper, TanStack Query, Zustand, expo-sqlite + Drizzle, i18next. Development build con EAS.
- **Infra:** Docker Compose, GitHub Actions, Firebase Cloud Messaging.

## Estructura

```
onionseer/
├── backend/                # Spring Boot (Maven)
├── mobile/                 # Expo + TypeScript
├── docs/                   # Documentación y ADRs
├── docker-compose.yml
└── .github/workflows/      # CI: backend.yml y mobile.yml
```

## Arranque rápido

```powershell
# 1) Backend + PostgreSQL
Copy-Item .env.example .env   # cambia DB_PASSWORD
docker compose up --build

# Swagger: http://localhost:8080/swagger-ui.html
# Health:   http://localhost:8080/actuator/health

# 2) App (en otra terminal)
cd mobile
npm ci
npx expo start
```

La app se abre en el emulador (o, al final del desarrollo, en el móvil físico) con el development build instalado desde EAS; no funciona con Expo Go.

## Calidad

```powershell
cd backend; mvn verify                       # tests + ArchUnit + Spotless
cd mobile; npm run lint; npx tsc --noEmit; npm test
```

## Decisiones y fases

Las decisiones de arquitectura están en `docs/adr/`. El plan por fases, en `docs/07-fases.md`; el estado actual, en `AGENTS.md`.
