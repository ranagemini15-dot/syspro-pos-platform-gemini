BEGIN;

-- 1. Pembelian / Goods Receipt (GRN)
ALTER TABLE public.t_scm_goods_receipt
    ADD COLUMN IF NOT EXISTS gl_journal_id      BIGINT,
    ADD COLUMN IF NOT EXISTS gl_posting_status  VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    ADD COLUMN IF NOT EXISTS gl_posted_at       TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_scm_grn_gl_pending
    ON public.t_scm_goods_receipt (grn_date, status)
    WHERE gl_posting_status = 'PENDING';

-- 2. Konsinyasi / Settlement Supplier (Akrual + Pelunasan)
ALTER TABLE public.t_scm_supplier_settlement
    ADD COLUMN IF NOT EXISTS gl_journal_id          BIGINT,
    ADD COLUMN IF NOT EXISTS gl_posting_status      VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    ADD COLUMN IF NOT EXISTS gl_posted_at           TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS gl_pay_journal_id      BIGINT,
    ADD COLUMN IF NOT EXISTS gl_pay_posting_status  VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    ADD COLUMN IF NOT EXISTS gl_pay_posted_at       TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_scm_stl_gl_pending
    ON public.t_scm_supplier_settlement (status)
    WHERE gl_posting_status = 'PENDING' OR gl_pay_posting_status = 'PENDING';

-- 3. Konfirmasi Pembayaran DP Event
ALTER TABLE public.t_event_payment_confirmation
    ADD COLUMN IF NOT EXISTS gl_journal_id      BIGINT,
    ADD COLUMN IF NOT EXISTS gl_posting_status  VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    ADD COLUMN IF NOT EXISTS gl_posted_at       TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_event_pay_gl_pending
    ON public.t_event_payment_confirmation (verification_status)
    WHERE gl_posting_status = 'PENDING';

-- 4. Settlement Komisi PIC Event (Akrual + Pelunasan)
ALTER TABLE public.t_pic_commission_settlement
    ADD COLUMN IF NOT EXISTS gl_journal_id          BIGINT,
    ADD COLUMN IF NOT EXISTS gl_posting_status      VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    ADD COLUMN IF NOT EXISTS gl_posted_at           TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS gl_pay_journal_id      BIGINT,
    ADD COLUMN IF NOT EXISTS gl_pay_posting_status  VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    ADD COLUMN IF NOT EXISTS gl_pay_posted_at       TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_pic_comm_gl_pending
    ON public.t_pic_commission_settlement (status)
    WHERE gl_posting_status = 'PENDING' OR gl_pay_posting_status = 'PENDING';

COMMIT;