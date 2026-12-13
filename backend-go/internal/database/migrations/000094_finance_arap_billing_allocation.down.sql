-- 000094_finance_arap_billing_allocation.down.sql
BEGIN;

DROP TABLE IF EXISTS public.t_fin_payment_allocation_line;
DROP TABLE IF EXISTS public.t_fin_payment_allocation;
DROP TABLE IF EXISTS public.t_fin_ap_bill_line;
DROP TABLE IF EXISTS public.t_fin_ap_bill;
DROP TABLE IF EXISTS public.t_fin_ar_invoice_line;
DROP TABLE IF EXISTS public.t_fin_ar_invoice;

DROP INDEX IF EXISTS public.idx_acc_open_item_scope;
ALTER TABLE public.t_acc_open_item DROP COLUMN IF EXISTS branch_id;

COMMIT;