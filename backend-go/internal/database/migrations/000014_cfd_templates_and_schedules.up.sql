-- CFD Visual Signage Templates & Holiday/Date Scheduling
-- Supports seasonal themes (Ramadhan, Idul Fitri, Hari Pahlawan 10 Nov, Kemerdekaan 17 Ags, Year-End, Custom layouts)
-- and date-based / recurring yearly automatic schedule activation.

CREATE TABLE IF NOT EXISTS public.t_cfd_template (
    id BIGSERIAL PRIMARY KEY,
    template_code VARCHAR(64) NOT NULL UNIQUE,
    template_name VARCHAR(120) NOT NULL,
    category VARCHAR(40) NOT NULL DEFAULT 'CUSTOM',
    layout_mode VARCHAR(32) NOT NULL DEFAULT 'split_right',
    bg_from VARCHAR(32) NOT NULL DEFAULT '#020617',
    bg_via VARCHAR(32) NOT NULL DEFAULT '#0f172a',
    bg_to VARCHAR(32) NOT NULL DEFAULT '#020617',
    accent_color VARCHAR(32) NOT NULL DEFAULT '#6366f1',
    ornament VARCHAR(32) NOT NULL DEFAULT 'none',
    greeting_badge VARCHAR(120) NOT NULL DEFAULT 'Siap Melayani Anda',
    headline VARCHAR(160) NOT NULL DEFAULT 'Selamat Datang',
    subheadline TEXT NOT NULL DEFAULT 'Rincian belanja, potongan promo otomatis, dan kode QRIS pembayaran Anda akan tampil real-time di layar ini.',
    ticker_override TEXT NOT NULL DEFAULT '',
    show_clock BOOLEAN NOT NULL DEFAULT true,
    show_promos BOOLEAN NOT NULL DEFAULT true,
    show_broadcast BOOLEAN NOT NULL DEFAULT true,
    show_payment_badges BOOLEAN NOT NULL DEFAULT true,
    show_ticker BOOLEAN NOT NULL DEFAULT true,
    is_default BOOLEAN NOT NULL DEFAULT false,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.t_cfd_template_schedule (
    id BIGSERIAL PRIMARY KEY,
    template_id BIGINT NOT NULL REFERENCES public.t_cfd_template(id) ON DELETE CASCADE,
    schedule_name VARCHAR(140) NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    start_time TIME,
    end_time TIME,
    repeat_yearly BOOLEAN NOT NULL DEFAULT false,
    priority INTEGER NOT NULL DEFAULT 10,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_t_cfd_template_schedule_active
    ON public.t_cfd_template_schedule (is_active, priority DESC, start_date, end_date);

-- Seed 6 ready-to-use Indonesian Retail & Seasonal Templates (idempotent)
INSERT INTO public.t_cfd_template (
    template_code, template_name, category, layout_mode,
    bg_from, bg_via, bg_to, accent_color, ornament,
    greeting_badge, headline, subheadline, ticker_override,
    show_clock, show_promos, show_broadcast, show_payment_badges, show_ticker,
    is_default, is_active
) VALUES
(
    'default-retail-modern', 'Retail Modern Elegan (Default)', 'DEFAULT', 'split_right',
    '#020617', '#0f172a', '#020617', '#6366f1', 'none',
    'Siap Melayani Anda', 'Selamat Datang di {store}',
    'Rincian belanja, potongan promo otomatis, dan kode QRIS pembayaran Anda akan tampil real-time di layar ini.',
    '', true, true, true, true, true, true, true
),
(
    'ramadhan-kareem', 'Ramadhan Kareem — Berkah & Elegan', 'RELIGIOUS', 'split_right',
    '#022c22', '#064e3b', '#021712', '#f59e0b', 'crescent',
    'Marhaban ya Ramadhan', 'Ramadhan Kareem di {store}',
    'Nikmati promo spesial bulan suci Ramadhan, paket hampers berkah, dan kemudahan pembayaran QRIS di kasir kami.',
    'Marhaban ya Ramadhan — Nikmati Promo Berkah Ramadhan & Paket Spesial di {store}!',
    true, true, true, true, true, false, true
),
(
    'idul-fitri-mubarak', 'Hari Raya Idul Fitri — Ketupat & Emas', 'RELIGIOUS', 'spotlight_center',
    '#052e16', '#14532d', '#022c22', '#eab308', 'ketupat',
    'Taqabbalallahu Minna Wa Minkum', 'Selamat Hari Raya Idul Fitri',
    'Mohon Maaf Lahir & Batin. Terima kasih telah mempercayakan kebutuhan hari raya Anda bersama {store}.',
    'Selamat Hari Raya Idul Fitri — Mohon Maaf Lahir & Batin • Belanja Hemat Lebaran di {store}!',
    true, true, true, true, true, false, true
),
(
    'hari-pahlawan-10nov', 'Hari Pahlawan (10 November)', 'NATIONAL', 'split_left',
    '#450a0a', '#7f1d1d', '#1c1917', '#ef4444', 'flag',
    '10 November • Hari Pahlawan', 'Selamat Hari Pahlawan Nasional',
    'Semangat Pahlawan untuk Masa Depan Bangsa. Nikmati penawaran spesial Hari Pahlawan hari ini di {store}.',
    'Selamat Hari Pahlawan 10 November — Bangsa yang Besar adalah Bangsa yang Menghargai Jasa Pahlawannya!',
    true, true, true, true, true, false, true
),
(
    'hut-ri-kemerdekaan', 'HUT Kemerdekaan RI (17 Agustus)', 'NATIONAL', 'split_right',
    '#7f1d1d', '#991b1b', '#1e1b4b', '#f87171', 'flag',
    '17 Agustus • Merdeka!', 'Dirgahayu Republik Indonesia',
    'Rayakan semangat kemerdekaan dengan promo spesial 17-an dan diskon meriah di {store}!',
    'Dirgahayu Republik Indonesia — Promo Spesial Kemerdekaan 17 Agustus di {store}!',
    true, true, true, true, true, false, true
),
(
    'cinema-flash-sale', 'Cinema Fullscreen — Promo & Video', 'PROMO', 'cinema_full',
    '#09090b', '#312e81', '#09090b', '#f97316', 'stars',
    'Promo Spesial Hari Ini', 'Penawaran Terbaik di {store}',
    'Tanyakan promo aktif & cashback member kepada kasir kami.',
    '', true, true, true, true, true, false, true
)
ON CONFLICT (template_code) DO NOTHING;

-- Ensure at least one template is marked default
UPDATE public.t_cfd_template
SET is_default = true
WHERE template_code = 'default-retail-modern'
  AND NOT EXISTS (SELECT 1 FROM public.t_cfd_template WHERE is_default = true);

-- Seed sample recurring national holiday schedule (10 November — Hari Pahlawan, repeat yearly)
INSERT INTO public.t_cfd_template_schedule (
    template_id, schedule_name, start_date, end_date, repeat_yearly, priority, is_active
)
SELECT t.id, 'Hari Pahlawan Nasional (10 November)', DATE '2026-11-10', DATE '2026-11-10', true, 50, true
FROM public.t_cfd_template t
WHERE t.template_code = 'hari-pahlawan-10nov'
  AND NOT EXISTS (
      SELECT 1 FROM public.t_cfd_template_schedule s
      WHERE s.template_id = t.id AND s.schedule_name = 'Hari Pahlawan Nasional (10 November)'
  );

INSERT INTO public.t_cfd_template_schedule (
    template_id, schedule_name, start_date, end_date, repeat_yearly, priority, is_active
)
SELECT t.id, 'HUT Kemerdekaan RI (17 Agustus)', DATE '2026-08-17', DATE '2026-08-17', true, 50, true
FROM public.t_cfd_template t
WHERE t.template_code = 'hut-ri-kemerdekaan'
  AND NOT EXISTS (
      SELECT 1 FROM public.t_cfd_template_schedule s
      WHERE s.template_id = t.id AND s.schedule_name = 'HUT Kemerdekaan RI (17 Agustus)'
  );
