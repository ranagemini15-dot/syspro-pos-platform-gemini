BEGIN;

DROP INDEX IF EXISTS public.idx_t_user_supplier_code;

ALTER TABLE public.t_user
  DROP COLUMN IF EXISTS supplier_sub_role,
  DROP COLUMN IF EXISTS supplier_code;

ALTER TABLE public.t_suplier
  DROP COLUMN IF EXISTS min_order_qty,
  DROP COLUMN IF EXISTS payment_terms_days,
  DROP COLUMN IF EXISTS lead_time_days,
  DROP COLUMN IF EXISTS portal_show_retail_price,
  DROP COLUMN IF EXISTS portal_enabled,
  DROP COLUMN IF EXISTS business_model;

DELETE FROM public.t_user_role WHERE role_id = 10 AND role_name = 'B2B Supplier Portal';

COMMIT;
