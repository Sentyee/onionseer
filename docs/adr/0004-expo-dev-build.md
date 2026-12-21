# ADR 0004 — Expo con development build

- **Estado:** aceptado (Fase 0)
- **Contexto:** las notificaciones push requieren código nativo. Se compila con EAS y las pruebas de la app se hacen en el emulador Android; las pruebas en móvil físico se reservan para el final del desarrollo, cuando sean necesarias.
- **Decisión:** development build propio desde la Fase 0, compilado con EAS en la nube; Expo Go queda descartado.
- **Consecuencias:** una sola compilación inicial con `expo-dev-client`; se recompila solo al añadir una librería nativa o cambiar la configuración de la app.
