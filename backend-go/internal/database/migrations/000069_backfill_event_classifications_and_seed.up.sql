BEGIN;

-- =============================================================================
-- Migration 000069: Klasifikasi & Normalisasi Data Kunjungan public.t_event
-- - Melengkapi event_category (WISATA_QURAN / KUNJUNGAN / BAZAAR / LAINNYA)
-- - Melengkapi visitor_org_name dari nama_event untuk data historis
-- - Mengklasifikasikan visitor_category_id & visitor_category_name sesuai master
--   public.t_visitor_group_category (TK/PAUD, SD/MI, SMP/MTs, SMA/MA, Mahasiswa,
--   Pesantren, TPA/TPQ, Majelis Taklim, Komunitas, Instansi, Korporasi, Yayasan, Keluarga)
-- - Mengklasifikasikan booking_tier (REGULAR vs VIP) secara akurat
-- - Menyelaraskan booking_code, location_name, slot/jam, jumlah peserta, paket,
--   dan vehicle_breakdown_json sesuai struktur aplikasi modern
-- - Menambahkan seeder idempoten untuk kategori & tier yang belum terwakili
-- =============================================================================

-- 1. Pastikan kode_event historis tetap utuh; isi booking_code dari kode_event jika kosong
UPDATE public.t_event
SET booking_code = BTRIM(kode_event)
WHERE (booking_code IS NULL OR BTRIM(booking_code) = '')
  AND COALESCE(BTRIM(kode_event), '') <> '';

-- 2. Normalisasi event_category untuk data historis yang belum tepat
UPDATE public.t_event
SET event_category = 'BAZAAR'
WHERE COALESCE(event_category, '') <> 'BAZAAR'
  AND (nama_event ILIKE '%bazar%' OR nama_event ILIKE '%bazzar%');

UPDATE public.t_event
SET event_category = 'LAINNYA'
WHERE COALESCE(event_category, 'KUNJUNGAN') = 'KUNJUNGAN'
  AND (
    LOWER(BTRIM(nama_event)) IN ('ramadhan indah', 'syaamil store')
    OR nama_event ILIKE 'syaamil store%'
  );

UPDATE public.t_event
SET event_category = 'KUNJUNGAN'
WHERE nama_event ILIKE 'kunjungan industri%';

UPDATE public.t_event
SET event_category = 'WISATA_QURAN',
    is_public_published = TRUE
WHERE COALESCE(event_category, 'KUNJUNGAN') = 'KUNJUNGAN'
  AND NOT (nama_event ILIKE 'kunjungan industri%')
  AND (
    nama_event ILIKE 'wq %'
    OR nama_event ILIKE 'paket wq %'
    OR nama_event ILIKE 'wisata quran%'
    OR nama_event ILIKE 'tk %'
    OR nama_event ILIKE 'tpa %'
    OR nama_event ILIKE 'sma %'
    OR nama_event ILIKE 'jsit %'
  );

-- 3. Lengkapi visitor_org_name dari nama_event jika kosong (khusus WISATA_QURAN & KUNJUNGAN)
UPDATE public.t_event
SET visitor_org_name = BTRIM(
  REGEXP_REPLACE(
    REGEXP_REPLACE(
      REGEXP_REPLACE(nama_event, '^(Paket\s+)?WQ\s+', '', 'i'),
      '^Wisata\s+Qur''?an\s*[—\-–]\s*', '', 'i'
    ),
    '\s*\((SESI_[0-9A-Z_]+|VIP_CUSTOM)\)\s*$', '', 'i'
  )
)
WHERE event_category IN ('WISATA_QURAN', 'KUNJUNGAN')
  AND (visitor_org_name IS NULL OR BTRIM(visitor_org_name) = '')
  AND COALESCE(BTRIM(nama_event), '') <> '';

