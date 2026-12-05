-- Migration 000045: Unified Promo Calendar (Public Promos), Event Reschedule, Blackout Dates & Landing Page CMS
BEGIN;

-- 1. Public Display Columns on public.t_promotion (opt-in publish for BOGO / Diskon / Voucher to Public LP)
ALTER TABLE public.t_promotion
    ADD COLUMN IF NOT EXISTS is_public_published BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS public_badge        VARCHAR(60),
    ADD COLUMN IF NOT EXISTS public_summary      TEXT,
    ADD COLUMN IF NOT EXISTS public_banner_url   TEXT,
    ADD COLUMN IF NOT EXISTS public_cta_label    VARCHAR(80);

CREATE INDEX IF NOT EXISTS idx_t_promotion_public_active
    ON public.t_promotion (is_public_published, is_active, start_date)
    WHERE COALESCE(is_deleted, false) = false;

-- 2. Reschedule & Check-In Audit Columns on public.t_event
ALTER TABLE public.t_event
    ADD COLUMN IF NOT EXISTS reschedule_count          INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS rescheduled_from_date     DATE,
    ADD COLUMN IF NOT EXISTS rescheduled_from_slot     VARCHAR(40),
    ADD COLUMN IF NOT EXISTS reschedule_reason         TEXT,
    ADD COLUMN IF NOT EXISTS reschedule_requested_date DATE,
    ADD COLUMN IF NOT EXISTS reschedule_requested_slot VARCHAR(40),
    ADD COLUMN IF NOT EXISTS reschedule_requested_at   TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS reschedule_request_status VARCHAR(30) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS checked_in_at             TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS checked_in_by             VARCHAR(80);

