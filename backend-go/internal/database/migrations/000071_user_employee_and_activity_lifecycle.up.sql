-- 000071_user_employee_and_activity_lifecycle.up.sql
-- 1. Tambah kolom event_id di public.t_user agar akun pameran/outsource dapat mengikuti masa aktif t_event maupun t_pameran
-- 2. Trigger otomatis: saat karyawan non-aktif / bukan karyawan lagi (t_customer.is_employee -> 'N'), akun EMPLOYEE otomatis nonaktif & sesi diputus
-- 3. Trigger otomatis: saat jadwal/status t_event atau t_pameran berubah/ditutup, valid_until & status akun OUTSOURCE ikut sinkron

BEGIN;

ALTER TABLE public.t_user
    ADD COLUMN IF NOT EXISTS event_id INTEGER;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_user_event'
    ) THEN
        ALTER TABLE public.t_user
            ADD CONSTRAINT fk_user_event
            FOREIGN KEY (event_id)
            REFERENCES public.t_event(event_id)
            ON DELETE SET NULL;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_t_user_event_id ON public.t_user (event_id) WHERE event_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_t_user_employee_nik_lower ON public.t_user (LOWER(BTRIM(employee_nik))) WHERE employee_nik IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_t_customer_is_employee_nama ON public.t_customer (UPPER(BTRIM(COALESCE(is_employee, 'N'))), nama_customer);

-- =============================================================================
-- Trigger 1: Karyawan Non-Aktif / Bukan Karyawan Lagi -> User EMPLOYEE Auto-Nonaktif
-- =============================================================================
CREATE OR REPLACE FUNCTION public.fn_sync_user_on_employee_change()
RETURNS TRIGGER AS $$
DECLARE
    v_old_emp BOOLEAN := UPPER(BTRIM(COALESCE(OLD.is_employee::text, 'N'))) IN ('Y', '1', 'TRUE', 'T');
    v_new_emp BOOLEAN := FALSE;
    v_nik_old TEXT := LOWER(BTRIM(COALESCE(OLD.kode_customer, '')));
    v_nik_new TEXT := '';
    v_deactivated_ids INTEGER[];
BEGIN
    IF TG_OP = 'UPDATE' THEN
        v_new_emp := UPPER(BTRIM(COALESCE(NEW.is_employee::text, 'N'))) IN ('Y', '1', 'TRUE', 'T');
        v_nik_new := LOWER(BTRIM(COALESCE(NEW.kode_customer, '')));
    END IF;

    IF v_old_emp AND NOT v_new_emp THEN
        WITH updated AS (
            UPDATE public.t_user u
            SET active     = '0',
                is_login   = FALSE,
                updated_by = 'auto-emp-sync',
                updated_at = NOW()
            WHERE u.deleted_at IS NULL
              AND UPPER(COALESCE(u.user_type, 'EMPLOYEE')) = 'EMPLOYEE'
              AND COALESCE(u.role_id, 0) <> 99
              AND LOWER(BTRIM(COALESCE(u.user_name, ''))) <> 'admin'
              AND NULLIF(BTRIM(COALESCE(u.employee_nik, '')), '') IS NOT NULL
              AND (
                  (v_nik_old <> '' AND LOWER(BTRIM(u.employee_nik)) = v_nik_old)
                  OR (v_nik_new <> '' AND LOWER(BTRIM(u.employee_nik)) = v_nik_new)
              )
              AND UPPER(BTRIM(COALESCE(u.active::text, '0'))) IN ('1', 'Y', 'TRUE', 'T')
            RETURNING u.user_id
        )
        SELECT ARRAY_AGG(user_id) INTO v_deactivated_ids FROM updated;

        IF v_deactivated_ids IS NOT NULL AND to_regclass('public.t_user_sessions') IS NOT NULL THEN
            UPDATE public.t_user_sessions
            SET status        = 'KICKED',
                logout_at     = NOW(),
                revoked_by    = 'auto-emp-sync',
                revoke_reason = 'Karyawan non-aktif / bukan karyawan lagi'
            WHERE user_id = ANY(v_deactivated_ids)
              AND status = 'ACTIVE';
        END IF;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_sync_user_on_employee_change ON public.t_customer;
