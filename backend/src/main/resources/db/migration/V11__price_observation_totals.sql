-- Importe total de la linea en las observaciones de precio (tramo 8a).
--
-- El gasto mensual se calcula sobre las lineas confirmadas (no sobre el total
-- impreso del ticket) para que total = suma por tienda = suma por grupo de
-- alimentos. El importe se copia de receipt_lines al crear la observacion; las
-- filas existentes se rellenan desde su linea (FK con borrado en cascada).

ALTER TABLE price_observations ADD COLUMN total_price NUMERIC(10,2);

UPDATE price_observations po
SET total_price = rl.total_price
FROM receipt_lines rl
WHERE rl.id = po.receipt_line_id;

ALTER TABLE price_observations
    ALTER COLUMN total_price SET NOT NULL,
    ADD CONSTRAINT ck_price_observations_total_price CHECK (total_price > 0);

CREATE INDEX idx_price_observations_household_date
    ON price_observations (household_id, observed_on);

CREATE INDEX idx_price_observations_household_store_date
    ON price_observations (household_id, store_id, observed_on);
