-- 000093_org_scope_drilldown_foundation.down.sql
BEGIN;

DROP INDEX IF EXISTS public.idx_fin_voucher_scope_date;
DROP INDEX IF EXISTS public.idx_acc_jl_branch_outlet;
DROP INDEX IF EXISTS public.idx_acc_je_scope_date;

ALTER TABLE public.t_fin_cash_voucher_line DROP COLUMN IF EXISTS branch_id;
ALTER TABLE public.t_fin_cash_voucher DROP COLUMN IF EXISTS branch_id;

ALTER TABLE public.t_acc_journal_entry
    DROP COLUMN IF EXISTS counterparty_entity_id,
    DROP COLUMN IF EXISTS is_intercompany;

COMMIT;