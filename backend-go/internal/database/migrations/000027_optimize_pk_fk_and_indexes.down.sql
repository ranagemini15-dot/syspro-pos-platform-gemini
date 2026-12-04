BEGIN;

-- =============================================================================
-- 000027_optimize_pk_fk_and_indexes.down.sql
-- Symmetric rollback for 000027_optimize_pk_fk_and_indexes.up.sql
-- =============================================================================

-- 1. Drop Multi-Tenant leading indexes
DROP INDEX IF EXISTS public.idx_broadcast_msg_tenant_id;
DROP INDEX IF EXISTS public.idx_cfd_ads_tenant_id;
DROP INDEX IF EXISTS public.idx_system_log_tenant_id;
DROP INDEX IF EXISTS public.idx_audit_log_tenant_id;
DROP INDEX IF EXISTS public.idx_integration_logs_tenant_id;
DROP INDEX IF EXISTS public.idx_integration_clients_tenant_id;
DROP INDEX IF EXISTS public.idx_membership_tenant_id;
DROP INDEX IF EXISTS public.idx_sesi_kasir_tenant_id;
DROP INDEX IF EXISTS public.idx_sales_tenant_id;
DROP INDEX IF EXISTS public.idx_promotion_tenant_id;
DROP INDEX IF EXISTS public.idx_discount_rules_tenant_id;
DROP INDEX IF EXISTS public.idx_event_tenant_id;
DROP INDEX IF EXISTS public.idx_penjualan_master_tenant_date;
DROP INDEX IF EXISTS public.idx_produk_tenant_id;
DROP INDEX IF EXISTS public.idx_customer_tenant_id;
DROP INDEX IF EXISTS public.idx_user_scope_tenant_id;
DROP INDEX IF EXISTS public.idx_user_tenant_id;
DROP INDEX IF EXISTS public.idx_pameran_tenant_id;
DROP INDEX IF EXISTS public.idx_org_outlet_tenant_id;
DROP INDEX IF EXISTS public.idx_org_branch_tenant_id;
DROP INDEX IF EXISTS public.idx_org_entity_tenant_id;

-- 2. Drop FK covering indexes
DROP INDEX IF EXISTS public.idx_cfd_template_sched_tpl_id;
DROP INDEX IF EXISTS public.idx_event_promo_event_id;
DROP INDEX IF EXISTS public.idx_promo_customers_promo_id;
DROP INDEX IF EXISTS public.idx_promo_benefits_discount_id;
DROP INDEX IF EXISTS public.idx_promo_benefits_promo_id;
DROP INDEX IF EXISTS public.idx_promotion_type_id;
DROP INDEX IF EXISTS public.idx_retur_detail_produk;
DROP INDEX IF EXISTS public.idx_retur_detail_nomor;
DROP INDEX IF EXISTS public.idx_pembelian_detail_produk;
DROP INDEX IF EXISTS public.idx_pembelian_detail_faktur;
DROP INDEX IF EXISTS public.idx_paket_detail_kode_produk;
DROP INDEX IF EXISTS public.idx_paket_detail_kode_paket;
DROP INDEX IF EXISTS public.idx_so_detail_kode_suplier;
DROP INDEX IF EXISTS public.idx_so_detail_kode_produk;
DROP INDEX IF EXISTS public.idx_so_detail_nomor_so;
DROP INDEX IF EXISTS public.idx_so_master_kode_pameran;
DROP INDEX IF EXISTS public.idx_produk_kode_suplier;
DROP INDEX IF EXISTS public.idx_terminal_outlet_id;
DROP INDEX IF EXISTS public.idx_org_outlet_branch_id;
DROP INDEX IF EXISTS public.idx_org_branch_entity_id;
DROP INDEX IF EXISTS public.idx_user_scope_outlet_id;
DROP INDEX IF EXISTS public.idx_user_scope_branch_id;
DROP INDEX IF EXISTS public.idx_user_scope_entity_id;
DROP INDEX IF EXISTS public.idx_user_scope_role_id;
DROP INDEX IF EXISTS public.idx_user_scope_user_tenant;
DROP INDEX IF EXISTS public.idx_user_pameran_id;
DROP INDEX IF EXISTS public.idx_user_default_outlet_id;
DROP INDEX IF EXISTS public.idx_user_outlet_id;
DROP INDEX IF EXISTS public.idx_user_branch_id;
DROP INDEX IF EXISTS public.idx_user_entity_id;
DROP INDEX IF EXISTS public.idx_user_role_id;
DROP INDEX IF EXISTS public.idx_menu_parent_id;
DROP INDEX IF EXISTS public.idx_rma_menu_id;
DROP INDEX IF EXISTS public.idx_rma_role_menu;
DROP INDEX IF EXISTS public.idx_sales_event_comm_sales_id;
DROP INDEX IF EXISTS public.idx_sales_event_comm_event_id;
DROP INDEX IF EXISTS public.idx_sales_manager_id;
DROP INDEX IF EXISTS public.idx_sales_customer_id;
DROP INDEX IF EXISTS public.idx_loyalty_points_tx;
DROP INDEX IF EXISTS public.idx_membership_benefits_tier;
DROP INDEX IF EXISTS public.idx_customer_membership_tier;
DROP INDEX IF EXISTS public.idx_qris_log_penjualan;
DROP INDEX IF EXISTS public.idx_cfd_feedback_penjualan;
DROP INDEX IF EXISTS public.idx_tx_cancel_pameran_id;
DROP INDEX IF EXISTS public.idx_tx_cancel_user_id;
DROP INDEX IF EXISTS public.idx_tx_cancel_kode_penjualan;
DROP INDEX IF EXISTS public.idx_pjl_disc_log_promotion_id;
DROP INDEX IF EXISTS public.idx_pjl_disc_log_event_id;
DROP INDEX IF EXISTS public.idx_pjl_disc_log_discount_id;
DROP INDEX IF EXISTS public.idx_pjl_disc_log_kode_penjualan;
DROP INDEX IF EXISTS public.idx_penjualan_master_kode_pameran;

