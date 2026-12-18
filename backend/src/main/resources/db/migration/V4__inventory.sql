-- Catálogo global e inventario (tramo 1c).
--
-- food_catalog se crea vacía: el seed de alimentos y las reglas de vida útil
-- llegan en la Fase 3, pero products.catalog_food_id necesita la tabla para su
-- clave foránea.
--
-- products, inventory_items e inventory_movements SÍ son datos sincronizados:
-- llevan household_id, created_at, updated_at, updated_by y deleted_at
-- (salvo los movimientos, que son append-only: no se editan ni se borran
-- lógicamente, por eso solo tienen created_at y user_id).
--
-- Los borrados de productos y lotes son lógicos (deleted_at); al borrar un
-- hogar o un producto de verdad, las FK ON DELETE CASCADE limpian lo que
-- dependa de ellos. updated_by y user_id usan ON DELETE SET NULL para que
-- borrar una cuenta no bloquee el historial del hogar.

CREATE TABLE food_catalog (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name_es      VARCHAR(120) NOT NULL,
    name_en      VARCHAR(120) NOT NULL,
    food_group   VARCHAR(20) NOT NULL,
    default_unit VARCHAR(8) NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_food_catalog_group CHECK (
        food_group IN ('FRUTA', 'VERDURA', 'PROTEINA', 'CEREAL', 'LEGUMBRE',
                       'LACTEO', 'GRASA', 'PLATO_PREPARADO', 'OTROS')
    ),
    CONSTRAINT ck_food_catalog_unit CHECK (
        default_unit IN ('UNIT', 'G', 'KG', 'ML', 'L')
    )
);

-- Producto = "leche" (lo que se compra). El mínimo y la prioridad viven aquí,
-- no en el lote. El UUID lo genera el cliente (PUT idempotente).
-- La restricción única (id, household_id) permite que los lotes referencien
-- (product_id, household_id) y la base de datos impida mezclar hogares.
CREATE TABLE products (
    id              UUID PRIMARY KEY,
    household_id    UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    catalog_food_id UUID REFERENCES food_catalog(id) ON DELETE SET NULL,
    name            VARCHAR(120) NOT NULL,
    barcode         VARCHAR(64),
    default_unit    VARCHAR(8) NOT NULL,
    is_priority     BOOLEAN NOT NULL DEFAULT false,
    min_quantity    NUMERIC(12,3),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by      UUID REFERENCES users(id) ON DELETE SET NULL,
    deleted_at      TIMESTAMPTZ,
    CONSTRAINT uq_products_id_household UNIQUE (id, household_id),
    CONSTRAINT ck_products_name CHECK (length(btrim(name)) > 0),
    CONSTRAINT ck_products_barcode CHECK (barcode IS NULL OR length(btrim(barcode)) > 0),
    CONSTRAINT ck_products_default_unit CHECK (
        default_unit IN ('UNIT', 'G', 'KG', 'ML', 'L')
    ),
    CONSTRAINT ck_products_min_quantity CHECK (min_quantity IS NULL OR min_quantity > 0),
    CONSTRAINT ck_products_priority_min CHECK (NOT is_priority OR min_quantity IS NOT NULL)
);

CREATE INDEX idx_products_household_updated ON products (household_id, updated_at);

