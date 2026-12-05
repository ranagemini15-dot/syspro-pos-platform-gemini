BEGIN;

CREATE TABLE IF NOT EXISTS public.t_user_sessions (
    session_id     VARCHAR(64) PRIMARY KEY,
    tenant_id      BIGINT,
    user_id        BIGINT NOT NULL,
    user_name      VARCHAR(60) NOT NULL DEFAULT '',
    role_id        INTEGER NOT NULL DEFAULT 0,
    role_name      VARCHAR(80) NOT NULL DEFAULT '',
    device_id      VARCHAR(80) NOT NULL,
    terminal_id    VARCHAR(60) NOT NULL DEFAULT 'WEB-POS-01',
    computer_name  VARCHAR(120) NOT NULL DEFAULT '',
    ip_address     VARCHAR(64) NOT NULL DEFAULT '',
    user_agent     TEXT NOT NULL DEFAULT '',
    status         VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    login_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    logout_at      TIMESTAMPTZ,
    revoked_by     VARCHAR(60),
    revoke_reason  VARCHAR(255)
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user_status
    ON public.t_user_sessions (user_id, status, last_seen_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_sessions_tenant_status
    ON public.t_user_sessions (tenant_id, status, last_seen_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_sessions_device
    ON public.t_user_sessions (user_id, device_id, status);

COMMIT;