-- 4. Klasifikasi visitor_category_id & visitor_category_name sesuai master t_visitor_group_category
WITH classified AS (
  SELECT
    e.event_id,
    CASE
      -- PAUD / TK / RA
      WHEN (e.nama_event ~* '(^|[^a-z])(paud|tk|tkit|ra|pg\s+ra|tadika|igtk|taam|setia\s+kids)([^a-z]|$)')
        THEN 'PAUD_TK'
      -- Perguruan Tinggi / Mahasiswa
      WHEN (e.nama_event ~* '(^|[^a-z])(universitas|univ|kampus|mahasiswa|politeknik|stai|uin|upi|itb|unpad)([^a-z]|$)')
        THEN 'MAHASISWA'
      -- Instansi Pemerintah / Dinas / BUMN
      WHEN (e.nama_event ~* '(^|[^a-z])(pln|bjb|dinas|pemkot|pemkab|bumn|kementerian|pemerintah)([^a-z]|$)')
        THEN 'INSTANSI_PEMERINTAH'
      -- Korporasi Swasta / Travel / Tour
      WHEN (e.nama_event ~* '(3\s*second|ina\s*cookies|tours?|korporasi|perusahaan|bank\s+syariah|(^|[^a-z])(pt|cv)\s+)')
        THEN 'KORPORASI_SWASTA'
      -- Yayasan / Lembaga Sosial / LAZ
      WHEN (e.nama_event ~* '(wakaf|zakat|yayasan|ypkm|laz|rumah\s+keluarga)')
        THEN 'YAYASAN_SOSIAL'
      -- Keluarga Besar / Umum
      WHEN (e.nama_event ~* '(keluarga\s+besar|rt\s+[0-9]+)')
        THEN 'KELUARGA_UMUM'
      -- SMA / MA / SMK / MAN
      WHEN (e.nama_event ~* '(^|[^a-z])(sma|smait|smat|smk|smks|man|ma)([^a-z]|$)')
        THEN 'SMA_MA_SMK'
      -- SMP / MTs / SMPIT
      WHEN (e.nama_event ~* '(^|[^a-z])(smp|smpit|mts)([^a-z]|$)')
        THEN 'SMP_MTS'
      -- SD / MI / SDIT / Sekolah Dasar / Jaringan Sekolah
      WHEN (e.nama_event ~* '(^|[^a-z])(sd|sdn|sdit|sdi|sdia|sds|sriti|sit|jsit|bmps|kkks|sekolah|bintang\s+madani|al\s+azhar|guru)([^a-z]|$)')
        THEN 'SD_MI'
      -- Pondok Pesantren / Rumah Tahfidz / Rumah Quran
      WHEN (e.nama_event ~* '(ponpes|pesantren|tahfidz|rumah\s+qur|baitul\s+qur|rsq|rtq|pqt|darunnajah|madrasah|hidayatullah|imam\s+bukhari|alfi\s+quran|apw\s+dt|pkbm\s+dt)')
        THEN 'PESANTREN'
      -- TPA / TPQ / LPQ / BTQ / Tahsin
      WHEN (e.nama_event ~* '(^|[^a-z])(tpa|tpq|lpq|btq|tahsin|mq)([^a-z]|$)')
        THEN 'TPA_TPQ'
      -- Majelis Taklim / Pengajian / Masjid
      WHEN (e.nama_event ~* '(^|[^a-z])(mt|majelis|masjid|fkmt|forsitma|salimah|gum)([^a-z]|$)' OR e.nama_event ~* 'ibu-ibu|mt\.')
        THEN 'MAJELIS_TAKLIM'
      -- Default Komunitas Muslim / Pemuda
      ELSE 'KOMUNITAS'
    END AS target_code
  FROM public.t_event e
  WHERE e.event_category IN ('WISATA_QURAN', 'KUNJUNGAN')
    AND (e.visitor_category_id IS NULL OR COALESCE(BTRIM(e.visitor_category_name), '') = '')
)
UPDATE public.t_event e
SET visitor_category_id   = c.category_id,
    visitor_category_name = c.category_name
FROM classified cl
JOIN public.t_visitor_group_category c
  ON UPPER(c.category_code) = cl.target_code
WHERE e.event_id = cl.event_id;

-- 5. Klasifikasi booking_tier (VIP vs REGULAR) untuk seluruh kunjungan
UPDATE public.t_event e
SET booking_tier = 'VIP'
WHERE e.event_category IN ('WISATA_QURAN', 'KUNJUNGAN')
  AND COALESCE(e.booking_tier, 'REGULAR') <> 'VIP'
  AND (
    e.nama_event ~* '(vip|johor|selangor|malaysia|pln|bjb|3\s*second|ina\s*cookies|jsit|bmps|kkks|igtk|forum\s+pondok|wakaf\s+salman|inisiatif\s+zakat|tours?|kunjungan\s+industri)'
    OR EXISTS (
      SELECT 1 FROM public.t_visitor_group_category c
      WHERE c.category_id = e.visitor_category_id
        AND c.category_code IN ('INSTANSI_PEMERINTAH', 'KORPORASI_SWASTA')
    )
  );

