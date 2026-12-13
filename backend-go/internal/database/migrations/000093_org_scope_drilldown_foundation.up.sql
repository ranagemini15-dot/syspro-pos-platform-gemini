-- 000093_org_scope_drilldown_foundation.up.sql
-- Pondasi Scope Hierarkis 4-Level (Holding -> Entity -> Branch -> Outlet),
-- Kesiapan Konsolidasi Intercompany (PSAK 110), Indeks Drill-Down, & Backfill Dimensi GL.

BEGIN;

-- 1. Penanda Intercompany pada Jurnal GL (PSAK 110 Consolidation Readiness)
ALTER TABLE public.t_acc_journal_entry
    ADD COLUMN IF NOT EXISTS is_intercompany        BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS counterparty_entity_id BIGINT;

-- 2. Dimensi branch_id pada Modul Kas & Bank (000092)
ALTER TABLE public.t_fin_cash_voucher
    ADD COLUMN IF NOT EXISTS branch_id BIGINT;

ALTER TABLE public.t_fin_cash_voucher_line
    ADD COLUMN IF NOT EXISTS branch_id BIGINT;

-- 3. Indeks Komposit untuk Drill-Down Cepat (Holding -> Entity -> Branch -> Outlet)
CREATE INDEX IF NOT EXISTS idx_acc_je_scope_date
    ON public.t_acc_journal_entry (tenant_id, entity_id, branch_id, outlet_id, journal_date)
    WHERE status IN ('POSTED', 'REVERSED');

CREATE INDEX IF NOT EXISTS idx_acc_jl_branch_outlet
    ON public.t_acc_journal_line (branch_id, outlet_id)
    WHERE branch_id IS NOT NULL OR outlet_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_fin_voucher_scope_date
    ON public.t_fin_cash_voucher (entity_id, branch_id, outlet_id, voucher_date DESC);

-- 4. Backfill branch_id dari t_org_outlet bila outlet_id sudah terisi
UPDATE public.t_acc_journal_entry j
SET branch_id = o.branch_id
FROM public.t_org_outlet o
WHERE j.outlet_id = o.outlet_id
  AND j.branch_id IS NULL
  AND o.branch_id IS NOT NULL;

UPDATE public.t_acc_journal_line l
SET branch_id = o.branch_id
FROM public.t_org_outlet o
WHERE l.outlet_id = o.outlet_id
  AND l.branch_id IS NULL
  AND o.branch_id IS NOT NULL;

UPDATE public.t_fin_cash_voucher v
SET branch_id = o.branch_id
FROM public.t_org_outlet o
WHERE v.outlet_id = o.outlet_id
  AND v.branch_id IS NULL
  AND o.branch_id IS NOT NULL;

UPDATE public.t_fin_cash_voucher_line l
SET branch_id = o.branch_id
FROM public.t_org_outlet o
WHERE l.outlet_id = o.outlet_id
  AND l.branch_id IS NULL
  AND o.branch_id IS NOT NULL;

-- 5. Backfill aman outlet_id & branch_id pada jurnal POS_SALE historis dari t_penjualan_master
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 't_penjualan_master' AND column_name = 'kode_cabang'
    ) THEN
        UPDATE public.t_acc_journal_entry j
        SET outlet_id = o.outlet_id,
            branch_id = COALESCE(j.branch_id, o.branch_id)
        FROM public.t_penjualan_master pm
        INNER JOIN public.t_org_outlet o
                ON UPPER(BTRIM(COALESCE(o.outlet_code, ''))) = UPPER(BTRIM(COALESCE(pm.kode_cabang, '')))
        WHERE j.source_module = 'POS_SALE'
          AND j.source_doc_no = pm.kode_penjualan
          AND j.outlet_id IS NULL;
    END IF;
END $$;

-- 6. Propagasi branch_id & outlet_id dari header jurnal ke baris jurnal yang masih NULL
UPDATE public.t_acc_journal_line l
SET branch_id = COALESCE(l.branch_id, j.branch_id),
    outlet_id = COALESCE(l.outlet_id, j.outlet_id)
FROM public.t_acc_journal_entry j
WHERE l.journal_id = j.journal_id
  AND (
      (l.branch_id IS NULL AND j.branch_id IS NOT NULL)
      OR (l.outlet_id IS NULL AND j.outlet_id IS NOT NULL)
  );

COMMIT;