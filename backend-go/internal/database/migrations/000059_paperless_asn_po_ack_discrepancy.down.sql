BEGIN;

DROP INDEX IF EXISTS public.idx_t_scm_grn_asn;

ALTER TABLE public.t_scm_goods_receipt_item
  DROP COLUMN IF EXISTS discrepancy_photo_url,
  DROP COLUMN IF EXISTS discrepancy_note,
  DROP COLUMN IF EXISTS discrepancy_reason,
  DROP COLUMN IF EXISTS qty_damaged,
  DROP COLUMN IF EXISTS qty_expected,
  DROP COLUMN IF EXISTS asn_item_id;

ALTER TABLE public.t_scm_goods_receipt
  DROP COLUMN IF EXISTS discrepancy_summary,
  DROP COLUMN IF EXISTS has_discrepancy,
  DROP COLUMN IF EXISTS asn_no,
  DROP COLUMN IF EXISTS asn_id;

DROP TABLE IF EXISTS public.t_scm_asn_shipment_item;
DROP TABLE IF EXISTS public.t_scm_asn_shipment;

ALTER TABLE public.t_scm_purchase_order
  DROP COLUMN IF EXISTS supplier_ack_note,
  DROP COLUMN IF EXISTS supplier_eta_date,
  DROP COLUMN IF EXISTS supplier_ack_by,
  DROP COLUMN IF EXISTS supplier_ack_at,
  DROP COLUMN IF EXISTS supplier_ack_status;

COMMIT;
