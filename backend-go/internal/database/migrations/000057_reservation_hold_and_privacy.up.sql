BEGIN;

ALTER TABLE public.t_event
  ADD COLUMN IF NOT EXISTS hold_expires_at TIMESTAMPTZ;

COMMENT ON COLUMN public.t_event.hold_expires_at IS 'Batas waktu kunci sementara (soft-lock hold 48 jam) untuk pengajuan PENDING_CONFIRMATION guna mencegah double booking sebelum SPV mengonfirmasi.';

CREATE INDEX IF NOT EXISTS idx_t_event_wq_active_hold
  ON public.t_event (event_start_date, slot_code)
  WHERE event_category = 'WISATA_QURAN'
    AND approval_status IN ('APPROVED', 'PENDING_CONFIRMATION');

COMMIT;
