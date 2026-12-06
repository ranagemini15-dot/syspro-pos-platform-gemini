-- 000052_terminal_device_allowlist.up.sql
-- Lapis 1 Keamanan POS Enterprise: Device Allowlist pada t_terminal + Kode Aktivasi 6-Karakter

BEGIN;

ALTER TABLE public.t_terminal
    ADD COLUMN IF NOT EXISTS device_id          VARCHAR(80),
    ADD COLUMN IF NOT EXISTS device_status      VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    ADD COLUMN IF NOT EXISTS enrollment_method  VARCHAR(30) NOT NULL DEFAULT 'MANUAL',
    ADD COLUMN IF NOT EXISTS approved_by        VARCHAR(60),
    ADD COLUMN IF NOT EXISTS approved_at        TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS revoked_by         VARCHAR(60),
    ADD COLUMN IF NOT EXISTS revoked_at         TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS revoke_reason      VARCHAR(200),
    ADD COLUMN IF NOT EXISTS user_agent         TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_t_terminal_device_id
    ON public.t_terminal (device_id)
    WHERE device_id IS NOT NULL AND BTRIM(device_id) <> '';

CREATE INDEX IF NOT EXISTS idx_t_terminal_device_status
    ON public.t_terminal (device_status, is_active);

CREATE TABLE IF NOT EXISTS public.t_terminal_pairing_codes (
    code_id            BIGSERIAL PRIMARY KEY,
    tenant_id          BIGINT NOT NULL DEFAULT 1,
    outlet_id          BIGINT NOT NULL REFERENCES public.t_org_outlet(outlet_id) ON DELETE CASCADE,
    pairing_code       VARCHAR(16) NOT NULL UNIQUE,
    terminal_prefix    VARCHAR(30) NOT NULL DEFAULT 'KASIR',
    note               VARCHAR(150) NOT NULL DEFAULT '',
    created_by         VARCHAR(60) NOT NULL DEFAULT '',
    expires_at         TIMESTAMPTZ NOT NULL,
    used_at            TIMESTAMPTZ NULL,
    used_by_device_id  VARCHAR(80) NULL,
    used_terminal_id   INTEGER NULL,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_terminal_pairing_active
    ON public.t_terminal_pairing_codes (pairing_code, expires_at)
    WHERE used_at IS NULL;

-- Mode awal aman: AUDIT_ONLY (mencatat perangkat tak terdaftar tanpa memblokir operasional kasir)
INSERT INTO public.t_app_config (config_key, config_value)
SELECT 'pos.device_allowlist_mode', 'AUDIT_ONLY'
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_app_config WHERE config_key = 'pos.device_allowlist_mode'
);

COMMIT;