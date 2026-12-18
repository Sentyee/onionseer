-- Hogares, membresías e invitaciones (tramo 1b).
--
-- Estas tablas NO son datos sincronizados: no viajan en pull/push (no llevan
-- household_id propio, updated_by ni deleted_at). Por eso los borrados son
-- físicos y las FOREIGN KEY en cascada limpian lo que dependa de ellos.
--
-- ON DELETE en las claves ajenas a users:
--   * household_members.user_id  -> CASCADE: al borrar una cuenta desaparecen
--     sus membresías.
--   * invitations.created_by / used_by -> SET NULL: si el usuario se borra pero
--     el hogar sobrevive, las invitaciones no deben bloquear el borrado.
--   * refresh_tokens.user_id (V2) -> CASCADE: al borrar la cuenta desaparecen
--     todas sus sesiones en la misma transacción.

CREATE TABLE households (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name       VARCHAR(100) NOT NULL,
    currency   VARCHAR(3) NOT NULL DEFAULT 'EUR',
    timezone   VARCHAR(64) NOT NULL DEFAULT 'Europe/Madrid',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_households_name CHECK (length(btrim(name)) > 0),
    CONSTRAINT ck_households_currency CHECK (currency ~ '^[A-Z]{3}$')
);

-- Clave primaria compuesta: un usuario solo puede pertenecer una vez a cada
-- hogar. El índice por user_id sirve para listar "mis hogares" y para localizar
-- todas las membresías de una cuenta al borrarla.
CREATE TABLE household_members (
    household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role         VARCHAR(16) NOT NULL,
    joined_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (household_id, user_id),
    CONSTRAINT ck_household_members_role CHECK (role IN ('ADMIN', 'MEMBER'))
);

CREATE INDEX idx_household_members_user ON household_members (user_id);

-- Invitación de un solo uso con caducidad. El código se genera en el servidor
-- con SecureRandom y se guarda en mayúsculas (el CHECK impide minúsculas).
-- used_at + used_by se rellenan en un único UPDATE condicional para que dos
-- peticiones simultáneas no puedan consumir el mismo código.
CREATE TABLE household_invitations (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    household_id UUID NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    code         VARCHAR(32) NOT NULL,
    expires_at   TIMESTAMPTZ NOT NULL,
    created_by   UUID REFERENCES users(id) ON DELETE SET NULL,
    used_at      TIMESTAMPTZ,
    used_by      UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_household_invitations_code UNIQUE (code),
    CONSTRAINT ck_household_invitations_code_upper CHECK (code = upper(code))
);

CREATE INDEX idx_household_invitations_household ON household_invitations (household_id);