CREATE TRIGGER trg_sync_user_on_employee_change
AFTER UPDATE OF is_employee OR DELETE ON public.t_customer
FOR EACH ROW
EXECUTE FUNCTION public.fn_sync_user_on_employee_change();

-- =============================================================================
-- Trigger 2: Perubahan Jadwal / Penutupan Event (t_event) -> Sync User OUTSOURCE
-- =============================================================================
CREATE OR REPLACE FUNCTION public.fn_sync_user_on_event_lifecycle()
RETURNS TRIGGER AS $$
DECLARE
    v_valid_until TIMESTAMPTZ;
    v_closed      BOOLEAN;
    v_kicked_ids  INTEGER[];
BEGIN
    IF COALESCE(NEW.is_all_day, TRUE) OR NEW.event_end_time IS NULL THEN
        v_valid_until := (NEW.event_end_date::timestamp + INTERVAL '23 hours 59 minutes 59 seconds') AT TIME ZONE 'Asia/Jakarta';
    ELSE
        v_valid_until := (NEW.event_end_date::timestamp + NEW.event_end_time) AT TIME ZONE 'Asia/Jakarta';
    END IF;

    v_closed := (NEW.event_closed_at IS NOT NULL)
        OR (COALESCE(NEW.is_active, TRUE) = FALSE)
        OR (LOWER(BTRIM(COALESCE(NEW.event_status, ''))) IN ('batal', 'dibatalkan', 'cancelled', 'canceled', 'selesai', 'closed', 'nonaktif'));

    IF v_closed OR v_valid_until < NOW() THEN
        WITH updated AS (
            UPDATE public.t_user u
            SET valid_until = v_valid_until,
                active      = '0',
                is_login    = FALSE,
                updated_by  = 'auto-event-sync',
                updated_at  = NOW()
            WHERE u.deleted_at IS NULL
              AND u.event_id = NEW.event_id
              AND UPPER(COALESCE(u.user_type, '')) = 'OUTSOURCE'
              AND COALESCE(u.role_id, 0) <> 99
            RETURNING u.user_id
        )
        SELECT ARRAY_AGG(user_id) INTO v_kicked_ids FROM updated;

        IF v_kicked_ids IS NOT NULL AND to_regclass('public.t_user_sessions') IS NOT NULL THEN
            UPDATE public.t_user_sessions
            SET status        = 'KICKED',
                logout_at     = NOW(),
                revoked_by    = 'auto-event-sync',
                revoke_reason = 'Masa aktif kegiatan event telah berakhir atau ditutup'
            WHERE user_id = ANY(v_kicked_ids)
              AND status = 'ACTIVE';
        END IF;
    ELSE
        UPDATE public.t_user u
        SET valid_until = v_valid_until,
            active      = CASE WHEN u.updated_by = 'auto-event-sync' THEN '1' ELSE u.active END,
            updated_at  = NOW()
        WHERE u.deleted_at IS NULL
          AND u.event_id = NEW.event_id
          AND UPPER(COALESCE(u.user_type, '')) = 'OUTSOURCE'
          AND COALESCE(u.role_id, 0) <> 99;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_sync_user_on_event_lifecycle ON public.t_event;
CREATE TRIGGER trg_sync_user_on_event_lifecycle
AFTER UPDATE OF event_end_date, event_end_time, is_all_day, is_active, event_closed_at, event_status ON public.t_event
FOR EACH ROW
EXECUTE FUNCTION public.fn_sync_user_on_event_lifecycle();

-- =============================================================================
-- Trigger 3: Perubahan Jadwal / Status Pameran (t_pameran) -> Sync User OUTSOURCE
-- =============================================================================
CREATE OR REPLACE FUNCTION public.fn_sync_user_on_pameran_lifecycle()
RETURNS TRIGGER AS $$
DECLARE
    v_valid_until TIMESTAMPTZ;
    v_closed      BOOLEAN;
    v_kicked_ids  INTEGER[];
