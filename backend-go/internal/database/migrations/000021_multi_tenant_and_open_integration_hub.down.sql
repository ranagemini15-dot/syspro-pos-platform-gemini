BEGIN;

DROP INDEX IF EXISTS public.idx_t_system_log_tenant;
DROP INDEX IF EXISTS public.idx_t_audit_log_tenant;
DROP INDEX IF EXISTS public.idx_t_discount_rules_tenant;
DROP INDEX IF EXISTS public.idx_t_event_tenant;
DROP INDEX IF EXISTS public.idx_t_promotion_tenant;
DROP INDEX IF EXISTS public.idx_t_sesi_kasir_tenant;
DROP INDEX IF EXISTS public.idx_t_penjualan_master_tenant;
DROP INDEX IF EXISTS public.idx_t_produk_tenant;
DROP INDEX IF EXISTS public.idx_t_pameran_tenant;
DROP INDEX IF EXISTS public.idx_t_org_outlet_tenant;
DROP INDEX IF EXISTS public.idx_t_org_branch_tenant;
DROP INDEX IF EXISTS public.idx_t_customer_tenant_employee_sync;

ALTER TABLE public.t_system_log       DROP COLUMN IF EXISTS tenant_id;
ALTER TABLE public.t_audit_log        DROP COLUMN IF EXISTS tenant_id;
ALTER TABLE public.t_discount_rules   DROP COLUMN IF EXISTS tenant_id;
ALTER TABLE public.t_event            DROP COLUMN IF EXISTS tenant_id;
ALTER TABLE public.t_promotion        DROP COLUMN IF EXISTS tenant_id;
ALTER TABLE public.t_sesi_kasir       DROP COLUMN IF EXISTS tenant_id;
ALTER TABLE public.t_penjualan_master DROP COLUMN IF EXISTS tenant_id;
ALTER TABLE public.t_produk           DROP COLUMN IF EXISTS tenant_id;
ALTER TABLE public.t_pameran          DROP COLUMN IF EXISTS tenant_id;
ALTER TABLE public.t_org_outlet       DROP COLUMN IF EXISTS tenant_id;
ALTER TABLE public.t_org_branch       DROP COLUMN IF EXISTS tenant_id;

ALTER TABLE public.t_customer
    DROP COLUMN IF EXISTS last_synced_at,
    DROP COLUMN IF EXISTS external_employee_id,
    DROP COLUMN IF EXISTS sync_source,
    DROP COLUMN IF EXISTS tenant_id;

DROP TABLE IF EXISTS public.t_integration_logs;
DROP TABLE IF EXISTS public.t_integration_clients;

COMMIT;
