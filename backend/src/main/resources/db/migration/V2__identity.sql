-- Identidad y sesión (tramo 1a).
--
-- Estas tablas NO son datos del hogar, por eso no llevan household_id,
-- updated_by ni deleted_at: no viajan en la sincronización pull/push.
-- Sí guardamos created_at/updated_at para auditoría y para saber cuándo
-- se vio por última vez un dispositivo.

-- La cuenta. El email se guarda siempre en minúsculas: así el índice único
-- funciona como si fuera case-insensitive sin necesitar la extensión CITEXT.
-- El CHECK impide que se cuele un email en mayúsculas desde cualquier cliente.
CREATE TABLE users (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email         VARCHAR(255) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    display_name  VARCHAR(100) NOT NULL,
    locale        VARCHAR(2) NOT NULL DEFAULT 'es',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_users_email UNIQUE (email),
    CONSTRAINT ck_users_email_lowercase CHECK (email = lower(email)),
    CONSTRAINT ck_users_locale CHECK (locale IN ('es', 'en'))
);

-- Perfil dietético: una fila como máximo por usuario, así que la propia
-- clave foránea es la PRIMARY KEY (relación uno a uno).
-- diet_type se deja sin CHECK porque en la documentación no están definidos
-- los valores admitidos; se añadirá el CHECK en cuanto se decidan (Paso 7).
-- PostgreSQL 16 trae gen_random_uuid() en el núcleo, sin extensiones.
CREATE TABLE user_dietary_profile (
    user_id   UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    diet_type VARCHAR(32),
    allergies TEXT[] NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Refresh tokens. Guardamos SOLO el hash SHA-256 del token (64 hex), nunca
-- el token en claro: si se filtra la base de datos, no sirve para iniciar
-- sesión. revoked permite rotar (revocar el anterior al emitir uno nuevo)
-- y detectar reuso (si nos llega un token ya revocado, se revocan los activos
-- del usuario).
CREATE TABLE refresh_tokens (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(64) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked    BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_refresh_tokens_hash UNIQUE (token_hash)
);

CREATE INDEX idx_refresh_tokens_user ON refresh_tokens (user_id);
CREATE INDEX idx_refresh_tokens_expires ON refresh_tokens (expires_at);

-- Un mismo usuario puede tener varios móviles. La restricción compuesta
-- permite hacer un upsert al volver a registrar el mismo dispositivo y
-- evita duplicados por reintentos de red. Los endpoints se cablean en Fase 3
-- (cuando se añada FCM), pero la tabla se crea ahora con el resto de identidad.
CREATE TABLE device_tokens (
    id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    fcm_token VARCHAR(512) NOT NULL,
    last_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_device_tokens_user_fcm UNIQUE (user_id, fcm_token)
);
