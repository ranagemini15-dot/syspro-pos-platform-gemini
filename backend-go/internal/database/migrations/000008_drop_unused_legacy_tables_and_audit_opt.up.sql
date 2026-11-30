-- 000008_drop_unused_legacy_tables_and_audit_opt.up.sql
-- Drops 49 verified 0-row redundant/draft tables (NOT used in backend-go, web-pos,
-- SYSPro_Manufacturing_WebAPI_de24_2026116, or PointOfSales2022WebApiCorlabVer2NullMeansAll).
-- Preserves & optimizes t_audit_log + t_broadcast_msg for modern POS Audit Trail & Broadcasts.

DROP TABLE IF EXISTS
    public.t_pos_discount_dtl,
    public.t_pos_discount_hdr,
    public.t_pos_payment,
    public.t_pos_payment_qris,
    public.t_pos_sales_dtl,
    public.t_pos_sales_hdr,
    public.t_pos_session,
    public.t_pos_shift,
    public.t_pos_shift_cash,
    public.t_cashier_closing_shift,
    public.t_cashier_open_shift,
    public.t_cashier_session,
    public.t_transaction_log,
    public.t_toko_profile,
    public.t_user_access,
    public.t_user_access_branch,
    public.t_user_access_entity,
    public.t_user_access_global,
    public.t_user_access_outlet,
    public.t_user_access_tenant,
    public.t_user_akses_toko,
    public.t_user_login_log,
    public.t_user_outlet,
    public.t_user_shift_log,
    public.t_user_terminal,
    public.t_category_barang,
    public.t_discount_type,
    public.t_price_list,
    public.t_price_list_item,
    public.t_product_barcode,
    public.t_product_category,
    public.t_product_uom,
    public.t_promo_rule,
    public.t_promo_target,
    public.t_supplier,
    public.t_fin_bank_account,
    public.t_fin_profile,
    public.t_fin_profile_map,
    public.t_jenis_biaya,
    public.t_object_address_map,
    public.t_org_cost_center,
    public.t_org_cost_center_map,
    public.t_org_device,
    public.t_org_fin_map,
    public.t_org_operating_hour,
    public.t_partner,
    public.t_partner_origin,
    public.t_partner_role,
    public.t_pengeluaran
CASCADE;

-- Optimize t_audit_log (auto-increment sequence if missing + fast query indexes)
CREATE SEQUENCE IF NOT EXISTS public.t_audit_log_log_id_seq;
ALTER TABLE public.t_audit_log
    ALTER COLUMN log_id SET DEFAULT nextval('public.t_audit_log_log_id_seq'),
    ALTER COLUMN action_timestamp SET DEFAULT NOW();
SELECT setval('public.t_audit_log_log_id_seq', COALESCE((SELECT MAX(log_id) FROM public.t_audit_log), 0) + 1, false);

CREATE INDEX IF NOT EXISTS idx_audit_log_timestamp ON public.t_audit_log (action_timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_audit_log_table_rec ON public.t_audit_log (table_name, record_id);
CREATE INDEX IF NOT EXISTS idx_audit_log_action_user ON public.t_audit_log (action_type, user_id);

-- Optimize t_broadcast_msg for active scheduled broadcast queries
CREATE INDEX IF NOT EXISTS idx_broadcast_active_window ON public.t_broadcast_msg (is_active, start_time, end_time);
