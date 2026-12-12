BEGIN;

DROP INDEX IF EXISTS public.idx_pic_comm_gl_pending;
ALTER TABLE public.t_pic_commission_settlement
    DROP COLUMN IF EXISTS gl_pay_posted_at,
    DROP COLUMN IF EXISTS gl_pay_posting_status,
    DROP COLUMN IF EXISTS gl_pay_journal_id,
    DROP COLUMN IF EXISTS gl_posted_at,
    DROP COLUMN IF EXISTS gl_posting_status,
    DROP COLUMN IF EXISTS gl_journal_id;

DROP INDEX IF EXISTS public.idx_event_pay_gl_pending;
ALTER TABLE public.t_event_payment_confirmation
    DROP COLUMN IF EXISTS gl_posted_at,
    DROP COLUMN IF EXISTS gl_posting_status,
    DROP COLUMN IF EXISTS gl_journal_id;

DROP INDEX IF EXISTS public.idx_scm_stl_gl_pending;
ALTER TABLE public.t_scm_supplier_settlement
    DROP COLUMN IF EXISTS gl_pay_posted_at,
    DROP COLUMN IF EXISTS gl_pay_posting_status,
    DROP COLUMN IF EXISTS gl_pay_journal_id,
    DROP COLUMN IF EXISTS gl_posted_at,
    DROP COLUMN IF EXISTS gl_posting_status,
    DROP COLUMN IF EXISTS gl_journal_id;

DROP INDEX IF EXISTS public.idx_scm_grn_gl_pending;
ALTER TABLE public.t_scm_goods_receipt
    DROP COLUMN IF EXISTS gl_posted_at,
    DROP COLUMN IF EXISTS gl_posting_status,
    DROP COLUMN IF EXISTS gl_journal_id;

COMMIT;