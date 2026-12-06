BEGIN;

ALTER TABLE public.t_scm_supplier_settlement_line
  DROP COLUMN IF EXISTS line_payable;

ALTER TABLE public.t_scm_supplier_settlement
  DROP COLUMN IF EXISTS gross_payable_amount,
  DROP COLUMN IF EXISTS store_margin_amount,
  DROP COLUMN IF EXISTS margin_pct,
  DROP COLUMN IF EXISTS calc_basis;

ALTER TABLE public.t_suplier
  DROP COLUMN IF EXISTS consignment_margin_pct,
  DROP COLUMN IF EXISTS settlement_calc_basis;

COMMIT;
