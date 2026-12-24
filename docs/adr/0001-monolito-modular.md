# ADR 0001 — Monolito modular en el backend

- **Estado:** aceptado (Fase 0)
- **Contexto:** el dominio tiene muchos módulos (inventario, compras, nutrición, tickets...) que comparten hogares y usuarios.
- **Decisión:** una sola aplicación Spring Boot con un paquete por módulo (`api`, `domain`, `service`, `repository`, `mapper`), sin microservicios.
- **Consecuencias:** despliegue y transacciones simples, adecuado para un portfolio y un hogar; la disciplina entre capas se protege con ArchUnit desde la Fase 1.