-- 3. Blackout Dates (Tanggal Libur / Tutup Sesi) isolated per tenant
CREATE TABLE IF NOT EXISTS public.t_event_blackout_date (
    blackout_id    BIGSERIAL PRIMARY KEY,
    tenant_id      BIGINT REFERENCES public.t_org_tenant(tenant_id) ON DELETE CASCADE,
    event_category VARCHAR(30) NOT NULL DEFAULT 'WISATA_QURAN',
    blackout_date  DATE NOT NULL,
    slot_code      VARCHAR(40),
    reason         VARCHAR(200) NOT NULL,
    is_active      BOOLEAN NOT NULL DEFAULT TRUE,
    created_by     VARCHAR(80),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_by     VARCHAR(80),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_t_event_blackout_active
    ON public.t_event_blackout_date (
        COALESCE(tenant_id, 0),
        event_category,
        blackout_date,
        COALESCE(NULLIF(BTRIM(slot_code), ''), '__ALL__')
    )
    WHERE is_active = TRUE;

-- 4. Landing Page CMS Configuration isolated per tenant + slug
CREATE TABLE IF NOT EXISTS public.t_lp_cms_config (
    cms_id                      BIGSERIAL PRIMARY KEY,
    tenant_id                   BIGINT REFERENCES public.t_org_tenant(tenant_id) ON DELETE CASCADE,
    slug                        VARCHAR(60) NOT NULL DEFAULT 'wisata-quran',
    is_published                BOOLEAN NOT NULL DEFAULT TRUE,
    theme_accent                VARCHAR(30) NOT NULL DEFAULT 'emerald',
    hero_badge                  VARCHAR(120) NOT NULL DEFAULT 'WISATA EDUKASI & PERCETAKAN AL-QUR''AN SYAAMIL',
    hero_title                  VARCHAR(220) NOT NULL DEFAULT 'Rasakan Pengalaman Langsung Melihat Proses Pencetakan Mushaf Al-Qur''an',
    hero_subtitle               TEXT NOT NULL DEFAULT 'Program kunjungan edukatif untuk sekolah, pesantren, majelis taklim, instansi, dan komunitas. Pilih tanggal & sesi secara real-time, dapatkan panduan interaktif, dan nikmati penawaran khusus rombongan.',
    hero_image_url              TEXT,
    hero_video_url              TEXT,
    hero_cta_label              VARCHAR(80) NOT NULL DEFAULT 'Pilih Tanggal & Reservasi',
    stats_json                  JSONB NOT NULL DEFAULT '[]'::jsonb,
    show_promo_section          BOOLEAN NOT NULL DEFAULT TRUE,
    promo_section_title         VARCHAR(180) NOT NULL DEFAULT 'Promo Spesial & Penawaran Aktif',
    promo_section_subtitle      TEXT NOT NULL DEFAULT 'Nikmati promo BOGO, diskon mushaf, dan penawaran khusus yang sedang berlangsung di galeri & toko resmi kami.',
    show_upcoming_promos        BOOLEAN NOT NULL DEFAULT TRUE,
    show_packages_section       BOOLEAN NOT NULL DEFAULT TRUE,
    itinerary_json              JSONB NOT NULL DEFAULT '[]'::jsonb,
    gallery_json                JSONB NOT NULL DEFAULT '[]'::jsonb,
    testimonials_json           JSONB NOT NULL DEFAULT '[]'::jsonb,
    faq_json                    JSONB NOT NULL DEFAULT '[]'::jsonb,
    location_address            TEXT NOT NULL DEFAULT 'Jl. Babakan Sari I No. 71, Kiaracondong, Kota Bandung, Jawa Barat',
    maps_url                    TEXT NOT NULL DEFAULT 'https://maps.google.com/?q=Syaamil+Quran+Bandung',
    maps_embed_url              TEXT,
    cs_whatsapp                 VARCHAR(40) NOT NULL DEFAULT '081122334455',
    cs_operational_hours        VARCHAR(140) NOT NULL DEFAULT 'Senin – Sabtu, 08:00 – 16:00 WIB',
    min_lead_days               INTEGER NOT NULL DEFAULT 1,
    max_bus_parking_per_day     INTEGER NOT NULL DEFAULT 3,
    allow_self_reschedule       BOOLEAN NOT NULL DEFAULT TRUE,
    reschedule_min_days_before  INTEGER NOT NULL DEFAULT 2,
    updated_by                  VARCHAR(80) DEFAULT 'migration-000045',
    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_t_lp_cms_tenant_slug
    ON public.t_lp_cms_config (COALESCE(tenant_id, 0), slug);

-- Seed default CMS row for primary active tenant if not exists
INSERT INTO public.t_lp_cms_config (
    tenant_id, slug, is_published, theme_accent,
    stats_json, itinerary_json, testimonials_json, faq_json
)
SELECT
    t.tenant_id,
    'wisata-quran',
    TRUE,
    'emerald',
    '[
      {"value": "500+", "label": "Lembaga & Sekolah Berkunjung"},
      {"value": "30–150", "label": "Peserta per Sesi Kunjungan"},
      {"value": "3 Bus", "label": "Kapasitas Parkir Pariwisata"},
      {"value": "100%", "label": "Panduan Edukatif & Interaktif"}
    ]'::jsonb,
    '[
      {"step": 1, "title": "Penyambutan & Registrasi Rombongan", "duration": "20 Menit", "description": "Check-in rombongan di lobi galeri, sambutan hangat dari tim PIC Wisata Quran, dan pengarahan keselamatan kunjungan."},
      {"step": 2, "title": "Edukasi Sejarah & Proses Mushaf", "duration": "35 Menit", "description": "Mengenal perjalanan penulisan wahyu, standar tashih Kemenag RI, serta inovasi fitur pembelajaran Al-Qur''an."},
      {"step": 3, "title": "Tur Lini Produksi Percetakan Al-Qur''an", "duration": "45 Menit", "description": "Menyaksikan langsung proses cetak, pelipatan, penjilidan, hingga quality control mushaf dengan standar adab terbaik."},
      {"step": 4, "title": "Zona Interaktif, Belanja Mushaf & Foto Bersama", "duration": "40 Menit", "description": "Kesempatan memilih paket mushaf, memanfaatkan promo toko/BOGO aktif, dan dokumentasi foto rombongan."}
    ]'::jsonb,
    '[
      {"name": "Ustadz Hendra Pratama", "organization": "SDIT Al-Falah Bandung", "quote": "Anak-anak sangat antusias melihat langsung bagaimana mushaf Al-Qur''an dicetak dengan penuh kehati-hatian. Pelayanan PIC sangat rapi dan tepat waktu!", "rating": 5},
      {"name": "Hj. Siti Rahmawati", "organization": "Majelis Taklim Nurul Iman", "quote": "Reservasi online mudah, konfirmasi WhatsApp cepat, dan pilihan paket mushafnya lengkap dengan harga terbaik.", "rating": 5}
    ]'::jsonb,
    '[
      {"question": "Berapa minimal dan maksimal peserta dalam satu sesi Wisata Quran?", "answer": "Minimal 30 orang dan maksimal 150 orang per sesi. Untuk rombongan di atas 150 orang, silakan hubungi CS WhatsApp agar kami bantu membagi ke beberapa sesi."},
      {"question": "Apakah jadwal yang sudah disetujui bisa di-reschedule?", "answer": "Bisa. Anda dapat mengajukan perubahan jadwal (reschedule) mandiri melalui fitur Cek Status Booking minimal H-2 sebelum kunjungan menggunakan Kode Booking dan 4 digit terakhir nomor WA."},
      {"question": "Bagaimana ketentuan parkir kendaraan rombongan?", "answer": "Area parkir kami dapat menampung maksimal seukuran 3 bus pariwisata. Disarankan menggunakan bus, minibus, minivan, atau angkutan rombongan agar koordinasi lebih nyaman."},
      {"question": "Apakah promo BOGO / diskon toko berlaku saat rombongan berkunjung?", "answer": "Ya! Seluruh promo publik yang tampil di halaman ini terhubung langsung dengan sistem kasir POS kami dan berlaku sesuai periode serta syarat masing-masing program."}
    ]'::jsonb
FROM (
    SELECT tenant_id FROM public.t_org_tenant WHERE is_active = TRUE ORDER BY tenant_id ASC LIMIT 1
) t
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_lp_cms_config c
    WHERE COALESCE(c.tenant_id, 0) = COALESCE(t.tenant_id, 0)
      AND c.slug = 'wisata-quran'
);

COMMIT;
