-- 000095_ar_invoice_event_dp_integration.up.sql
BEGIN;

ALTER TABLE public.t_fin_ar_invoice
    ADD COLUMN IF NOT EXISTS event_id           BIGINT,
    ADD COLUMN IF NOT EXISTS booking_code       VARCHAR(60),
    ADD COLUMN IF NOT EXISTS dp_applied_foreign NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (dp_applied_foreign >= 0),
    ADD COLUMN IF NOT EXISTS dp_applied_base    NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (dp_applied_base >= 0),
    ADD COLUMN IF NOT EXISTS net_ar_foreign     NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (net_ar_foreign >= 0),
    ADD COLUMN IF NOT EXISTS net_ar_base        NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (net_ar_base >= 0),
    ADD COLUMN IF NOT EXISTS dp_offset_detail   JSONB NOT NULL DEFAULT '[]'::jsonb;

UPDATE public.t_fin_ar_invoice
SET net_ar_foreign = GREATEST(0, total_foreign - dp_applied_foreign),
    net_ar_base    = GREATEST(0, total_base - dp_applied_base)
WHERE net_ar_base = 0
  AND total_base > 0
  AND dp_applied_base < total_base;

CREATE INDEX IF NOT EXISTS idx_fin_ar_inv_event
    ON public.t_fin_ar_invoice (entity_id, event_id)
    WHERE event_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_fin_ar_inv_booking
    ON public.t_fin_ar_invoice (entity_id, booking_code)
    WHERE booking_code IS NOT NULL;

COMMIT;