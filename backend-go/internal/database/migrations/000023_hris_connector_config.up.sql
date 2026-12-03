BEGIN;

CREATE TABLE IF NOT EXISTS public.t_hris_sync_config (
    tenant_id             BIGINT PRIMARY KEY REFERENCES public.t_org_tenant(tenant_id) ON DELETE CASCADE,
    enabled               BOOLEAN NOT NULL DEFAULT FALSE,
    source_system         VARCHAR(50) NOT NULL DEFAULT 'HRIS-VSU',
    db_host               VARCHAR(160) NOT NULL DEFAULT '',
    db_port               VARCHAR(10) NOT NULL DEFAULT '5432',
    db_name               VARCHAR(100) NOT NULL DEFAULT '',
    db_user               VARCHAR(80) NOT NULL DEFAULT '',
    db_password_enc       TEXT NOT NULL DEFAULT '',
    db_sslmode            VARCHAR(20) NOT NULL DEFAULT 'disable',
    entity_ids            VARCHAR(200) NOT NULL DEFAULT '',
    sync_interval_minutes INTEGER NOT NULL DEFAULT 30 CHECK (sync_interval_minutes >= 5),
    last_sync_at          TIMESTAMP WITH TIME ZONE,
    last_sync_status      VARCHAR(20),
    last_sync_message     TEXT,
    updated_by            VARCHAR(64),
    updated_at            TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

COMMIT;
