-- =====================================================================
-- MediTrack - authentication tables (Token Authentication assignment)
--
-- Runs automatically on the FIRST start of an empty PostgreSQL volume.
-- The application also applies the same idempotent DDL at startup
-- (app/src/infrastructure/db/authSchema.ts), so an existing volume is
-- upgraded without "docker compose down -v".
--
-- The session table "user_sessions" is created by connect-pg-simple.
-- =====================================================================

-- Users who signed in through Google, GitHub or Auth0 and the role MediTrack gives them.
CREATE TABLE IF NOT EXISTS federated_users (
    user_key        VARCHAR(200) PRIMARY KEY,           -- "<provider>|<subject>"
    provider        VARCHAR(20)  NOT NULL CONSTRAINT chk_fed_provider CHECK (provider IN ('google', 'github', 'auth0')),
    subject         VARCHAR(150) NOT NULL,
    email           VARCHAR(150),
    full_name       VARCHAR(150) NOT NULL,
    picture_url     VARCHAR(500),
    role            VARCHAR(20)  NOT NULL DEFAULT 'GUEST'
                    CONSTRAINT chk_fed_role CHECK (role IN ('ADMIN', 'DOCTOR', 'RECEPCIONISTA', 'GUEST')),
    is_active       BOOLEAN      NOT NULL DEFAULT TRUE,
    login_count     INT          NOT NULL DEFAULT 0,
    first_login_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    last_login_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT uq_fed_provider_subject UNIQUE (provider, subject)
);

-- Login sessions closed by a logout. Every local JWT carries the "sid" of its login
-- session; a token whose sid is listed here is rejected even if it has not expired yet.
CREATE TABLE IF NOT EXISTS revoked_login_sessions (
    sid         VARCHAR(64) PRIMARY KEY,
    user_key    VARCHAR(200) NOT NULL,
    revoked_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at  TIMESTAMPTZ NOT NULL
);
