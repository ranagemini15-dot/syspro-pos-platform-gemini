BEGIN;

DROP INDEX IF EXISTS public.idx_t_penjualan_detail_supplier_settlement;
ALTER TABLE public.t_penjualan_detail
  DROP COLUMN IF EXISTS supplier_settlement_id;

DROP TABLE IF EXISTS public.t_scm_supplier_settlement_line;
DROP TABLE IF EXISTS public.t_scm_supplier_settlement;

COMMIT;
