# ADR 0004 — Expo con development build

- **Estado:** aceptado (Fase 0)
- **Contexto:** se prueba en un móvil Android físico, sin Android Studio ni emulador, y las notificaciones push requieren código nativo.
- **Decisión:** development build propio desde la Fase 0, compilado con EAS en la nube; Expo Go queda descartado.
- **Consecuencias:** una sola compilación inicial con `expo-dev-client`; se recompila solo al añadir una librería nativa o cambiar la configuración de la app.
