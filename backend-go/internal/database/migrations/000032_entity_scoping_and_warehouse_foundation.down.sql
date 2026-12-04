BEGIN;

ALTER TABLE public.t_org_outlet DROP COLUMN IF EXISTS default_warehouse_id CASCADE;

DROP INDEX IF EXISTS public.idx_inv_warehouse_org;
ALTER TABLE public.t_inv_warehouse
    DROP COLUMN IF EXISTS tenant_id CASCADE,
    DROP COLUMN IF EXISTS entity_id CASCADE,
    DROP COLUMN IF EXISTS outlet_id CASCADE;

DROP INDEX IF EXISTS public.idx_t_produk_tenant_entity;
DROP INDEX IF EXISTS public.idx_t_kategori_tenant_entity;
DROP INDEX IF EXISTS public.idx_t_suplier_tenant_entity;
DROP INDEX IF EXISTS public.idx_t_paket_tenant_entity;
DROP INDEX IF EXISTS public.idx_t_discount_rules_scope;
DROP INDEX IF EXISTS public.idx_t_promotion_scope;
DROP INDEX IF EXISTS public.idx_t_event_scope;

ALTER TABLE public.t_event          DROP COLUMN IF EXISTS entity_id CASCADE, DROP COLUMN IF EXISTS branch_id CASCADE, DROP COLUMN IF EXISTS outlet_id CASCADE;
ALTER TABLE public.t_promotion      DROP COLUMN IF EXISTS entity_id CASCADE, DROP COLUMN IF EXISTS branch_id CASCADE, DROP COLUMN IF EXISTS outlet_id CASCADE;
ALTER TABLE public.t_discount_rules DROP COLUMN IF EXISTS entity_id CASCADE, DROP COLUMN IF EXISTS branch_id CASCADE, DROP COLUMN IF EXISTS outlet_id CASCADE;
ALTER TABLE public.t_paket          DROP COLUMN IF EXISTS entity_id CASCADE;
ALTER TABLE public.t_suplier        DROP COLUMN IF EXISTS entity_id CASCADE;
ALTER TABLE public.t_kategori       DROP COLUMN IF EXISTS entity_id CASCADE;
ALTER TABLE public.t_produk         DROP COLUMN IF EXISTS entity_id CASCADE;

COMMIT;
