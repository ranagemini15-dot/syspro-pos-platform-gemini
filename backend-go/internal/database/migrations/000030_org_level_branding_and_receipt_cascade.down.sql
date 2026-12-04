BEGIN;

ALTER TABLE public.t_org_outlet
    DROP COLUMN IF EXISTS logo_url;

ALTER TABLE public.t_org_entity
    DROP COLUMN IF EXISTS logo_url,
    DROP COLUMN IF EXISTS alamat,
    DROP COLUMN IF EXISTS phone;

COMMIT;
