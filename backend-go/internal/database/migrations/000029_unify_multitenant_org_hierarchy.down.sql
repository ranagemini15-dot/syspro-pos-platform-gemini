BEGIN;

-- =============================================================================
-- 000029_unify_multitenant_org_hierarchy.down.sql
-- Symmetric rollback for 000029_unify_multitenant_org_hierarchy.up.sql
-- =============================================================================

DROP INDEX IF EXISTS public.idx_penjualan_master_org_date;
ALTER TABLE public.t_penjualan_master DROP CONSTRAINT IF EXISTS fk_penjualan_master_entity;
ALTER TABLE public.t_penjualan_master DROP CONSTRAINT IF EXISTS fk_penjualan_master_branch;
ALTER TABLE public.t_penjualan_master DROP CONSTRAINT IF EXISTS fk_penjualan_master_outlet;
ALTER TABLE public.t_penjualan_master
    DROP COLUMN IF EXISTS outlet_id,
    DROP COLUMN IF EXISTS branch_id,
    DROP COLUMN IF EXISTS entity_id;

DROP INDEX IF EXISTS public.idx_pameran_outlet_id;
ALTER TABLE public.t_pameran DROP CONSTRAINT IF EXISTS fk_pameran_outlet;
ALTER TABLE public.t_pameran DROP COLUMN IF EXISTS outlet_id;

DROP INDEX IF EXISTS public.idx_org_outlet_tenant_entity;
ALTER TABLE public.t_org_outlet DROP CONSTRAINT IF EXISTS fk_org_outlet_tenant_entity;
ALTER TABLE public.t_org_outlet DROP CONSTRAINT IF EXISTS fk_org_outlet_tenant_branch;
ALTER TABLE public.t_org_branch DROP CONSTRAINT IF EXISTS fk_org_branch_tenant_entity;
ALTER TABLE public.t_org_outlet DROP CONSTRAINT IF EXISTS uq_org_outlet_tenant_pair;
ALTER TABLE public.t_org_branch DROP CONSTRAINT IF EXISTS uq_org_branch_tenant_pair;
ALTER TABLE public.t_org_entity DROP CONSTRAINT IF EXISTS uq_org_entity_tenant_pair;

ALTER TABLE public.t_org_outlet
    DROP COLUMN IF EXISTS is_current_event,
    DROP COLUMN IF EXISTS is_tax_included,
    DROP COLUMN IF EXISTS rounding_value,
    DROP COLUMN IF EXISTS rounding_mode,
    DROP COLUMN IF EXISTS kota,
    DROP COLUMN IF EXISTS alamat,
    DROP COLUMN IF EXISTS entity_id;

COMMIT;
