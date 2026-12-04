BEGIN;

-- Drop indexes
DROP INDEX IF EXISTS public.idx_t_kategori_tenant;
DROP INDEX IF EXISTS public.idx_t_suplier_tenant;
DROP INDEX IF EXISTS public.idx_t_satuan_tenant;
DROP INDEX IF EXISTS public.idx_t_paket_tenant;
DROP INDEX IF EXISTS public.idx_t_pay_methode_tenant;
DROP INDEX IF EXISTS public.idx_t_bank_tenant_entity;
DROP INDEX IF EXISTS public.idx_t_app_config_tenant;
DROP INDEX IF EXISTS public.idx_t_cfd_ticker_tenant;
DROP INDEX IF EXISTS public.idx_t_cfd_template_tenant;
DROP INDEX IF EXISTS public.idx_t_sesi_kasir_org;
DROP INDEX IF EXISTS public.idx_t_arus_kas_org;
DROP INDEX IF EXISTS public.idx_t_stok_lokasi_org;
DROP INDEX IF EXISTS public.idx_t_stok_histori_org;
DROP INDEX IF EXISTS public.idx_t_pembelian_org;
DROP INDEX IF EXISTS public.idx_t_retur_master_org;
DROP INDEX IF EXISTS public.idx_t_pengeluaran_org;
DROP INDEX IF EXISTS public.idx_t_terminal_org;
DROP INDEX IF EXISTS public.idx_t_terminal_setting_org;
DROP INDEX IF EXISTS public.idx_t_cfd_feedback_org;

-- Drop added columns (CASCADE removes the FKs added in up migration)
ALTER TABLE public.t_cfd_feedback     DROP COLUMN IF EXISTS tenant_id CASCADE, DROP COLUMN IF EXISTS entity_id CASCADE, DROP COLUMN IF EXISTS branch_id CASCADE, DROP COLUMN IF EXISTS outlet_id CASCADE;
ALTER TABLE public.t_terminal_setting DROP COLUMN IF EXISTS tenant_id CASCADE, DROP COLUMN IF EXISTS outlet_id CASCADE;
ALTER TABLE public.t_terminal         DROP COLUMN IF EXISTS tenant_id CASCADE, DROP COLUMN IF EXISTS entity_id CASCADE, DROP COLUMN IF EXISTS branch_id CASCADE;
ALTER TABLE public.t_pengeluaran      DROP COLUMN IF EXISTS tenant_id CASCADE, DROP COLUMN IF EXISTS entity_id CASCADE, DROP COLUMN IF EXISTS branch_id CASCADE, DROP COLUMN IF EXISTS outlet_id CASCADE;
ALTER TABLE public.t_retur_master     DROP COLUMN IF EXISTS tenant_id CASCADE, DROP COLUMN IF EXISTS entity_id CASCADE, DROP COLUMN IF EXISTS branch_id CASCADE, DROP COLUMN IF EXISTS outlet_id CASCADE;
ALTER TABLE public.t_pembelian        DROP COLUMN IF EXISTS tenant_id CASCADE, DROP COLUMN IF EXISTS entity_id CASCADE, DROP COLUMN IF EXISTS branch_id CASCADE, DROP COLUMN IF EXISTS outlet_id CASCADE;
ALTER TABLE public.t_stok_histori     DROP COLUMN IF EXISTS tenant_id CASCADE, DROP COLUMN IF EXISTS entity_id CASCADE, DROP COLUMN IF EXISTS branch_id CASCADE, DROP COLUMN IF EXISTS outlet_id CASCADE;
ALTER TABLE public.t_stok_lokasi      DROP COLUMN IF EXISTS tenant_id CASCADE, DROP COLUMN IF EXISTS entity_id CASCADE, DROP COLUMN IF EXISTS branch_id CASCADE, DROP COLUMN IF EXISTS outlet_id CASCADE;
ALTER TABLE public.t_arus_kas         DROP COLUMN IF EXISTS tenant_id CASCADE, DROP COLUMN IF EXISTS entity_id CASCADE, DROP COLUMN IF EXISTS branch_id CASCADE, DROP COLUMN IF EXISTS outlet_id CASCADE;
ALTER TABLE public.t_sesi_kasir       DROP COLUMN IF EXISTS entity_id CASCADE, DROP COLUMN IF EXISTS branch_id CASCADE, DROP COLUMN IF EXISTS outlet_id CASCADE;
ALTER TABLE public.t_bank             DROP COLUMN IF EXISTS tenant_id CASCADE, DROP COLUMN IF EXISTS entity_id CASCADE;
ALTER TABLE public.t_cfd_template     DROP COLUMN IF EXISTS tenant_id CASCADE;
ALTER TABLE public.t_cfd_ticker       DROP COLUMN IF EXISTS tenant_id CASCADE;
ALTER TABLE public.t_app_config       DROP COLUMN IF EXISTS tenant_id CASCADE;
ALTER TABLE public.t_pay_methode      DROP COLUMN IF EXISTS tenant_id CASCADE;
ALTER TABLE public.t_paket            DROP COLUMN IF EXISTS tenant_id CASCADE;
ALTER TABLE public.t_satuan           DROP COLUMN IF EXISTS tenant_id CASCADE;
ALTER TABLE public.t_suplier          DROP COLUMN IF EXISTS tenant_id CASCADE;
ALTER TABLE public.t_kategori         DROP COLUMN IF EXISTS tenant_id CASCADE;

COMMIT;
