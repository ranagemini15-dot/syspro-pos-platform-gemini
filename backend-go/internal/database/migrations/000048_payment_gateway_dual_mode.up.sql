-- 000048_payment_gateway_dual_mode.up.sql
-- Multi-tenant Dual-Mode Payment Gateway (LOCAL vs GATEWAY per metode pembayaran)

CREATE TABLE IF NOT EXISTS public.t_payment_gateway_config (
    config_id                        BIGSERIAL PRIMARY KEY,
    tenant_id                        BIGINT NOT NULL DEFAULT 1,
    outlet_id                        BIGINT NULL,
    is_enabled                       BOOLEAN NOT NULL DEFAULT FALSE,
    provider                         VARCHAR(30) NOT NULL DEFAULT 'SIMULATOR',
    environment                      VARCHAR(20) NOT NULL DEFAULT 'SANDBOX',
    merchant_id                      VARCHAR(120) NOT NULL DEFAULT '',
    client_key                       VARCHAR(255) NOT NULL DEFAULT '',
    server_key_enc                   TEXT NOT NULL DEFAULT '',
    webhook_secret_enc               TEXT NOT NULL DEFAULT '',
    channel_modes                    JSONB NOT NULL DEFAULT '{"qris":"LOCAL","credit_card":"LOCAL","debit_card":"LOCAL","ewallet":"LOCAL"}'::jsonb,
    expiry_minutes                   INTEGER NOT NULL DEFAULT 15,
    auto_finalize                    BOOLEAN NOT NULL DEFAULT TRUE,
    allow_supervisor_local_fallback  BOOLEAN NOT NULL DEFAULT TRUE,
    updated_by                       VARCHAR(60) NOT NULL DEFAULT '',
    created_at                       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_pg_config_tenant_outlet
    ON public.t_payment_gateway_config (tenant_id, COALESCE(outlet_id, 0));

CREATE TABLE IF NOT EXISTS public.t_payment_gateway_tx (
    intent_id        BIGSERIAL PRIMARY KEY,
    reference_id     VARCHAR(80) NOT NULL UNIQUE,
    tenant_id        BIGINT NOT NULL DEFAULT 1,
    outlet_id        BIGINT NULL,
    kode_cabang      VARCHAR(50) NOT NULL DEFAULT '',
    terminal_id      VARCHAR(60) NOT NULL DEFAULT '',
    kode_penjualan   VARCHAR(60) NULL,
    provider         VARCHAR(30) NOT NULL,
    environment      VARCHAR(20) NOT NULL DEFAULT 'SANDBOX',
    payment_method   VARCHAR(30) NOT NULL,
    channel          VARCHAR(40) NOT NULL DEFAULT '',
    amount           NUMERIC(15,2) NOT NULL,
    currency         VARCHAR(10) NOT NULL DEFAULT 'IDR',
    status           VARCHAR(25) NOT NULL DEFAULT 'PENDING',
    provider_tx_id   VARCHAR(120) NOT NULL DEFAULT '',
    qr_string        TEXT NOT NULL DEFAULT '',
    payment_url      TEXT NOT NULL DEFAULT '',
    va_number        VARCHAR(80) NOT NULL DEFAULT '',
    customer_name    VARCHAR(120) NOT NULL DEFAULT '',
    customer_phone   VARCHAR(40) NOT NULL DEFAULT '',
    expires_at       TIMESTAMPTZ NULL,
    paid_at          TIMESTAMPTZ NULL,
    raw_response     JSONB NOT NULL DEFAULT '{}'::jsonb,
    raw_webhook      JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_by       VARCHAR(60) NOT NULL DEFAULT '',
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pg_tx_cabang_created
    ON public.t_payment_gateway_tx (kode_cabang, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_pg_tx_status_created
    ON public.t_payment_gateway_tx (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_pg_tx_kode_penjualan
    ON public.t_payment_gateway_tx (kode_penjualan)
    WHERE kode_penjualan IS NOT NULL;