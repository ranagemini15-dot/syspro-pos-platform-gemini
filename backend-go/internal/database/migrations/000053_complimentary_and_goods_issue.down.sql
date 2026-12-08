BEGIN;

DROP INDEX IF EXISTS public.idx_goods_issue_detail_supplier_open;
DROP INDEX IF EXISTS public.idx_goods_issue_detail_issue;
DROP INDEX IF EXISTS public.idx_goods_issue_master_filter;
DROP TABLE IF EXISTS public.t_goods_issue_detail;
DROP TABLE IF EXISTS public.t_goods_issue_master;

DROP INDEX IF EXISTS public.idx_penjualan_detail_complimentary;
ALTER TABLE public.t_penjualan_detail
  DROP CONSTRAINT IF EXISTS chk_penjualan_detail_cost_bearer,
  DROP CONSTRAINT IF EXISTS chk_penjualan_detail_comp_reason,
  DROP COLUMN IF EXISTS hpp_snapshot,
  DROP COLUMN IF EXISTS complimentary_note,
  DROP COLUMN IF EXISTS complimentary_approved_by,
  DROP COLUMN IF EXISTS cost_bearer,
  DROP COLUMN IF EXISTS complimentary_reason,
  DROP COLUMN IF EXISTS is_complimentary;

COMMIT;