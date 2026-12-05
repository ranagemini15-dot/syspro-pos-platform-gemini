BEGIN;

-- Rollback non-destruktif: hanya menghapus baris yang disisipkan oleh migration_000042 untuk role_id = 2
DELETE FROM public.t_role_menu_access
WHERE role_id = 2
  AND created_by = 'migration_000042';

COMMIT;
