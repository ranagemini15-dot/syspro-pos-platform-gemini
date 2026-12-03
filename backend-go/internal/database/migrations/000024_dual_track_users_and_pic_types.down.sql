BEGIN;

DROP INDEX IF EXISTS public.idx_t_sales_pic_type;
DROP INDEX IF EXISTS public.idx_t_sales_tenant_id;

ALTER TABLE public.t_sales
    DROP COLUMN IF EXISTS notes,
    DROP COLUMN IF EXISTS phone,
    DROP COLUMN IF EXISTS organization_name,
    DROP COLUMN IF EXISTS tenant_id;

DROP INDEX IF EXISTS public.idx_t_user_valid_until;
DROP INDEX IF EXISTS public.idx_t_user_employee_nik;
DROP INDEX IF EXISTS public.idx_t_user_user_type;

ALTER TABLE public.t_user
    DROP CONSTRAINT IF EXISTS chk_t_user_user_type,
    DROP COLUMN IF EXISTS external_note,
    DROP COLUMN IF EXISTS supervisor_nik,
    DROP COLUMN IF EXISTS valid_until,
    DROP COLUMN IF EXISTS employee_nik,
    DROP COLUMN IF EXISTS user_type;

COMMIT;