-- Lote concreto con su caducidad. Un plato preparado es un lote SIN producto:
-- kind = PREPARED_DISH exige product_id NULL; INGREDIENT lo exige NOT NULL.
-- quantity admite 0 porque al consumir/descartar el último resto se marca
-- deleted_at y se conserva la fila (y su historial de movimientos).
CREATE TABLE inventory_items (
    id             UUID PRIMARY KEY,
    household_id   UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    product_id     UUID,
    kind           VARCHAR(16) NOT NULL,
    quantity       NUMERIC(12,3) NOT NULL,
    unit           VARCHAR(8) NOT NULL,
    location       VARCHAR(16) NOT NULL,
    state          VARCHAR(16) NOT NULL,
    purchased_on   DATE,
    printed_expiry DATE,
    location_since TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_on     DATE,
    expiry_source  VARCHAR(16),
    recipe_ref     VARCHAR(255),
    portions       INTEGER,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by     UUID REFERENCES users(id) ON DELETE SET NULL,
    deleted_at     TIMESTAMPTZ,
    CONSTRAINT fk_items_product_household FOREIGN KEY (product_id, household_id)
        REFERENCES products (id, household_id) ON DELETE CASCADE,
    CONSTRAINT ck_items_quantity CHECK (quantity >= 0),
    CONSTRAINT ck_items_unit CHECK (unit IN ('UNIT', 'G', 'KG', 'ML', 'L')),
    CONSTRAINT ck_items_location CHECK (location IN ('PANTRY', 'FRIDGE', 'FREEZER')),
    CONSTRAINT ck_items_state CHECK (state IN ('SEALED', 'OPENED', 'THAWED')),
    CONSTRAINT ck_items_kind CHECK (kind IN ('INGREDIENT', 'PREPARED_DISH')),
    CONSTRAINT ck_items_product_kind CHECK (
        (kind = 'INGREDIENT' AND product_id IS NOT NULL)
        OR (kind = 'PREPARED_DISH' AND product_id IS NULL)
    ),
    CONSTRAINT ck_items_expiry_source CHECK (
        expiry_source IS NULL OR expiry_source IN ('PRINTED', 'RULE', 'USER')
    ),
    CONSTRAINT ck_items_expiry_pair CHECK ((expires_on IS NULL) = (expiry_source IS NULL)),
    CONSTRAINT ck_items_portions CHECK (portions IS NULL OR portions > 0),
    CONSTRAINT ck_items_recipe_ref CHECK (recipe_ref IS NULL OR length(btrim(recipe_ref)) > 0)
);

CREATE INDEX idx_items_household_updated ON inventory_items (household_id, updated_at);
CREATE INDEX idx_items_household_location
    ON inventory_items (household_id, location)
    WHERE deleted_at IS NULL;
CREATE INDEX idx_items_product
    ON inventory_items (product_id)
    WHERE product_id IS NOT NULL AND deleted_at IS NULL;

-- Historial de un lote: solo inserción, nunca se edita ni se borra
-- lógicamente. quantity_delta es negativo en CONSUME/DISCARD, positivo en
-- ADD, y puede ser 0 en ADJUST (si solo cambió la caducidad o la ubicación).
CREATE TABLE inventory_movements (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    household_id   UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    item_id        UUID NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
    user_id        UUID REFERENCES users(id) ON DELETE SET NULL,
    type           VARCHAR(16) NOT NULL,
    quantity_delta NUMERIC(12,3),
    from_location  VARCHAR(16),
    to_location    VARCHAR(16),
    reason         VARCHAR(255),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_movements_type CHECK (
        type IN ('ADD', 'CONSUME', 'DISCARD', 'MOVE', 'OPEN', 'THAW', 'ADJUST')
    ),
    CONSTRAINT ck_movements_from_location CHECK (
        from_location IS NULL OR from_location IN ('PANTRY', 'FRIDGE', 'FREEZER')
    ),
    CONSTRAINT ck_movements_to_location CHECK (
        to_location IS NULL OR to_location IN ('PANTRY', 'FRIDGE', 'FREEZER')
    ),
    CONSTRAINT ck_movements_reason CHECK (reason IS NULL OR length(btrim(reason)) > 0),
    CONSTRAINT ck_movements_quantity_type CHECK (
        (type IN ('ADD', 'CONSUME', 'DISCARD', 'ADJUST') AND quantity_delta IS NOT NULL)
        OR (type IN ('MOVE', 'OPEN', 'THAW') AND quantity_delta IS NULL)
    ),
    CONSTRAINT ck_movements_quantity_sign CHECK (
        (type = 'ADD' AND quantity_delta > 0)
        OR (type IN ('CONSUME', 'DISCARD') AND quantity_delta < 0)
        OR type = 'ADJUST'
        OR type IN ('MOVE', 'OPEN', 'THAW')
    ),
    CONSTRAINT ck_movements_move_locations CHECK (
        type <> 'MOVE'
        OR (from_location IS NOT NULL AND to_location IS NOT NULL AND from_location <> to_location)
    ),
    CONSTRAINT ck_movements_discard_reason CHECK (type <> 'DISCARD' OR reason IS NOT NULL)
);

CREATE INDEX idx_movements_item_created ON inventory_movements (item_id, created_at DESC);
CREATE INDEX idx_movements_household_created ON inventory_movements (household_id, created_at);
