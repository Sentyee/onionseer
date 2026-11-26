# Calidad y presentación (objetivo: portfolio)

## Tests (desde la Fase 0 y en cada fase)
- **Backend:** JUnit 5, Mockito, Testcontainers (PostgreSQL real) y ArchUnit (reglas de dependencia entre capas y módulos).
- **App:** Jest y React Native Testing Library (dominio, hooks y pantallas clave). El módulo de caducidad requiere tests exhaustivos.
- Escribe los tests a la vez que el código (o antes). Sobre todo en caducidad y sincronización.

## CI (GitHub Actions)
- Dos flujos: `backend.yml` (compilar y tests) y `mobile.yml` (lint, `tsc --noEmit` y tests), en cada push y PR.

## Calidad de código
- Backend: Spotless o Checkstyle. App: ESLint, Prettier y TypeScript estricto.
- Commits con Conventional Commits (`feat:`, `fix:`...). Una etiqueta de versión al cerrar cada fase (`v0.1`, `v0.2`...).

## Dependencias
- Backend: Maven BOM. App: `package-lock.json`; librerías de Expo con `npx expo install` para alinearlas con el SDK. Verificar versiones en la documentación oficial, no de memoria.

## Seguridad y secretos
- Secretos fuera de git (`.env`, `google-services.json`, claves de APIs).
- Contraseñas con BCrypt, JWT con refresh token, tokens en `expo-secure-store`, permisos por rol de hogar.

## UI
- Material 3 (React Native Paper), modo oscuro, estados de carga, error y vacío cuidados, accesibilidad básica.
- Cadenas en español e inglés desde el primer día.

## Privacidad
- El usuario puede borrar su cuenta y sus datos.

## Presentación
- README profesional: descripción, capturas, diagrama de arquitectura, instrucciones para levantarlo con un comando y decisiones técnicas.
- ADRs cortos en `docs/adr/` con las decisiones importantes (monolito modular, sync por deltas, caducidad calculada en el cliente, React Native con Expo...).
