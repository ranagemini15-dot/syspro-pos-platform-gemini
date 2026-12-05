BEGIN;

-- 1. Perluasan aditif public.t_event untuk mendukung Kalender Event (Wisata Quran, Kunjungan, Bazaar),
--    workflow persetujuan PIC/SPV Event, penguncian slot, dan status notifikasi WhatsApp.
ALTER TABLE public.t_event
    ADD COLUMN IF NOT EXISTS tenant_id BIGINT,
    ADD COLUMN IF NOT EXISTS entity_id BIGINT,
    ADD COLUMN IF NOT EXISTS branch_id BIGINT,
    ADD COLUMN IF NOT EXISTS outlet_id BIGINT,
    ADD COLUMN IF NOT EXISTS event_category VARCHAR(30) NOT NULL DEFAULT 'KUNJUNGAN',
    ADD COLUMN IF NOT EXISTS approval_status VARCHAR(25) NOT NULL DEFAULT 'APPROVED',
    ADD COLUMN IF NOT EXISTS is_public_published BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS slot_code VARCHAR(30),
    ADD COLUMN IF NOT EXISTS location_name VARCHAR(150),
    ADD COLUMN IF NOT EXISTS visitor_org_name VARCHAR(150),
    ADD COLUMN IF NOT EXISTS visitor_contact_name VARCHAR(120),
    ADD COLUMN IF NOT EXISTS visitor_phone VARCHAR(30),
    ADD COLUMN IF NOT EXISTS visitor_email VARCHAR(120),
    ADD COLUMN IF NOT EXISTS visitor_count INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS booking_code VARCHAR(40),
    ADD COLUMN IF NOT EXISTS source_channel VARCHAR(30) NOT NULL DEFAULT 'BACKOFFICE',
    ADD COLUMN IF NOT EXISTS approved_by VARCHAR(60),
    ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS approval_notes TEXT,
    ADD COLUMN IF NOT EXISTS wa_notified_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS wa_notification_status VARCHAR(30);

-- Backfill tenant_id untuk event warisan ke tenant aktif pertama jika kosong
UPDATE public.t_event
SET tenant_id = (SELECT tenant_id FROM public.t_org_tenant ORDER BY tenant_id ASC LIMIT 1)
WHERE tenant_id IS NULL;

-- Backfill kategori otomatis untuk event Wisata Quran / Bazaar yang sudah ada berdasarkan nama/kode
UPDATE public.t_event
SET event_category = 'WISATA_QURAN',
    is_public_published = TRUE
WHERE (LOWER(COALESCE(nama_event, '')) LIKE '%wisata%quran%'
    OR LOWER(COALESCE(kode_event, '')) LIKE 'wq%')
  AND event_category = 'KUNJUNGAN';

UPDATE public.t_event
SET event_category = 'BAZAAR'
WHERE (LOWER(COALESCE(nama_event, '')) LIKE '%bazar%'
    OR LOWER(COALESCE(nama_event, '')) LIKE '%bazaar%'
    OR LOWER(COALESCE(nama_event, '')) LIKE '%pameran%')
  AND event_category = 'KUNJUNGAN';

-- Unique partial index: mengunci tanggal & slot_code secara atomik saat Wisata Quran sudah APPROVED & aktif
CREATE UNIQUE INDEX IF NOT EXISTS idx_t_event_wq_approved_slot_lock
    ON public.t_event (COALESCE(tenant_id, 0), event_start_date, slot_code)
    WHERE event_category = 'WISATA_QURAN'
      AND approval_status = 'APPROVED'
      AND COALESCE(is_active, true) = true
      AND slot_code IS NOT NULL
      AND BTRIM(slot_code) <> ''
      AND event_start_date IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_t_event_booking_code_uniq
    ON public.t_event (booking_code)
    WHERE booking_code IS NOT NULL AND BTRIM(booking_code) <> '';

CREATE INDEX IF NOT EXISTS idx_t_event_calendar_lookup
    ON public.t_event (COALESCE(tenant_id, 0), event_start_date, event_category, approval_status);

-- 2. Master Template Sesi Event (terutama Sesi Wisata Quran yang dipublikasikan ke Landing Page)
CREATE TABLE IF NOT EXISTS public.t_event_slot_template (
    slot_id BIGSERIAL PRIMARY KEY,
    tenant_id BIGINT REFERENCES public.t_org_tenant(tenant_id) ON DELETE CASCADE,
    event_category VARCHAR(30) NOT NULL DEFAULT 'WISATA_QURAN',
    slot_code VARCHAR(30) NOT NULL,
    slot_label VARCHAR(100) NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    max_participants INTEGER NOT NULL DEFAULT 150,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INTEGER NOT NULL DEFAULT 1,
    created_by VARCHAR(50),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_by VARCHAR(50),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, event_category, slot_code)
);

