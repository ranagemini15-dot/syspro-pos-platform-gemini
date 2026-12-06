BEGIN;

DROP INDEX IF EXISTS public.uq_t_org_address_primary;
DROP INDEX IF EXISTS public.idx_t_org_address_owner;

ALTER TABLE public.t_org_address
    DROP COLUMN IF EXISTS updated_at,
    DROP COLUMN IF EXISTS updated_by,
    DROP COLUMN IF EXISTS is_active,
    DROP COLUMN IF EXISTS is_primary,
    DROP COLUMN IF EXISTS maps_url,
    DROP COLUMN IF EXISTS pic_name,
    DROP COLUMN IF EXISTS email,
    DROP COLUMN IF EXISTS phone,
    DROP COLUMN IF EXISTS country,
    DROP COLUMN IF EXISTS kecamatan,
    DROP COLUMN IF EXISTS kelurahan,
    DROP COLUMN IF EXISTS label,
    DROP COLUMN IF EXISTS address_type,
    DROP COLUMN IF EXISTS owner_id,
    DROP COLUMN IF EXISTS owner_level,
    DROP COLUMN IF EXISTS tenant_id;

ALTER TABLE public.t_org_outlet
    DROP COLUMN IF EXISTS maps_url,
    DROP COLUMN IF EXISTS operating_hours,
    DROP COLUMN IF EXISTS manager_phone,
    DROP COLUMN IF EXISTS manager_name,
    DROP COLUMN IF EXISTS kode_pos,
    DROP COLUMN IF EXISTS provinsi;

ALTER TABLE public.t_org_branch
    DROP COLUMN IF EXISTS timezone,
    DROP COLUMN IF EXISTS manager_phone,
    DROP COLUMN IF EXISTS manager_name,
    DROP COLUMN IF EXISTS logo_url,
    DROP COLUMN IF EXISTS email,
    DROP COLUMN IF EXISTS phone,
    DROP COLUMN IF EXISTS kode_pos,
    DROP COLUMN IF EXISTS provinsi,
    DROP COLUMN IF EXISTS kota,
    DROP COLUMN IF EXISTS alamat;

ALTER TABLE public.t_org_entity
    DROP COLUMN IF EXISTS bank_account_holder,
    DROP COLUMN IF EXISTS bank_account_no,
    DROP COLUMN IF EXISTS bank_name,
    DROP COLUMN IF EXISTS pic_name,
    DROP COLUMN IF EXISTS is_pkp,
    DROP COLUMN IF EXISTS website,
    DROP COLUMN IF EXISTS email,
    DROP COLUMN IF EXISTS kode_pos,
    DROP COLUMN IF EXISTS provinsi,
    DROP COLUMN IF EXISTS kota;

ALTER TABLE public.t_org_tenant
    DROP COLUMN IF EXISTS default_timezone,
    DROP COLUMN IF EXISTS npwp,
    DROP COLUMN IF EXISTS website,
    DROP COLUMN IF EXISTS email,
    DROP COLUMN IF EXISTS phone,
    DROP COLUMN IF EXISTS kode_pos,
    DROP COLUMN IF EXISTS provinsi,
    DROP COLUMN IF EXISTS kota,
    DROP COLUMN IF EXISTS alamat;

COMMIT;
