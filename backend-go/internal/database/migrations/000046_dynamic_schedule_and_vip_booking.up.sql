-- Migration 000046: Dynamic Operational Days, Per-Slot Active Days, VIP Custom-Time Reservations & Package Tiers
BEGIN;

-- 1. Operational Days & VIP Rules on public.t_lp_cms_config
ALTER TABLE public.t_lp_cms_config
    ADD COLUMN IF NOT EXISTS operational_days     JSONB   NOT NULL DEFAULT '["WED","THU"]'::jsonb,
    ADD COLUMN IF NOT EXISTS allow_vip_booking    BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS vip_allowed_days     JSONB   NOT NULL DEFAULT '["MON","TUE","WED","THU","FRI","SAT","SUN"]'::jsonb,
    ADD COLUMN IF NOT EXISTS vip_min_participants INTEGER NOT NULL DEFAULT 10,
    ADD COLUMN IF NOT EXISTS vip_max_participants INTEGER NOT NULL DEFAULT 150,
    ADD COLUMN IF NOT EXISTS vip_earliest_time    VARCHAR(10) NOT NULL DEFAULT '08:00',
    ADD COLUMN IF NOT EXISTS vip_latest_time      VARCHAR(10) NOT NULL DEFAULT '21:00',
    ADD COLUMN IF NOT EXISTS vip_description      TEXT    NOT NULL DEFAULT 'Bebas tentukan hari (termasuk di luar hari reguler) & jam kunjungan (pagi, siang, atau malam) dengan fasilitas pendampingan khusus & pilihan paket VIP eksklusif.';

-- 2. Dynamic Per-Slot Active Days & Slot Type on public.t_event_slot_template
ALTER TABLE public.t_event_slot_template
    ADD COLUMN IF NOT EXISTS active_days JSONB       NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS slot_type   VARCHAR(20) NOT NULL DEFAULT 'REGULAR';

-- Align default existing Wisata Quran slots to actual current business operation:
-- 2 regular sessions: 09:00-11:30 & 13:00-15:30 (SESI_3 kept inactive as ready-to-activate template)
UPDATE public.t_event_slot_template
SET slot_label = 'Sesi 1 — Pagi (09:00 - 11:30 WIB)',
    start_time = '09:00:00'::time,
    end_time   = '11:30:00'::time,
    min_participants = 30,
    max_participants = 150,
    is_active = TRUE,
    slot_type = 'REGULAR'
WHERE event_category = 'WISATA_QURAN' AND UPPER(slot_code) = 'SESI_1';

UPDATE public.t_event_slot_template
SET slot_label = 'Sesi 2 — Siang (13:00 - 15:30 WIB)',
    start_time = '13:00:00'::time,
    end_time   = '15:30:00'::time,
    min_participants = 30,
    max_participants = 150,
    is_active = TRUE,
    slot_type = 'REGULAR'
WHERE event_category = 'WISATA_QURAN' AND UPPER(slot_code) = 'SESI_2';

UPDATE public.t_event_slot_template
SET is_active = FALSE,
    slot_label = 'Sesi 3 — Sore/Malam (Opsional)'
WHERE event_category = 'WISATA_QURAN' AND UPPER(slot_code) = 'SESI_3';

-- 3. Package Tier (REGULAR | VIP | ALL) on public.t_event_package
ALTER TABLE public.t_event_package
    ADD COLUMN IF NOT EXISTS package_tier VARCHAR(20) NOT NULL DEFAULT 'REGULAR';

-- Seed default VIP packages for each active tenant that already has Wisata Quran packages (or default tenant)
INSERT INTO public.t_event_package (
    tenant_id, event_category, package_code, package_name, description,
    price_per_pax, package_tier, is_available, is_active, sort_order, created_by
)
SELECT
    t.tenant_id, 'WISATA_QURAN', v.code, v.name, v.descr,
    v.price, 'VIP', TRUE, TRUE, v.ord, 'migration-000046'
FROM (
    SELECT tenant_id FROM public.t_org_tenant WHERE is_active = TRUE ORDER BY tenant_id ASC LIMIT 1
) t
CROSS JOIN (
    VALUES
      ('VIP-250K', 'Paket VIP Eksklusif 250K/pax (Mushaf Signature + Ruang VIP + Jamuan)', 'Mushaf edisi Signature/Eksklusif, ruang penyambutan VIP privat, jamuan snack & makan ringan, sertifikat lembaga, serta pendamping khusus.', 250000::numeric, 10),
      ('VIP-175K', 'Paket VIP Premium 175K/pax (Mushaf Quba/Tikrar Premium + Snack VIP)', 'Mushaf Premium pilihan, jalur tur khusus fleksibel waktu, snack box VIP, dan dokumentasi foto rombongan.', 175000::numeric, 11),
      ('VIP-CUSTOM', 'Paket VIP Custom / Konsultasi Khusus', 'Kebutuhan rombongan khusus (instansi, tamu kehormatan, atau sesi malam) — rincian paket dikonfirmasi bersama PIC VIP.', 0::numeric, 12)
) AS v(code, name, descr, price, ord)
WHERE NOT EXISTS (
    SELECT 1 FROM public.t_event_package p
    WHERE COALESCE(p.tenant_id, 0) = COALESCE(t.tenant_id, 0)
      AND p.event_category = 'WISATA_QURAN'
      AND UPPER(p.package_code) = v.code
);

-- 4. Booking Tier (REGULAR | VIP) on public.t_event
ALTER TABLE public.t_event
    ADD COLUMN IF NOT EXISTS booking_tier VARCHAR(20) NOT NULL DEFAULT 'REGULAR';

-- Adjust partial unique index for locked slots so multiple VIP_CUSTOM bookings on different hours on the same day do not collide by slot_code
DROP INDEX IF EXISTS uq_t_event_locked_slot;
CREATE UNIQUE INDEX IF NOT EXISTS uq_t_event_locked_slot
    ON public.t_event (COALESCE(tenant_id, 0), event_category, event_start_date, UPPER(slot_code))
    WHERE approval_status = 'APPROVED'
      AND COALESCE(is_active, true) = true
      AND COALESCE(BTRIM(slot_code), '') <> ''
      AND UPPER(COALESCE(BTRIM(slot_code), '')) <> 'VIP_CUSTOM';

COMMIT;