-- 3. Drop newly added core FKs
ALTER TABLE public.t_qris_log               DROP CONSTRAINT IF EXISTS fk_qris_log_penjualan;
ALTER TABLE public.t_cfd_feedback           DROP CONSTRAINT IF EXISTS fk_cfd_feedback_penjualan;
ALTER TABLE public.t_pembelian_detail       DROP CONSTRAINT IF EXISTS fk_pembelian_detail_produk;
ALTER TABLE public.t_paket_detail           DROP CONSTRAINT IF EXISTS fk_paket_detail_produk;
ALTER TABLE public.t_penjualan_discount_log DROP CONSTRAINT IF EXISTS fk_pjl_disc_log_promotion;
ALTER TABLE public.t_penjualan_discount_log DROP CONSTRAINT IF EXISTS fk_pjl_disc_log_event;
ALTER TABLE public.t_penjualan_discount_log DROP CONSTRAINT IF EXISTS fk_pjl_disc_log_penjualan;
ALTER TABLE public.t_user_scope             DROP CONSTRAINT IF EXISTS fk_user_scope_outlet;
ALTER TABLE public.t_user_scope             DROP CONSTRAINT IF EXISTS fk_user_scope_branch;
ALTER TABLE public.t_user_scope             DROP CONSTRAINT IF EXISTS fk_user_scope_entity;
ALTER TABLE public.t_user_scope             DROP CONSTRAINT IF EXISTS fk_user_scope_tenant;
ALTER TABLE public.t_user_scope             DROP CONSTRAINT IF EXISTS fk_user_scope_role;
ALTER TABLE public.t_user_scope             DROP CONSTRAINT IF EXISTS fk_user_scope_user;

-- 4. Drop newly added Primary Keys (leaving surrogate columns intact to avoid destructive data drops)
ALTER TABLE public.t_user_data         DROP CONSTRAINT IF EXISTS t_user_data_pkey;
ALTER TABLE public.t_asmbd_detail      DROP CONSTRAINT IF EXISTS t_asmbd_detail_pkey;
ALTER TABLE public.t_asmb              DROP CONSTRAINT IF EXISTS t_asmb_pkey;
ALTER TABLE public.t_pindah_out_detail DROP CONSTRAINT IF EXISTS t_pindah_out_detail_pkey;
ALTER TABLE public.t_pindah_in_detail  DROP CONSTRAINT IF EXISTS t_pindah_in_detail_pkey;
ALTER TABLE public.t_retur_detail      DROP CONSTRAINT IF EXISTS t_retur_detail_pkey;
ALTER TABLE public.t_paket_detail      DROP CONSTRAINT IF EXISTS t_paket_detail_pkey;
ALTER TABLE public.t_so_detail         DROP CONSTRAINT IF EXISTS t_so_detail_pkey;
ALTER TABLE public.t_penjualan_detail  DROP CONSTRAINT IF EXISTS t_penjualan_detail_pkey;
ALTER TABLE public.t_stok_pameran      DROP CONSTRAINT IF EXISTS t_stok_pameran_pkey;
ALTER TABLE public.t_user_config       DROP CONSTRAINT IF EXISTS t_user_config_pkey;
ALTER TABLE public.t_broadcast_msg     DROP CONSTRAINT IF EXISTS t_broadcast_msg_pkey;
ALTER TABLE public.t_pembelian_detail  DROP CONSTRAINT IF EXISTS t_pembelian_detail_pkey;
ALTER TABLE public.t_arus_kas          DROP CONSTRAINT IF EXISTS t_arus_kas_pkey;
ALTER TABLE public.t_sales_type        DROP CONSTRAINT IF EXISTS t_sales_type_pkey;
ALTER TABLE public.t_area              DROP CONSTRAINT IF EXISTS t_area_pkey;
ALTER TABLE public.t_audit_log         DROP CONSTRAINT IF EXISTS t_audit_log_pkey;
ALTER TABLE public.t_activity_log      DROP CONSTRAINT IF EXISTS t_activity_log_pkey;
ALTER TABLE public.t_app_version       DROP CONSTRAINT IF EXISTS t_app_version_pkey;
ALTER TABLE public.t_app_config        DROP CONSTRAINT IF EXISTS t_app_config_pkey;

COMMIT;