UPDATE public.t_event
SET booking_tier = 'REGULAR'
WHERE COALESCE(BTRIM(booking_tier), '') = '';

-- 6. Lengkapi lokasi, slot/jam sesi (hindari bentrok di tanggal sama), peserta, paket & vehicle_breakdown_json
UPDATE public.t_event
SET location_name = 'Galeri & Percetakan Syaamil Quran'
WHERE event_category IN ('WISATA_QURAN', 'KUNJUNGAN')
  AND (location_name IS NULL OR BTRIM(location_name) = '');

-- Assign sesi & jam pada kunjungan historis yang masih belum punya jam sesi (collision-free per tanggal & tier)
WITH ranked_visits AS (
  SELECT
    event_id,
    booking_tier,
    ROW_NUMBER() OVER (
      PARTITION BY COALESCE(tenant_id, 1), event_start_date, booking_tier
      ORDER BY event_id ASC
    ) AS tier_rn
  FROM public.t_event
  WHERE event_category IN ('WISATA_QURAN', 'KUNJUNGAN')
    AND COALESCE(BTRIM(slot_code), '') = ''
    AND event_start_time IS NULL
)
UPDATE public.t_event e
SET is_all_day = FALSE,
    slot_code = CASE
      WHEN rv.booking_tier = 'VIP' AND rv.tier_rn = 1 THEN 'VIP_CUSTOM'
      WHEN rv.booking_tier = 'VIP' THEN 'VIP_CUSTOM_' || rv.tier_rn::text
      WHEN rv.tier_rn = 1 THEN 'SESI_1'
      WHEN rv.tier_rn = 2 THEN 'SESI_2'
      WHEN rv.tier_rn = 3 THEN 'SESI_3'
      ELSE 'SESI_' || rv.tier_rn::text
    END,
    event_start_time = CASE
      WHEN rv.booking_tier = 'VIP' AND rv.tier_rn = 1 THEN '10:00'::time
      WHEN rv.booking_tier = 'VIP' THEN '14:00'::time
      WHEN rv.tier_rn = 1 THEN '09:00'::time
      WHEN rv.tier_rn = 2 THEN '13:00'::time
      ELSE '15:30'::time
    END,
    event_end_time = CASE
      WHEN rv.booking_tier = 'VIP' AND rv.tier_rn = 1 THEN '12:30'::time
      WHEN rv.booking_tier = 'VIP' THEN '16:30'::time
      WHEN rv.tier_rn = 1 THEN '11:30'::time
      WHEN rv.tier_rn = 2 THEN '15:30'::time
      ELSE '17:30'::time
    END
FROM ranked_visits rv
WHERE e.event_id = rv.event_id;

-- Lengkapi jumlah peserta default yang valid (Reguler min. 30 → 45 org, VIP → 20 org) bila masih 0
UPDATE public.t_event
SET visitor_count = CASE WHEN booking_tier = 'VIP' THEN 20 ELSE 45 END
WHERE event_category IN ('WISATA_QURAN', 'KUNJUNGAN')
  AND COALESCE(visitor_count, 0) <= 0;

-- Backfill vehicle_breakdown_json dari vehicle_type/vehicle_count yang sudah ada
UPDATE public.t_event
SET vehicle_breakdown_json = jsonb_build_array(
      jsonb_build_object('type', BTRIM(vehicle_type), 'count', GREATEST(1, COALESCE(vehicle_count, 1)))
    )
WHERE event_category IN ('WISATA_QURAN', 'KUNJUNGAN')
  AND COALESCE(BTRIM(vehicle_type), '') <> ''
  AND (vehicle_breakdown_json IS NULL OR vehicle_breakdown_json = '[]'::jsonb);

-- Isi default kendaraan & breakdown jika masih kosong sama sekali
UPDATE public.t_event
SET vehicle_type = CASE
      WHEN booking_tier = 'VIP' THEN '1 Minibus / Elf / HiAce'
      ELSE '1 Bus Pariwisata'
    END,
    vehicle_count = 1,
    vehicle_breakdown_json = CASE
      WHEN booking_tier = 'VIP' THEN '[{"type":"Minibus / Elf / HiAce","count":1}]'::jsonb
      ELSE '[{"type":"Bus Pariwisata","count":1}]'::jsonb
    END
