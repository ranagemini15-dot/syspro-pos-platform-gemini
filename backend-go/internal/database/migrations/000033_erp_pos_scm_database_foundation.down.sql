BEGIN;

-- Drop new ERP & SCM tables (reverse dependency order)
DROP TABLE IF EXISTS public.t_erp_journal_outbox CASCADE;
DROP TABLE IF EXISTS public.t_erp_intercompany_tx CASCADE;
DROP TABLE IF EXISTS public.t_erp_doc_sequence CASCADE;
DROP TABLE IF EXISTS public.t_scm_stock_opname_item CASCADE;
DROP TABLE IF EXISTS public.t_scm_stock_opname CASCADE;
DROP TABLE IF EXISTS public.t_scm_stock_transfer_item CASCADE;
DROP TABLE IF EXISTS public.t_scm_stock_transfer CASCADE;
DROP TABLE IF EXISTS public.t_scm_goods_receipt_item CASCADE;
DROP TABLE IF EXISTS public.t_scm_goods_receipt CASCADE;
DROP TABLE IF EXISTS public.t_scm_purchase_order_item CASCADE;
DROP TABLE IF EXISTS public.t_scm_purchase_order CASCADE;

-- Drop added columns on existing tables
ALTER TABLE public.t_promotions              DROP COLUMN IF EXISTS tenant_id CASCADE, DROP COLUMN IF EXISTS entity_id CASCADE;
ALTER TABLE public.t_customer_loyalty_points DROP COLUMN IF EXISTS tenant_id CASCADE;
ALTER TABLE public.t_customer_membership     DROP COLUMN IF EXISTS tenant_id CASCADE;
ALTER TABLE public.t_penjualan_discount_log  DROP COLUMN IF EXISTS tenant_id CASCADE;
ALTER TABLE public.t_payment                 DROP COLUMN IF EXISTS tenant_id CASCADE;
ALTER TABLE public.t_penjualan_detail        DROP COLUMN IF EXISTS tenant_id CASCADE;
ALTER TABLE public.t_qris_log                DROP COLUMN IF EXISTS tenant_id CASCADE, DROP COLUMN IF EXISTS entity_id CASCADE, DROP COLUMN IF EXISTS branch_id CASCADE, DROP COLUMN IF EXISTS outlet_id CASCADE;
ALTER TABLE public.t_sales_event_commission  DROP COLUMN IF EXISTS tenant_id CASCADE, DROP COLUMN IF EXISTS entity_id CASCADE, DROP COLUMN IF EXISTS branch_id CASCADE, DROP COLUMN IF EXISTS outlet_id CASCADE;
ALTER TABLE public.t_transaction_cancel      DROP COLUMN IF EXISTS tenant_id CASCADE, DROP COLUMN IF EXISTS entity_id CASCADE, DROP COLUMN IF EXISTS branch_id CASCADE, DROP COLUMN IF EXISTS outlet_id CASCADE;

ALTER TABLE public.t_pindah_in_master  DROP COLUMN IF EXISTS tenant_id CASCADE, DROP COLUMN IF EXISTS entity_id CASCADE, DROP COLUMN IF EXISTS branch_id CASCADE, DROP COLUMN IF EXISTS outlet_id CASCADE, DROP COLUMN IF EXISTS warehouse_id CASCADE;
ALTER TABLE public.t_pindah_out_master DROP COLUMN IF EXISTS tenant_id CASCADE, DROP COLUMN IF EXISTS entity_id CASCADE, DROP COLUMN IF EXISTS branch_id CASCADE, DROP COLUMN IF EXISTS outlet_id CASCADE, DROP COLUMN IF EXISTS warehouse_id CASCADE;
ALTER TABLE public.t_so_master         DROP COLUMN IF EXISTS tenant_id CASCADE, DROP COLUMN IF EXISTS entity_id CASCADE, DROP COLUMN IF EXISTS branch_id CASCADE, DROP COLUMN IF EXISTS outlet_id CASCADE, DROP COLUMN IF EXISTS warehouse_id CASCADE;
ALTER TABLE public.t_stok_pameran      DROP COLUMN IF EXISTS tenant_id CASCADE, DROP COLUMN IF EXISTS entity_id CASCADE, DROP COLUMN IF EXISTS branch_id CASCADE, DROP COLUMN IF EXISTS outlet_id CASCADE, DROP COLUMN IF EXISTS warehouse_id CASCADE;

ALTER TABLE public.t_retur_master     DROP COLUMN IF EXISTS warehouse_id CASCADE;
ALTER TABLE public.t_pembelian        DROP COLUMN IF EXISTS warehouse_id CASCADE;
ALTER TABLE public.t_stok_histori     DROP COLUMN IF EXISTS warehouse_id CASCADE;
ALTER TABLE public.t_stok_lokasi      DROP COLUMN IF EXISTS warehouse_id CASCADE;
ALTER TABLE public.t_penjualan_master DROP COLUMN IF EXISTS warehouse_id CASCADE;

ALTER TABLE public.t_user_role         DROP COLUMN IF EXISTS tenant_id CASCADE;
ALTER TABLE public.t_document_settings DROP COLUMN IF EXISTS tenant_id CASCADE, DROP COLUMN IF EXISTS entity_id CASCADE;
ALTER TABLE public.t_org_cost_center   DROP COLUMN IF EXISTS tenant_id CASCADE;
ALTER TABLE public.t_fin_bank_account  DROP COLUMN IF EXISTS tenant_id CASCADE, DROP COLUMN IF EXISTS entity_id CASCADE;
ALTER TABLE public.t_fin_profile       DROP COLUMN IF EXISTS tenant_id CASCADE, DROP COLUMN IF EXISTS entity_id CASCADE;

ALTER TABLE public.t_price_list_item   DROP COLUMN IF EXISTS tenant_id CASCADE, DROP COLUMN IF EXISTS kode_produk CASCADE, DROP COLUMN IF EXISTS min_qty CASCADE;
ALTER TABLE public.t_price_list        DROP COLUMN IF EXISTS tenant_id CASCADE, DROP COLUMN IF EXISTS entity_id CASCADE, DROP COLUMN IF EXISTS branch_id CASCADE, DROP COLUMN IF EXISTS outlet_id CASCADE, DROP COLUMN IF EXISTS currency_code CASCADE, DROP COLUMN IF EXISTS priority CASCADE;

ALTER TABLE public.t_inv_transaction   DROP COLUMN IF EXISTS tenant_id CASCADE, DROP COLUMN IF EXISTS entity_id CASCADE, DROP COLUMN IF EXISTS kode_produk CASCADE;
ALTER TABLE public.t_inv_movement      DROP COLUMN IF EXISTS tenant_id CASCADE, DROP COLUMN IF EXISTS branch_id CASCADE, DROP COLUMN IF EXISTS outlet_id CASCADE, DROP COLUMN IF EXISTS is_intercompany CASCADE, DROP COLUMN IF EXISTS counterparty_entity_id CASCADE;
ALTER TABLE public.t_inv_stock_on_hand DROP COLUMN IF EXISTS tenant_id CASCADE, DROP COLUMN IF EXISTS entity_id CASCADE, DROP COLUMN IF EXISTS kode_produk CASCADE;
ALTER TABLE public.t_inv_location      DROP COLUMN IF EXISTS tenant_id CASCADE, DROP COLUMN IF EXISTS entity_id CASCADE;

COMMIT;
