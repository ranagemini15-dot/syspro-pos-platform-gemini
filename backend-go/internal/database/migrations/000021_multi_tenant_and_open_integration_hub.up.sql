BEGIN;

-- ==============================================================================
-- 1. OPEN INTEGRATION HUB — REGISTRY KLIEN EKSTERNAL MULTI-TENANT
--    (docs/02-api-integrations/open-integration-hub-hris.md)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.t_integration_clients (
    client_id       SERIAL PRIMARY KEY,
    tenant_id       BIGINT NOT NULL REFERENCES public.t_org_tenant(tenant_id),
    client_code     VARCHAR(50) NOT NULL UNIQUE,
    client_name     VARCHAR(120) NOT NULL,
    system_type     VARCHAR(30) NOT NULL DEFAULT 'HRIS',
    api_key_prefix  VARCHAR(16) NOT NULL,
    api_key_hash    TEXT NOT NULL,
    scopes          TEXT[] NOT NULL DEFAULT ARRAY['hris:write'],
    webhook_url     TEXT,
    webhook_secret  TEXT,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    last_used_at    TIMESTAMP WITH TIME ZONE,
    created_by      VARCHAR(64),
    created_at      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_t_integration_clients_tenant
    ON public.t_integration_clients (tenant_id, is_active);

-- ==============================================================================
-- 2. OPEN INTEGRATION HUB — AUDIT LOG & IDEMPOTENCY PER TENANT
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.t_integration_logs (
    log_id            BIGSERIAL PRIMARY KEY,
    tenant_id         BIGINT NOT NULL REFERENCES public.t_org_tenant(tenant_id),
    client_code       VARCHAR(50) NOT NULL,
    idempotency_key   VARCHAR(120),
    direction         VARCHAR(15) NOT NULL DEFAULT 'INBOUND',
    endpoint          VARCHAR(200) NOT NULL,
    http_status       INT NOT NULL,
    total_received    INT NOT NULL DEFAULT 0,
    total_inserted    INT NOT NULL DEFAULT 0,
    total_updated     INT NOT NULL DEFAULT 0,
    total_deactivated INT NOT NULL DEFAULT 0,
    request_summary   JSONB,
    response_body     JSONB,
    error_message     TEXT,
    created_at        TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_t_integration_logs_client_idem
    ON public.t_integration_logs (tenant_id, client_code, idempotency_key)
    WHERE idempotency_key IS NOT NULL AND idempotency_key <> '';

CREATE INDEX IF NOT EXISTS idx_t_integration_logs_tenant_created
    ON public.t_integration_logs (tenant_id, created_at DESC);

-- ==============================================================================
-- 3. METADATA SINKRONISASI HRIS & TENANT PADA public.t_customer
-- ==============================================================================
ALTER TABLE public.t_customer
    ADD COLUMN IF NOT EXISTS tenant_id BIGINT REFERENCES public.t_org_tenant(tenant_id),
    ADD COLUMN IF NOT EXISTS sync_source VARCHAR(50),
    ADD COLUMN IF NOT EXISTS external_employee_id VARCHAR(80),
    ADD COLUMN IF NOT EXISTS last_synced_at TIMESTAMP WITH TIME ZONE;

CREATE INDEX IF NOT EXISTS idx_t_customer_tenant_employee_sync
    ON public.t_customer (tenant_id, is_employee, sync_source);

-- ==============================================================================
-- 4. EKSPANSI KOLOM ADITIF tenant_id PADA TABEL ORGANISASI & OPERASIONAL INTI
-- ==============================================================================
ALTER TABLE public.t_org_branch       ADD COLUMN IF NOT EXISTS tenant_id BIGINT REFERENCES public.t_org_tenant(tenant_id);
ALTER TABLE public.t_org_outlet       ADD COLUMN IF NOT EXISTS tenant_id BIGINT REFERENCES public.t_org_tenant(tenant_id);
ALTER TABLE public.t_pameran          ADD COLUMN IF NOT EXISTS tenant_id BIGINT REFERENCES public.t_org_tenant(tenant_id);
ALTER TABLE public.t_produk           ADD COLUMN IF NOT EXISTS tenant_id BIGINT REFERENCES public.t_org_tenant(tenant_id);
ALTER TABLE public.t_penjualan_master ADD COLUMN IF NOT EXISTS tenant_id BIGINT REFERENCES public.t_org_tenant(tenant_id);
ALTER TABLE public.t_sesi_kasir       ADD COLUMN IF NOT EXISTS tenant_id BIGINT REFERENCES public.t_org_tenant(tenant_id);
ALTER TABLE public.t_promotion        ADD COLUMN IF NOT EXISTS tenant_id BIGINT REFERENCES public.t_org_tenant(tenant_id);
ALTER TABLE public.t_event            ADD COLUMN IF NOT EXISTS tenant_id BIGINT REFERENCES public.t_org_tenant(tenant_id);
ALTER TABLE public.t_discount_rules   ADD COLUMN IF NOT EXISTS tenant_id BIGINT REFERENCES public.t_org_tenant(tenant_id);
ALTER TABLE public.t_audit_log        ADD COLUMN IF NOT EXISTS tenant_id BIGINT REFERENCES public.t_org_tenant(tenant_id);
ALTER TABLE public.t_system_log       ADD COLUMN IF NOT EXISTS tenant_id BIGINT REFERENCES public.t_org_tenant(tenant_id);

-- Backfill tenant_id dari hierarki organisasi / tenant default agar data eksisting terisolasi rapi
DO $$
DECLARE
  v_default_tenant BIGINT;
BEGIN
  SELECT MIN(tenant_id) INTO v_default_tenant FROM public.t_org_tenant;

  UPDATE public.t_org_branch b
     SET tenant_id = e.tenant_id
    FROM public.t_org_entity e
   INNER JOIN public.t_org_tenant t ON t.tenant_id = e.tenant_id
   WHERE b.entity_id = e.entity_id
     AND b.tenant_id IS NULL;

  UPDATE public.t_org_outlet o
     SET tenant_id = b.tenant_id
    FROM public.t_org_branch b
   INNER JOIN public.t_org_tenant t ON t.tenant_id = b.tenant_id
   WHERE o.branch_id = b.branch_id
     AND o.tenant_id IS NULL;

  IF v_default_tenant IS NOT NULL THEN
    UPDATE public.t_org_branch       SET tenant_id = v_default_tenant WHERE tenant_id IS NULL;
    UPDATE public.t_org_outlet       SET tenant_id = v_default_tenant WHERE tenant_id IS NULL;
    UPDATE public.t_pameran          SET tenant_id = v_default_tenant WHERE tenant_id IS NULL;
    UPDATE public.t_customer         SET tenant_id = v_default_tenant WHERE tenant_id IS NULL;
    UPDATE public.t_penjualan_master SET tenant_id = v_default_tenant WHERE tenant_id IS NULL;
    UPDATE public.t_sesi_kasir       SET tenant_id = v_default_tenant WHERE tenant_id IS NULL;
    UPDATE public.t_promotion        SET tenant_id = v_default_tenant WHERE tenant_id IS NULL;
    UPDATE public.t_event            SET tenant_id = v_default_tenant WHERE tenant_id IS NULL;
    UPDATE public.t_discount_rules   SET tenant_id = v_default_tenant WHERE tenant_id IS NULL;
    UPDATE public.t_audit_log        SET tenant_id = v_default_tenant WHERE tenant_id IS NULL;
    UPDATE public.t_system_log       SET tenant_id = v_default_tenant WHERE tenant_id IS NULL;

    -- Nonaktifkan sementara trigger normalisasi t_produk saat backfill tenant_id
    IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_t_produk_normalize' AND tgrelid = 'public.t_produk'::regclass) THEN
      ALTER TABLE public.t_produk DISABLE TRIGGER trg_t_produk_normalize;
      UPDATE public.t_produk SET tenant_id = v_default_tenant WHERE tenant_id IS NULL;
      ALTER TABLE public.t_produk ENABLE TRIGGER trg_t_produk_normalize;
    ELSE
      UPDATE public.t_produk SET tenant_id = v_default_tenant WHERE tenant_id IS NULL;
    END IF;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_t_org_branch_tenant       ON public.t_org_branch (tenant_id);
CREATE INDEX IF NOT EXISTS idx_t_org_outlet_tenant       ON public.t_org_outlet (tenant_id);
CREATE INDEX IF NOT EXISTS idx_t_pameran_tenant          ON public.t_pameran (tenant_id);
CREATE INDEX IF NOT EXISTS idx_t_produk_tenant           ON public.t_produk (tenant_id, status_aktif);
CREATE INDEX IF NOT EXISTS idx_t_penjualan_master_tenant ON public.t_penjualan_master (tenant_id, tanggal DESC);
CREATE INDEX IF NOT EXISTS idx_t_sesi_kasir_tenant       ON public.t_sesi_kasir (tenant_id, status_sesi);
CREATE INDEX IF NOT EXISTS idx_t_promotion_tenant        ON public.t_promotion (tenant_id, is_active);
CREATE INDEX IF NOT EXISTS idx_t_event_tenant            ON public.t_event (tenant_id, is_active);
CREATE INDEX IF NOT EXISTS idx_t_discount_rules_tenant   ON public.t_discount_rules (tenant_id, is_active);
CREATE INDEX IF NOT EXISTS idx_t_audit_log_tenant        ON public.t_audit_log (tenant_id);
CREATE INDEX IF NOT EXISTS idx_t_system_log_tenant       ON public.t_system_log (tenant_id, log_time DESC);

COMMIT;
