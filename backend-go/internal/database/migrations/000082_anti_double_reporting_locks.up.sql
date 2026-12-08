-- ============================================================================
-- Migration 000082: Anti-Double-Reporting Locks untuk Komisi PIC Event &
--                   Rekap Potong Gaji HRD (Deduksi) + Indeks Percepatan Audit
-- 1. public.t_pic_commission_settlement: batch pencairan komisi PIC (KOM-YYMM-XXXXX)
-- 2. public.t_penjualan_master:
--    - pic_commission_settlement_id (mengunci faktur agar komisi PIC 0% double-payout)
--    - deduksi_reported_batch & deduksi_reported_at (mengunci faktur deduksi HRD)
-- 3. Indeks percepatan filter anti-double pada t_penjualan_master & t_penjualan_detail.
-- 100% additive & idempotent.
-- ============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS public.t_pic_commission_settlement (
    settlement_id         BIGSERIAL PRIMARY KEY,
    tenant_id             BIGINT NOT NULL DEFAULT 1,
    settlement_no         VARCHAR(40) NOT NULL UNIQUE,
    event_id              BIGINT NOT NULL,
    sales_id              BIGINT NOT NULL,
    period_start          DATE NOT NULL,
    period_end            DATE NOT NULL,
    tx_count              INTEGER NOT NULL DEFAULT 0,
    total_omzet           NUMERIC(18, 2) NOT NULL DEFAULT 0,
    own_supplier_omzet    NUMERIC(18, 2) NOT NULL DEFAULT 0,
    commissionable_omzet  NUMERIC(18, 2) NOT NULL DEFAULT 0,
    commission_percentage NUMERIC(6, 2) NOT NULL DEFAULT 0,
    commission_amount     NUMERIC(18, 2) NOT NULL DEFAULT 0,
    status                VARCHAR(20) NOT NULL DEFAULT 'PAID', -- PAID | VOIDED
    settled_by            VARCHAR(60),
    settled_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    voided_by             VARCHAR(60),
    voided_at             TIMESTAMPTZ,
    notes                 TEXT
);

CREATE INDEX IF NOT EXISTS idx_pic_comm_settlement_event_sales
    ON public.t_pic_commission_settlement (tenant_id, event_id, sales_id, status);

ALTER TABLE public.t_penjualan_master
    ADD COLUMN IF NOT EXISTS pic_commission_settlement_id BIGINT,
    ADD COLUMN IF NOT EXISTS deduksi_reported_batch       VARCHAR(40),
    ADD COLUMN IF NOT EXISTS deduksi_reported_at          TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_penjualan_master_pic_comm_stl
    ON public.t_penjualan_master (pic_commission_settlement_id)
    WHERE pic_commission_settlement_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_penjualan_master_deduksi_batch
    ON public.t_penjualan_master (deduksi_reported_batch)
    WHERE deduksi_reported_batch IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_penjualan_detail_supplier_stl
    ON public.t_penjualan_detail (supplier_settlement_id)
    WHERE supplier_settlement_id IS NOT NULL;

COMMIT;
