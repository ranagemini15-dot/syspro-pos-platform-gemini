BEGIN;

-- 1. Event multi-sesi harian & pembatalan dini (t_event)
ALTER TABLE public.t_event
  ADD COLUMN IF NOT EXISTS is_active        BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS is_all_day       BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS event_start_time TIME WITHOUT TIME ZONE,
  ADD COLUMN IF NOT EXISTS event_end_time   TIME WITHOUT TIME ZONE,
  ADD COLUMN IF NOT EXISTS cancel_reason    VARCHAR(200);

UPDATE public.t_event
SET is_active = FALSE
WHERE event_closed_at IS NOT NULL
   OR LOWER(COALESCE(event_status, 'aktif')) IN ('closed', 'selesai', 'batal', 'cancelled', 'nonaktif');

CREATE INDEX IF NOT EXISTS idx_t_event_active_schedule
  ON public.t_event (is_active, event_start_date, event_end_date, event_start_time, event_end_time);

-- 2. Klasifikasi PIC & default rate komisi (t_sales)
ALTER TABLE public.t_sales
  ADD COLUMN IF NOT EXISTS pic_type               VARCHAR(20) NOT NULL DEFAULT 'KARYAWAN',
  ADD COLUMN IF NOT EXISTS default_commission_pct NUMERIC(5,2) NOT NULL DEFAULT 0;

-- 3. Snapshot komisi PIC anti-sengketa & pembulatan tunai (t_penjualan_master)
ALTER TABLE public.t_penjualan_master
  ADD COLUMN IF NOT EXISTS pic_event_id           BIGINT,
  ADD COLUMN IF NOT EXISTS pic_commission_pct     NUMERIC(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pic_commission_amount  NUMERIC(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pic_commission_status  VARCHAR(20) NOT NULL DEFAULT 'UNPAID',
  ADD COLUMN IF NOT EXISTS pic_commission_paid_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS rounding_amount        NUMERIC(15,2) NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_pjl_master_event_pic
  ON public.t_penjualan_master (event_code, pic_event_id, tanggal)
  WHERE status = 'N' AND event_code IS NOT NULL;

-- 4. Indeks performa sesi kasir (sesuai Spesifikasi Sistem)
CREATE INDEX IF NOT EXISTS idx_sesi_kasir_user_cabang_status
  ON public.t_sesi_kasir USING btree (user_id, kode_cabang, status_sesi);

COMMIT;