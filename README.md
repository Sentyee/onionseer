# Onionseer

Gestiona la comida de un hogar en tres ubicaciones —Despensa, Nevera y Congelador— para evitar el desperdicio, coordinar la lista de la compra y comer de forma más equilibrada. Proyecto de portfolio con app Android offline-first y backend Spring Boot. Español e inglés desde el primer día.

## Stack

- **Backend:** Java 21, Spring Boot 4.1.4, Spring Security, Spring Data JPA, PostgreSQL, Flyway, MapStruct, Caffeine, springdoc-openapi, Spring Mail.
- **App:** Expo SDK 58 (React Native + TypeScript estricto), Expo Router, React Native Paper, TanStack Query, Zustand, expo-sqlite + Drizzle, expo-camera (escáner de códigos de barras y captura de tickets), expo-image-picker + rn-mlkit-ocr / ML Kit Text Recognition (OCR local de tickets con modelo latín empaquetado), i18next. Development build con EAS.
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
# Mailpit (correos de recuperación de contraseña en desarrollo): http://localhost:8025

# 2) App (en otra terminal)
cd mobile
Copy-Item .env.example .env   # emulador: http://10.0.2.2:8080/api/v1
npm ci                        # Node 22 LTS (ver mobile/.nvmrc)
npx expo start
```

La app se abre en el emulador Android con el development build instalado desde EAS; no funciona con Expo Go. Para notificaciones FCM reales, el backend lee `FIREBASE_*` o `FIREBASE_CREDENTIALS_PATH` desde `.env` y la app necesita `mobile/google-services.json` (ambos ignorados por git; sin credenciales se usa `NoopPushSender` en desarrollo).

Para la consulta de códigos de barras, el backend llama a la API v3 de **Open Food Facts** con caché Caffeine en memoria (`GET /api/v1/barcodes/{code}`). En la app, el botón **Escanear** del inventario abre la cámara (`expo-camera`), busca primero en los productos del hogar y, si no existe, consulta ese endpoint para precargar el alta del lote; si no hay red o fallo, permite rellenarlo a mano con el código. Configura `OPENFOODFACTS_USER_AGENT` con un identificador real y un contacto (formato `App/Version (contacto)`); el valor por defecto es solo de desarrollo. También se pueden ajustar `OPENFOODFACTS_BASE_URL`, los timeouts y los TTL/tamaño de caché (`BARCODES_*`, ver `.env.example`). Los datos de productos provienen de [Open Food Facts](https://world.openfoodfacts.org/), disponibles bajo la licencia [Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/1-0/).

El OCR local de tickets (Fase 7) usa [`rn-mlkit-ocr`](https://github.com/ahmeterenodaci/rn-mlkit-ocr) (MIT License, Copyright 2025 ahmeterenodaci) sobre Google ML Kit Text Recognition. El texto de la licencia MIT se incluye en `mobile/assets/licenses/` y en Ajustes → Licencias. Las imágenes de tickets de prueba se quedan solo en local y nunca se versionan en el repositorio. El backend interpreta el texto con parsers propios (Mercadona, Lidl y Carrefour, más genérico de respaldo), exige revisión antes de confirmar y registra observaciones de precio normalizadas solo al confirmar. La app confirma offline-first: crea los lotes en una transacción SQLite local con UUID de cliente, encola el envío sin red y lo reintenta al recuperar conexión sin duplicar productos, lotes, movimientos ni observaciones.

El historial y comparador de precios (Fase 8) usa solo los tickets confirmados del propio hogar: la app calcula offline desde SQLite el gasto mensual por tienda y grupo, el comparador por unidad base (kg/L/ud) y el historial en `/prices` y `/prices/[productId]` (accesibles desde Compra y Ajustes), refrescando la caché de tickets con `ReceiptService.refreshCache` cuando hay red; el backend replica los mismos cálculos en `GET /api/v1/households/{hid}/prices/...` para paridad de API.

## Calidad

```powershell
cd backend; mvn verify                       # tests + ArchUnit + Spotless
cd mobile; npm run lint; npx tsc --noEmit; npm test
```

## Decisiones y fases

Las decisiones de arquitectura están en `docs/adr/`. El plan por fases, en `docs/07-fases.md`; el estado actual, en `AGENTS.md`.
