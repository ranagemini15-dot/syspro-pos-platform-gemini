BEGIN;

-- Hanya hapus baris seeder sintetis yang dibuat oleh migrasi 000069; data historis t_event tetap dipertahankan.
DELETE FROM public.t_event
WHERE kode_event IN ('WQ-20261216-SEED01', 'WQ-20261217-SEED02', 'WQ-20261218-SEED03')
  AND created_by = 'system-seed';

COMMIT;
