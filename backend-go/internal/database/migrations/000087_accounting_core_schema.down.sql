BEGIN;

DROP INDEX IF EXISTS public.idx_pjl_master_gl_pending;

DO $$
BEGIN
    IF to_regclass('public.t_penjualan_master') IS NOT NULL THEN
        ALTER TABLE public.t_penjualan_master
            DROP COLUMN IF EXISTS gl_journal_id,
            DROP COLUMN IF EXISTS gl_posting_status,
            DROP COLUMN IF EXISTS gl_posted_at;
    END IF;
    IF to_regclass('public.t_goods_issue_master') IS NOT NULL THEN
        ALTER TABLE public.t_goods_issue_master
            DROP COLUMN IF EXISTS gl_journal_id,
            DROP COLUMN IF EXISTS gl_posting_status,
            DROP COLUMN IF EXISTS gl_posted_at;
    END IF;
    IF to_regclass('public.t_store_eod_closings') IS NOT NULL THEN
        ALTER TABLE public.t_store_eod_closings
            DROP COLUMN IF EXISTS gl_journal_id,
            DROP COLUMN IF EXISTS gl_posting_status,
            DROP COLUMN IF EXISTS gl_posted_at;
    END IF;
    IF to_regclass('public.t_event_deposit') IS NOT NULL THEN
        ALTER TABLE public.t_event_deposit
            DROP COLUMN IF EXISTS gl_journal_id,
            DROP COLUMN IF EXISTS gl_posting_status,
            DROP COLUMN IF EXISTS gl_posted_at;
    END IF;
END $$;

DROP TABLE IF EXISTS public.t_acc_reconciliation CASCADE;
DROP TABLE IF EXISTS public.t_acc_open_item CASCADE;
DROP TABLE IF EXISTS public.t_acc_period_balance CASCADE;
DROP TABLE IF EXISTS public.t_acc_journal_line CASCADE;
DROP TABLE IF EXISTS public.t_acc_journal_entry CASCADE;
DROP TABLE IF EXISTS public.t_acc_period CASCADE;
DROP TABLE IF EXISTS public.t_acc_mapping CASCADE;
DROP TABLE IF EXISTS public.t_acc_coa CASCADE;

COMMIT;