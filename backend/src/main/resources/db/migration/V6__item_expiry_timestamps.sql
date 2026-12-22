-- Tramo 3b: instantes de apertura y descongelación de un lote.
--
-- Son columnas opcionales y aditivas: las filas existentes se quedan con NULL
-- (no se inventan fechas en la migración). El cliente calcula la caducidad a
-- partir de ellas y el servidor solo guarda y valida que sean razonables.
-- open/thaw por REST las fijan con la hora del servidor; el upsert y la
-- sincronización aceptan las del cliente para funcionar sin conexión.

ALTER TABLE inventory_items ADD COLUMN opened_at TIMESTAMPTZ;
ALTER TABLE inventory_items ADD COLUMN thawed_at TIMESTAMPTZ;