WHERE event_category IN ('WISATA_QURAN', 'KUNJUNGAN')
  AND (vehicle_type IS NULL OR BTRIM(vehicle_type) = '');

-- Lengkapi paket Wisata Quran untuk kunjungan historis yang belum memiliki paket
UPDATE public.t_event e
SET package_code = p.package_code,
    package_name = p.package_name,
    package_price_per_pax = p.price_per_pax,
    estimated_package_total = ROUND(COALESCE(e.visitor_count, 0) * p.price_per_pax)
FROM public.t_event_package p
WHERE e.event_category = 'WISATA_QURAN'
  AND (e.package_code IS NULL OR BTRIM(e.package_code) = '')
  AND p.package_code = CASE WHEN e.booking_tier = 'VIP' THEN 'VIP-175K' ELSE 'PKT-50K' END;

-- 7. Seeder Idempoten: Tambah jadwal contoh terklasifikasi lengkap (Mahasiswa Reguler, TK/PAUD Multi-Kendaraan Reguler, & Korporasi VIP)
INSERT INTO public.t_event (
  tenant_id, kode_event, booking_code, nama_event, event_category, booking_tier,
  event_desc, event_start_date, event_end_date,
  is_all_day, slot_code, event_start_time, event_end_time,
  location_name, visitor_category_id, visitor_category_name,
  visitor_org_name, visitor_origin_city, visitor_contact_name, visitor_phone, visitor_email,
  visitor_count, vehicle_type, vehicle_count, vehicle_breakdown_json,
  package_code, package_name, package_price_per_pax, estimated_package_total,
  referral_sources, data_confirmed, approval_status, is_public_published,
  source_channel, is_active, is_current_event, event_status,
  approved_by, approved_at, created_by, created_at
)
SELECT
  1,
  'WQ-20261216-SEED01',
  'WQ-20261216-SEED01',
  'Wisata Quran — UKM LDK Universitas Pendidikan Indonesia (SESI_1)',
  'WISATA_QURAN',
  'REGULAR',
  'Studi banding & Wisata Quran mahasiswa LDK UPI Bandung.',
  '2026-12-16'::date,
  '2026-12-16'::date,
  FALSE,
  'SESI_1',
  '09:00'::time,
  '11:30'::time,
  'Galeri & Percetakan Syaamil Quran',
  c.category_id,
  c.category_name,
  'UKM LDK Universitas Pendidikan Indonesia',
  'Kota Bandung',
  'Ahmad Fauzan',
  '081220010001',
  'ldk@upi.edu',
  60,
  '1 Bus Pariwisata + 2 Minibus / Elf / HiAce',
  3,
  '[{"type":"Bus Pariwisata","count":1},{"type":"Minibus / Elf / HiAce","count":2}]'::jsonb,
  p.package_code,
  p.package_name,
  p.price_per_pax,
  ROUND(60 * p.price_per_pax),
  '["Website Syaamil","Media Sosial"]'::jsonb,
  TRUE,
  'APPROVED',
  TRUE,
  'PUBLIC_LP',
  TRUE,
  TRUE,
  'Aktif',
  'system-seed',
  NOW(),
  'system-seed',
  NOW()
FROM public.t_visitor_group_category c
JOIN public.t_event_package p ON p.package_code = 'PKT-75K'
WHERE c.category_code = 'MAHASISWA'
  AND NOT EXISTS (SELECT 1 FROM public.t_event WHERE kode_event = 'WQ-20261216-SEED01')
LIMIT 1;

