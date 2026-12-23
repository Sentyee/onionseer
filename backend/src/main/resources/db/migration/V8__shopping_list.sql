-- Lista de la compra compartida (tramo 4b).
--
-- shopping_items es una tabla sincronizada: lleva household_id, created_at,
-- updated_at, updated_by y deleted_at. El borrado es lógico para propagarlo
-- por el pull; el borrado físico solo ocurre en cascada al borrar el hogar
-- (o un producto, aunque los productos se borran lógicamente desde la API).
--
-- Un ítem PENDING por producto como máximo: el índice único parcial impide
-- duplicados entre manuales y automáticos. Al pasar a BOUGHT sale del índice
-- (historial de solo lectura), por lo que un recálculo puede crear un nuevo
-- automático por el resto que falte.
--
-- BOUGHT exige bought_at y PENDING lo prohíbe. bought_by puede quedar NULL si
-- se borra la cuenta del usuario (ON DELETE SET NULL), igual que la auditoría.
-- AUTO_PRIORITY siempre pertenece a un producto (los automáticos se calculan
-- por producto); los manuales pueden no tener producto (texto libre).
CREATE TABLE shopping_items (
    id           UUID PRIMARY KEY,
    household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    product_id   UUID,
    name         VARCHAR(120) NOT NULL,
    quantity     NUMERIC(12,3) NOT NULL,
    unit         VARCHAR(8) NOT NULL,
    source       VARCHAR(16) NOT NULL,
    status       VARCHAR(16) NOT NULL,
    added_by     UUID REFERENCES users(id) ON DELETE SET NULL,
    bought_by    UUID REFERENCES users(id) ON DELETE SET NULL,
    bought_at    TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by   UUID REFERENCES users(id) ON DELETE SET NULL,
    deleted_at   TIMESTAMPTZ,
    CONSTRAINT fk_shopping_items_product_household FOREIGN KEY (product_id, household_id)
        REFERENCES products (id, household_id) ON DELETE CASCADE,
    CONSTRAINT ck_shopping_items_name CHECK (length(btrim(name)) > 0),
    CONSTRAINT ck_shopping_items_quantity CHECK (quantity > 0),
    CONSTRAINT ck_shopping_items_unit CHECK (
        unit IN ('UNIT', 'G', 'KG', 'ML', 'L')
    ),
    CONSTRAINT ck_shopping_items_source CHECK (
        source IN ('AUTO_PRIORITY', 'MANUAL', 'RECIPE', 'DIET_SUGGESTION')
    ),
    CONSTRAINT ck_shopping_items_status CHECK (status IN ('PENDING', 'BOUGHT')),
    CONSTRAINT ck_shopping_items_bought_at CHECK (
        (status = 'BOUGHT' AND bought_at IS NOT NULL)
        OR (status = 'PENDING' AND bought_at IS NULL)
    ),
    CONSTRAINT ck_shopping_items_auto_product CHECK (
        source <> 'AUTO_PRIORITY' OR product_id IS NOT NULL
    )
);

CREATE UNIQUE INDEX uq_shopping_items_pending_product
    ON shopping_items (product_id)
    WHERE status = 'PENDING' AND deleted_at IS NULL;

CREATE INDEX idx_shopping_items_household_updated
    ON shopping_items (household_id, updated_at);