-- Seed 3 sesi standar Wisata Quran untuk setiap tenant aktif yang belum punya slot
INSERT INTO public.t_event_slot_template (
    tenant_id, event_category, slot_code, slot_label, start_time, end_time, max_participants, is_active, sort_order, created_by
)
SELECT t.tenant_id, 'WISATA_QURAN', s.slot_code, s.slot_label, s.start_time::time, s.end_time::time, s.max_p, TRUE, s.ord, 'migration_000043'
FROM public.t_org_tenant t
CROSS JOIN (
    VALUES
        ('SESI_1', 'Sesi 1 — Pagi (08:30 - 11:00 WIB)', '08:30', '11:00', 150, 1),
        ('SESI_2', 'Sesi 2 — Siang (13:00 - 15:00 WIB)', '13:00', '15:00', 150, 2),
        ('SESI_3', 'Sesi 3 — Sore (15:30 - 17:30 WIB)', '15:30', '17:30', 120, 3)
) AS s(slot_code, slot_label, start_time, end_time, max_p, ord)
ON CONFLICT (tenant_id, event_category, slot_code) DO NOTHING;

-- 3. Tambahkan Menu Backoffice "Kalender Event & Wisata Quran" di bawah grup Promosi & Event (parent_id = 35)
INSERT INTO public.t_menu (
    parent_id, menu_name, menu_caption, menu_icon, menu_url, form_name, web_route,
    is_web_enabled, menu_order, is_active, created_by, created_at
)
SELECT
    35,
    'Kalender Event & Wisata Quran',
    'Kalender Wisata Quran, Kunjungan & Bazaar',
    'calendar_icon',
    'Retail.frmEventCalendar',
    'frmEventCalendar',
    '/backoffice/event-calendar',
    TRUE,
    5,
    TRUE,
    'migration_000043',
    NOW()
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_menu
    WHERE LOWER(COALESCE(form_name, '')) = 'frmeventcalendar'
       OR LOWER(COALESCE(web_route, '')) = '/backoffice/event-calendar'
);

-- 4. Seed Role khusus "SPV Acara / Event" jika belum tersedia
INSERT INTO public.t_user_role (
    role_id, role_name, description, access_mode, default_landing,
    can_cancel_transaction, can_edit_transaction, can_give_discount,
    can_issue_refund, can_manage_inventory, can_manage_users,
    can_view_reports, can_override_price, can_process_membership
)
SELECT
    (SELECT COALESCE(MAX(role_id), 6) + 1 FROM public.t_user_role WHERE role_id < 99),
    'SPV Acara / Event',
    'SPV Acara: Kalender Wisata Quran, Kunjungan, Bazaar & WA',
    'BACKOFFICE_ONLY',
    'BACKOFFICE',
    FALSE, FALSE, TRUE,
    FALSE, FALSE, FALSE,
    TRUE, FALSE, TRUE
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_user_role
    WHERE LOWER(BTRIM(role_name)) LIKE '%spv acara%'
       OR LOWER(BTRIM(role_name)) LIKE '%spv event%'
);

-- 5. Berikan akses menu Kalender Event ke Admin (1), Supervisor (3), Manajer (5), dan SPV Acara / Event
INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_at, created_by)
SELECT r.role_id, m.menu_id, TRUE, TRUE, TRUE, TRUE, NOW(), 'migration_000043'
FROM public.t_user_role r
JOIN public.t_menu m
  ON LOWER(COALESCE(m.form_name, '')) = 'frmeventcalendar'
WHERE r.role_id IN (1, 3, 5)
   OR LOWER(BTRIM(r.role_name)) LIKE '%spv acara%'
   OR LOWER(BTRIM(r.role_name)) LIKE '%spv event%'
ON CONFLICT DO NOTHING;

-- Berikan juga akses menu pendukung (Promosi & Event group 35, Master Event, Master PIC, Ganti Password) ke role SPV Acara / Event
INSERT INTO public.t_role_menu_access (role_id, menu_id, can_view, can_add, can_edit, can_delete, created_at, created_by)
SELECT r.role_id, m.menu_id, TRUE, TRUE, TRUE, FALSE, NOW(), 'migration_000043'
FROM public.t_user_role r
JOIN public.t_menu m
  ON m.menu_id IN (35, 8)
  OR LOWER(COALESCE(m.form_name, '')) IN ('frmmasterevent', 'frmmasterpic', 'frmeventcalendar', 'frmchangepassword', 'frmdashboard')
WHERE LOWER(BTRIM(r.role_name)) LIKE '%spv acara%'
   OR LOWER(BTRIM(r.role_name)) LIKE '%spv event%'
ON CONFLICT DO NOTHING;

COMMIT;