INSERT INTO public.t_event (
  tenant_id, kode_event, booking_code, nama_event, event_category, booking_tier,
  event_desc, event_start_date, event_end_date,
  is_all_day, slot_code, event_start_time, event_end_time,
  location_name, visitor_category_id, visitor_category_name,
  visitor_org_name, visitor_origin_city, visitor_contact_name, visitor_phone, visitor_email,
  visitor_count, vehicle_type, vehicle_count, vehicle_breakdown_json,
  package_code, package_name, package_price_per_pax, estimated_package_total,
  referral_sources, data_confirmed, approval_status, is_public_published,
  source_channel, is_active, is_current_event, event_status,
  approved_by, approved_at, created_by, created_at
)
SELECT
  1,
  'WQ-20261217-SEED02',
  'WQ-20261217-SEED02',
  'Wisata Quran — TK Islam Terpadu Al-Falah Bandung (SESI_1)',
  'WISATA_QURAN',
  'REGULAR',
  'Field trip edukasi pengenalan mushaf Al-Quran untuk TK/PAUD & pendamping.',
  '2026-12-17'::date,
  '2026-12-17'::date,
  FALSE,
  'SESI_1',
  '09:00'::time,
  '11:30'::time,
  'Galeri & Percetakan Syaamil Quran',
  c.category_id,
  c.category_name,
  'TK Islam Terpadu Al-Falah Bandung',
  'Kota Bandung',
  'Ibu Siti Rahmawati',
  '081220010002',
  'tkalfalah@bandung.sch.id',
  45,
  '1 Bus Pariwisata + 3 Angkot / Angkutan Umum',
  4,
  '[{"type":"Bus Pariwisata","count":1},{"type":"Angkot / Angkutan Umum","count":3}]'::jsonb,
  p.package_code,
  p.package_name,
  p.price_per_pax,
  ROUND(45 * p.price_per_pax),
  '["Tim penjualan Syaamil"]'::jsonb,
  TRUE,
  'APPROVED',
  TRUE,
  'PUBLIC_LP',
  TRUE,
  TRUE,
  'Aktif',
  'system-seed',
  NOW(),
  'system-seed',
  NOW()
FROM public.t_visitor_group_category c
JOIN public.t_event_package p ON p.package_code = 'PKT-50K'
WHERE c.category_code = 'PAUD_TK'
  AND NOT EXISTS (SELECT 1 FROM public.t_event WHERE kode_event = 'WQ-20261217-SEED02')
LIMIT 1;

INSERT INTO public.t_event (
  tenant_id, kode_event, booking_code, nama_event, event_category, booking_tier,
  event_desc, event_start_date, event_end_date,
  is_all_day, slot_code, event_start_time, event_end_time,
  location_name, visitor_category_id, visitor_category_name,
  visitor_org_name, visitor_origin_city, visitor_contact_name, visitor_phone, visitor_email,
  visitor_count, vehicle_type, vehicle_count, vehicle_breakdown_json,
  package_code, package_name, package_price_per_pax, estimated_package_total,
  referral_sources, data_confirmed, approval_status, is_public_published,
  source_channel, is_active, is_current_event, event_status,
  approved_by, approved_at, created_by, created_at
)
SELECT
  1,
  'WQ-20261218-SEED03',
  'WQ-20261218-SEED03',
  'Wisata Quran VIP — Delegasi Bank Syariah Indonesia Cab. Bandung',
  'WISATA_QURAN',
  'VIP',
  'Kunjungan VIP pimpinan & manajemen BSI Cabang Bandung (peserta < 30 orang, ruang VIP).',
  '2026-12-18'::date,
  '2026-12-18'::date,
  FALSE,
  'VIP_CUSTOM',
  '10:00'::time,
  '12:30'::time,
  'Ruang VIP & Galeri Percetakan Syaamil Quran',
  c.category_id,
  c.category_name,
  'Delegasi Bank Syariah Indonesia Cab. Bandung',
  'Kota Bandung',
  'Bpk. Hendra Wijaya',
  '081220010003',
  'corporate@bsi.co.id',
  18,
  '2 Minivan / Mobil Pribadi',
  2,
  '[{"type":"Minivan / Mobil Pribadi","count":2}]'::jsonb,
  p.package_code,
  p.package_name,
  p.price_per_pax,
  ROUND(18 * p.price_per_pax),
  '["Tim penjualan Syaamil"]'::jsonb,
  TRUE,
  'APPROVED',
  TRUE,
  'PUBLIC_LP',
  TRUE,
  TRUE,
  'Aktif',
  'system-seed',
  NOW(),
  'system-seed',
  NOW()
FROM public.t_visitor_group_category c
JOIN public.t_event_package p ON p.package_code = 'VIP-250K'
WHERE c.category_code = 'KORPORASI_SWASTA'
  AND NOT EXISTS (SELECT 1 FROM public.t_event WHERE kode_event = 'WQ-20261218-SEED03')
LIMIT 1;

COMMIT;
