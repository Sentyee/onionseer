-- Grupo de alimentos opcional del producto (tramo 5a).
-- Se usa como respaldo para las reglas de vida útil cuando el producto no
-- tiene un alimento concreto del catálogo (catalog_food_id NULL). Si tiene
-- catalog_food_id, el grupo se deriva del alimento del catálogo.
ALTER TABLE products ADD COLUMN food_group VARCHAR(20);

ALTER TABLE products ADD CONSTRAINT ck_products_food_group CHECK (
    food_group IS NULL OR food_group IN ('FRUTA', 'VERDURA', 'PROTEINA', 'CEREAL', 'LEGUMBRE',
                                         'LACTEO', 'GRASA', 'PLATO_PREPARADO', 'OTROS')
);
