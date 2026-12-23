-- Notificaciones: preferencias por usuario/hogar y registro de envíos (tramo 3c).
--
-- notification_preferences guarda los ajustes personales de cada miembro en cada
-- hogar (PK compuesta user_id + household_id). Si no hay fila, los valores por
-- defecto son 3 días de antelación, resumen diario desactivado y 09:00.
--
-- notification_log registra cada aviso enviado para que el job sea idempotente
-- ante reintentos o ticks repetidos: un aviso EXPIRING por usuario/lote/día y un
-- DAILY_SUMMARY por usuario/día (más hogar). sent_on es la fecha local del hogar.

CREATE TABLE notification_preferences (
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    household_id        UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    days_before_default INTEGER NOT NULL DEFAULT 3,
    daily_summary       BOOLEAN NOT NULL DEFAULT false,
    summary_time        VARCHAR(5) NOT NULL DEFAULT '09:00',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, household_id),
    CONSTRAINT ck_notification_preferences_days
        CHECK (days_before_default BETWEEN 1 AND 30),
    CONSTRAINT ck_notification_preferences_summary_time
        CHECK (summary_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
);

CREATE INDEX idx_notification_preferences_household
    ON notification_preferences (household_id);

CREATE TABLE notification_log (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    item_id      UUID REFERENCES inventory_items(id) ON DELETE CASCADE,
    kind         VARCHAR(16) NOT NULL,
    sent_on      DATE NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_notification_log_kind
        CHECK (kind IN ('EXPIRING', 'DAILY_SUMMARY')),
    CONSTRAINT ck_notification_log_item_kind
        CHECK (
            (kind = 'EXPIRING' AND item_id IS NOT NULL)
            OR (kind = 'DAILY_SUMMARY' AND item_id IS NULL)
        )
);

CREATE UNIQUE INDEX uq_notification_log_expiring
    ON notification_log (user_id, household_id, item_id, sent_on)
    WHERE kind = 'EXPIRING';

CREATE UNIQUE INDEX uq_notification_log_daily_summary
    ON notification_log (user_id, household_id, sent_on)
    WHERE kind = 'DAILY_SUMMARY';

CREATE INDEX idx_notification_log_household_sent_on
    ON notification_log (household_id, sent_on);