BEGIN
    IF NEW.tanggal_end IS NOT NULL THEN
        v_valid_until := (NEW.tanggal_end::timestamp + INTERVAL '23 hours 59 minutes 59 seconds') AT TIME ZONE 'Asia/Jakarta';
    END IF;

    v_closed := (COALESCE(NEW.is_active, TRUE) = FALSE);

    IF v_closed OR (v_valid_until IS NOT NULL AND v_valid_until < NOW()) THEN
        WITH updated AS (
            UPDATE public.t_user u
            SET valid_until = COALESCE(v_valid_until, u.valid_until),
                active      = '0',
                is_login    = FALSE,
                updated_by  = 'auto-pameran-sync',
                updated_at  = NOW()
            WHERE u.deleted_at IS NULL
              AND u.pameran_id = NEW.pameran_id
              AND u.event_id IS NULL
              AND UPPER(COALESCE(u.user_type, '')) = 'OUTSOURCE'
              AND COALESCE(u.role_id, 0) <> 99
            RETURNING u.user_id
        )
        SELECT ARRAY_AGG(user_id) INTO v_kicked_ids FROM updated;

        IF v_kicked_ids IS NOT NULL AND to_regclass('public.t_user_sessions') IS NOT NULL THEN
            UPDATE public.t_user_sessions
            SET status        = 'KICKED',
                logout_at     = NOW(),
                revoked_by    = 'auto-pameran-sync',
                revoke_reason = 'Masa aktif pameran telah berakhir atau dinonaktifkan'
            WHERE user_id = ANY(v_kicked_ids)
              AND status = 'ACTIVE';
        END IF;
    ELSE
        UPDATE public.t_user u
        SET valid_until = COALESCE(v_valid_until, u.valid_until),
            active      = CASE WHEN u.updated_by = 'auto-pameran-sync' THEN '1' ELSE u.active END,
            updated_at  = NOW()
        WHERE u.deleted_at IS NULL
          AND u.pameran_id = NEW.pameran_id
          AND u.event_id IS NULL
          AND UPPER(COALESCE(u.user_type, '')) = 'OUTSOURCE'
          AND COALESCE(u.role_id, 0) <> 99;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_sync_user_on_pameran_lifecycle ON public.t_pameran;
CREATE TRIGGER trg_sync_user_on_pameran_lifecycle
AFTER UPDATE OF tanggal_end, is_active, is_current_event ON public.t_pameran
FOR EACH ROW
EXECUTE FUNCTION public.fn_sync_user_on_pameran_lifecycle();

-- =============================================================================
-- Rekonsiliasi Awal: Nonaktifkan user EMPLOYEE eksisting yang NIK-nya sudah bukan karyawan aktif
-- =============================================================================
UPDATE public.t_user u
SET active     = '0',
    is_login   = FALSE,
    updated_by = 'migration-000071',
    updated_at = NOW()
WHERE u.deleted_at IS NULL
  AND UPPER(COALESCE(u.user_type, 'EMPLOYEE')) = 'EMPLOYEE'
  AND COALESCE(u.role_id, 0) <> 99
  AND LOWER(BTRIM(COALESCE(u.user_name, ''))) <> 'admin'
  AND NULLIF(BTRIM(COALESCE(u.employee_nik, '')), '') IS NOT NULL
  AND UPPER(BTRIM(COALESCE(u.active::text, '0'))) IN ('1', 'Y', 'TRUE', 'T')
  AND NOT EXISTS (
      SELECT 1
      FROM public.t_customer c
      WHERE LOWER(BTRIM(c.kode_customer)) = LOWER(BTRIM(u.employee_nik))
        AND UPPER(BTRIM(COALESCE(c.is_employee::text, 'N'))) IN ('Y', '1', 'TRUE', 'T')
  );

COMMIT;