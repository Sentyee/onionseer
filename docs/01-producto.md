# Producto y funcionalidades

## Descripción
App Android para que un hogar gestione su comida en tres ubicaciones (Despensa, Nevera, Congelador), evite el desperdicio, coordine las compras entre varios miembros y coma de forma más equilibrada. Idiomas: español e inglés desde el primer día (nada de textos escritos directamente en el código).

## Básicas
CRUD de productos con nombre, categoría, cantidad, unidad, fecha de compra, fecha de caducidad, ubicación y notas; búsqueda y filtros; mover entre ubicaciones.

## Funcionalidades principales

1. **TRES INVENTARIOS con caducidad según ubicación.** Mover una calabaza al congelador no mantiene la fecha de caducidad de la compra: se recalcula con la duración propia del congelador, contada desde el día que se congela. Los platos cocinados se registran como un tipo especial de lote con duración propia según ubicación (p. ej. 3-4 días en nevera, 2-3 meses en congelador) y con una nota/receta opcional como referencia.
2. **NOTIFICACIONES** de caducidad próxima, enviadas por el servidor (no por el móvil) para no duplicar avisos en un hogar. Umbral de días configurable por usuario y resumen diario opcional.
3. **CUENTAS Y HOGARES COMPARTIDOS:** un usuario puede pertenecer a varios hogares. Roles ADMIN y MEMBER. Invitación por código de un solo uso con caducidad. Inventario y lista de la compra compartidos y sincronizados, con historial de quién hizo qué.
4. **PRODUCTOS PRIORITARIOS** con cantidad mínima, y **LISTA DE LA COMPRA AUTOMÁTICA** con lo que falte de los prioritarios, sin duplicados. También editable a mano. Al marcar algo como comprado, se ingresa en el inventario eligiendo ubicación.
5. **DIETA EQUILIBRADA:** análisis por grupos de alimentos (referencia tipo "plato saludable", no calorías exactas ni recuento de vitaminas), calculado con datos propios sin proveedores externos, avisos con la despensa y sugerencias de compra deterministas para cubrir grupos deficitarios o sin stock, que se pueden añadir a la lista con origen `DIET_SUGGESTION` sin duplicados. Implementada en la Fase 6 (tramos 6a–6d): configuración cacheada, motor semanal offline con paridad en backend, pantalla Dieta y cierre `v0.7`.
6. **ESCANEO DE CÓDIGO DE BARRAS** para añadir productos (Open Food Facts, a través del backend con caché; si no se encuentra, se rellena a mano).
7. **ESCANEO DE TICKETS (opcional):** implementado en la Fase 7 (tramos 7a–7d, cierre `v0.8`). El OCR se hace en el móvil con `rn-mlkit-ocr` (modelo latín empaquetado) y solo viaja el TEXTO al servidor (la imagen nunca sale del móvil y las fotos locales no se versionan). El servidor lo interpreta con un parser por cadena de supermercado (interfaz `ReceiptParser`: Mercadona, Lidl y Carrefour; `GenericReceiptParser` de respaldo para Spar y formatos variables), devuelve un borrador y exige una pantalla de revisión OBLIGATORIA antes de confirmar. La confirmación es offline-first: crea productos/lotes/movimientos con UUID de cliente en una transacción local, encola el envío si no hay red y reintenta con los mismos UUID; al confirmar en el servidor se guardan las observaciones de precio normalizadas. Plan definitivo y verificación en `docs/12-fase-7-tramos.md`.
8. **HISTORIAL Y COMPARADOR DE PRECIOS (opcional),** ÚNICAMENTE con los precios de los tickets confirmados del propio hogar (sin scraping ni APIs de precios de terceros). Precio normalizado por kg, litro o unidad para poder comparar formatos distintos; comparativa por tienda; gasto mensual por tienda y por grupo de alimentos.
9. **Extras previstos:** producto "abierto" que acorta la caducidad, descongelado ("consumir en 1-2 días, no recongelar sin cocinar"), estadísticas de desperdicio (consumido frente a tirado), perfil dietético y alergias, aviso de seguridad alimentaria (las duraciones son estimaciones; comprobar aspecto y olor).

## Fuera de alcance
iOS, comparadores de precios de supermercados o integraciones con tiendas online, tiempo real con WebSockets.
