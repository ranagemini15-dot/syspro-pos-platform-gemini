BEGIN;

DROP INDEX IF EXISTS public.idx_penjualan_detail_supplier_stl;
DROP INDEX IF EXISTS public.idx_penjualan_master_deduksi_batch;
DROP INDEX IF EXISTS public.idx_penjualan_master_pic_comm_stl;

ALTER TABLE public.t_penjualan_master
    DROP COLUMN IF EXISTS deduksi_reported_at,
    DROP COLUMN IF EXISTS deduksi_reported_batch,
    DROP COLUMN IF EXISTS pic_commission_settlement_id;

DROP TABLE IF EXISTS public.t_pic_commission_settlement;

COMMIT;
