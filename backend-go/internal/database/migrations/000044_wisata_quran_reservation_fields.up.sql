BEGIN;

-- 1. Tambah kolom detail reservasi Wisata Quran pada public.t_event (mengacu ke modal reservasi wisataquran.id)
ALTER TABLE public.t_event
    ADD COLUMN IF NOT EXISTS visitor_origin_city VARCHAR(120),
    ADD COLUMN IF NOT EXISTS vehicle_type VARCHAR(80),
    ADD COLUMN IF NOT EXISTS vehicle_count INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS package_code VARCHAR(40),
    ADD COLUMN IF NOT EXISTS package_name VARCHAR(180),
    ADD COLUMN IF NOT EXISTS package_price_per_pax NUMERIC(14,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS estimated_package_total NUMERIC(14,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS referral_sources JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS data_confirmed BOOLEAN NOT NULL DEFAULT FALSE;

-- 2. Tambah min_participants pada template sesi Wisata Quran (default 30 orang sesuai aturan wisataquran.id)
ALTER TABLE public.t_event_slot_template
    ADD COLUMN IF NOT EXISTS min_participants INTEGER NOT NULL DEFAULT 30;

-- 3. Master Paket Wisata Quran per Tenant (dikelola SPV Acara/Event, mendukung status HABIS/Tersedia)
CREATE TABLE IF NOT EXISTS public.t_event_package (
    package_id BIGSERIAL PRIMARY KEY,
    tenant_id BIGINT REFERENCES public.t_org_tenant(tenant_id) ON DELETE CASCADE,
    event_category VARCHAR(30) NOT NULL DEFAULT 'WISATA_QURAN',
    package_code VARCHAR(40) NOT NULL,
    package_name VARCHAR(160) NOT NULL,
    description TEXT,
    price_per_pax NUMERIC(14,2) NOT NULL DEFAULT 0,
    is_available BOOLEAN NOT NULL DEFAULT TRUE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INTEGER NOT NULL DEFAULT 1,
    created_by VARCHAR(50),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_by VARCHAR(50),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, event_category, package_code)
);

-- Seed 5 paket standar Wisata Quran (mengacu pada paket aktual wisataquran.id)
INSERT INTO public.t_event_package (
    tenant_id, event_category, package_code, package_name, description,
    price_per_pax, is_available, is_active, sort_order, created_by
)
SELECT t.tenant_id, 'WISATA_QURAN', p.code, p.name, p.descr, p.price, p.avail, TRUE, p.ord, 'migration_000044'
FROM public.t_org_tenant t
CROSS JOIN (
    VALUES
        ('PKT-100K', 'Paket 100K/pax (Mushaf Tikrar/Al-Hifz A5/Al-Hifz Junior/At Tilawah)', 'Termasuk pilihan Mushaf Tikrar, Al-Hifz A5, Al-Hifz Junior, atau At Tilawah untuk setiap peserta.', 100000, TRUE, 1),
        ('PKT-75K', 'Paket 75K/pax (Mushaf Quba A5 Premium)', 'Termasuk Mushaf Quba A5 Premium untuk setiap peserta rombongan.', 75000, TRUE, 2),
        ('PKT-50K', 'Paket 50K/pax (Mushaf Al-Waqf/Cordova HVS/Quba A5 HVS)', 'Termasuk pilihan Mushaf Al-Waqf, Cordova HVS, atau Quba A5 HVS.', 50000, TRUE, 3),
        ('PKT-25K', 'Paket 25K/pax (Juz Amma Mushaf Tulis)', 'Juz Amma Mushaf Tulis — stok sedang habis (dapat diaktifkan kembali oleh SPV Event).', 25000, FALSE, 4),
        ('TANPA-PAKET', 'Tanpa paket', 'Kunjungan edukasi Wisata Quran tanpa pemesanan paket mushaf.', 0, TRUE, 5)
) AS p(code, name, descr, price, avail, ord)
ON CONFLICT (tenant_id, event_category, package_code) DO NOTHING;

COMMIT;
