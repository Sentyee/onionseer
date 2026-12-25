-- Tickets, tiendas y observaciones de precio (tramo 7b).
--
-- Los tickets se crean desde la app con un UUID de cliente y quedan en
-- PENDING_REVIEW hasta que el usuario revisa y confirma. Las observaciones de
-- precio solo se crean al confirmar; si el ticket se borra logicamente se
-- eliminan sus observaciones. La imagen del ticket nunca llega al servidor:
-- solo se guarda el texto OCR.

CREATE TABLE stores (
    id              UUID PRIMARY KEY,
    household_id    UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    name            VARCHAR(120) NOT NULL,
    normalized_name VARCHAR(120) NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_stores_household_normalized UNIQUE (household_id, normalized_name),
    CONSTRAINT ck_stores_name CHECK (length(btrim(name)) > 0),
    CONSTRAINT ck_stores_normalized_name CHECK (length(btrim(normalized_name)) > 0)
);

CREATE TABLE receipts (
    id            UUID PRIMARY KEY,
    household_id  UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    store_id      UUID REFERENCES stores(id) ON DELETE SET NULL,
    purchased_at  DATE,
    total         NUMERIC(10,2),
    raw_ocr_text  TEXT NOT NULL,
    status        VARCHAR(20) NOT NULL DEFAULT 'PENDING_REVIEW',
    parser_key    VARCHAR(40),
    uploaded_by   UUID REFERENCES users(id) ON DELETE SET NULL,
    confirmed_by  UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    confirmed_at  TIMESTAMPTZ,
    deleted_at    TIMESTAMPTZ,
    CONSTRAINT ck_receipts_total CHECK (total IS NULL OR total > 0),
    CONSTRAINT ck_receipts_raw_text CHECK (
        char_length(raw_ocr_text) BETWEEN 1 AND 20000
        AND char_length(btrim(raw_ocr_text)) > 0
    ),
    CONSTRAINT ck_receipts_status CHECK (status IN ('PENDING_REVIEW', 'CONFIRMED')),
    CONSTRAINT ck_receipts_confirmed CHECK (
        (status = 'CONFIRMED'
            AND store_id IS NOT NULL
            AND purchased_at IS NOT NULL
            AND total IS NOT NULL
            AND confirmed_at IS NOT NULL)
        OR (status = 'PENDING_REVIEW' AND confirmed_at IS NULL AND confirmed_by IS NULL)
    )
);

CREATE INDEX idx_receipts_household_updated ON receipts (household_id, updated_at);
CREATE INDEX idx_receipts_household_status ON receipts (household_id, status);

CREATE TABLE receipt_lines (
    id                 UUID PRIMARY KEY,
    receipt_id         UUID NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
    line_no            INTEGER NOT NULL,
    raw_text           TEXT,
    parsed_name        VARCHAR(200) NOT NULL,
    quantity           NUMERIC(12,3) NOT NULL,
    unit               VARCHAR(10) NOT NULL,
    unit_price         NUMERIC(10,2),
    total_price        NUMERIC(10,2) NOT NULL,
    matched_product_id UUID REFERENCES products(id) ON DELETE SET NULL,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by         UUID REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT uq_receipt_lines_receipt_line_no UNIQUE (receipt_id, line_no),
    CONSTRAINT ck_receipt_lines_line_no CHECK (line_no > 0),
    CONSTRAINT ck_receipt_lines_name CHECK (length(btrim(parsed_name)) > 0),
    CONSTRAINT ck_receipt_lines_quantity CHECK (quantity > 0),
    CONSTRAINT ck_receipt_lines_unit CHECK (unit IN ('UNIT', 'G', 'KG', 'ML', 'L')),
    CONSTRAINT ck_receipt_lines_unit_price CHECK (unit_price IS NULL OR unit_price >= 0),
    CONSTRAINT ck_receipt_lines_total_price CHECK (total_price > 0)
);

CREATE INDEX idx_receipt_lines_receipt ON receipt_lines (receipt_id);

CREATE TABLE price_observations (
    id               UUID PRIMARY KEY,
    household_id     UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    product_id       UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    store_id         UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    receipt_line_id  UUID NOT NULL UNIQUE REFERENCES receipt_lines(id) ON DELETE CASCADE,
    observed_on      DATE NOT NULL,
    unit_price       NUMERIC(10,2) NOT NULL,
    normalized_price NUMERIC(12,4) NOT NULL,
    base_unit        VARCHAR(10) NOT NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_price_observations_unit_price CHECK (unit_price >= 0),
    CONSTRAINT ck_price_observations_normalized_price CHECK (normalized_price >= 0),
    CONSTRAINT ck_price_observations_base_unit CHECK (base_unit IN ('KG', 'L', 'UNIT'))
);

CREATE INDEX idx_price_observations_household_product_date
    ON price_observations (household_id, product_id, observed_on);
