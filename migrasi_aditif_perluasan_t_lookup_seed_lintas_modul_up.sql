BEGIN;

-- ============================================================================
-- 1. PERLUASAN ADITIF public.t_lookup (TETAP AMAN BAGI fk_payment_method)
-- ============================================================================
ALTER TABLE public.t_lookup
    ADD COLUMN IF NOT EXISTS tenant_id   BIGINT,
    ADD COLUMN IF NOT EXISTS entity_id   BIGINT,
    ADD COLUMN IF NOT EXISTS extra_value TEXT,
    ADD COLUMN IF NOT EXISTS meta_json   JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS sort_order  INT NOT NULL DEFAULT 10,
    ADD COLUMN IF NOT EXISTS is_system   BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_t_lookup_cat_active_sort
    ON public.t_lookup (category, is_active, sort_order, lookup_code);

-- Lindungi 4 kategori inti eksisting agar tidak terhapus/dinonaktifkan sembarangan
UPDATE public.t_lookup
SET is_system = TRUE
WHERE category IN ('payment_method', 'payment_status', 'sales_type', 'status_trans');

-- ============================================================================
-- 2. SEED KATEGORI DINAMIS LINTAS MODUL (POS, EVENT, SCM, AKUNTANSI)
--    Semua lookup_code unik global & menggunakan ON CONFLICT DO NOTHING
-- ============================================================================
INSERT INTO public.t_lookup (
    category, lookup_code, lookup_value, extra_value, meta_json,
    sort_order, is_system, is_active, created_by, updated_by
)
VALUES
    -- AKUNTANSI: TAX_CODE
    ('TAX_CODE', 'PPN_11',  'PPN Keluaran 11%', '11', '{"rate":11,"is_inclusive":true,"mapping_key":"VAT_OUTPUT"}'::jsonb,  10, TRUE,  TRUE, 'migration-000089', 'migration-000089'),
    ('TAX_CODE', 'PPN_12',  'PPN Keluaran 12%', '12', '{"rate":12,"is_inclusive":true,"mapping_key":"VAT_OUTPUT"}'::jsonb,  20, FALSE, TRUE, 'migration-000089', 'migration-000089'),
    ('TAX_CODE', 'NON_PPN', 'Bebas PPN (0%)',   '0',  '{"rate":0,"is_inclusive":false,"mapping_key":"VAT_OUTPUT"}'::jsonb,  30, TRUE,  TRUE, 'migration-000089', 'migration-000089'),

    -- AKUNTANSI: RECON_TYPE
    ('RECON_TYPE', 'EDC_QRIS_SETTLEMENT', 'Settlement EDC / QRIS',        NULL, '{"default_clearing_key":"PAYMENT_CLEARING","default_bank_key":"BANK_MAIN","allow_mdr":true}'::jsonb,  10, TRUE, TRUE, 'migration-000089', 'migration-000089'),
    ('RECON_TYPE', 'SAFE_DROP_DEPOSIT',   'Setoran Safe Drop ke Bank',    NULL, '{"default_clearing_key":"CASH_IN_TRANSIT","default_bank_key":"BANK_MAIN","allow_mdr":false}'::jsonb,  20, TRUE, TRUE, 'migration-000089', 'migration-000089'),
    ('RECON_TYPE', 'BANK_STATEMENT',      'Mutasi Rekening Koran Bank',   NULL, '{"default_clearing_key":"PAYMENT_CLEARING","default_bank_key":"BANK_MAIN","allow_mdr":true}'::jsonb,  30, TRUE, TRUE, 'migration-000089', 'migration-000089'),

    -- AKUNTANSI: ADJ_REASON
    ('ADJ_REASON', 'ACCRUAL_EXPENSE',  'Akrual Biaya Bulanan',   NULL, '{"require_doc_ref":true}'::jsonb, 10, FALSE, TRUE, 'migration-000089', 'migration-000089'),
    ('ADJ_REASON', 'DEPRECIATION',     'Penyusutan Aset Tetap',  NULL, '{"require_doc_ref":true}'::jsonb, 20, FALSE, TRUE, 'migration-000089', 'migration-000089'),
    ('ADJ_REASON', 'AUDIT_CORRECTION', 'Koreksi Audit / Closing',NULL, '{"require_doc_ref":true}'::jsonb, 30, FALSE, TRUE, 'migration-000089', 'migration-000089'),

    -- POS KASIR: COMP_REASON (Complimentary / Hadiah)
    ('COMP_REASON', 'HADIAH_EVENT',        'Hadiah Event / Wisata',  NULL, '{"default_cost_bearer":"INTERNAL","require_pin":true,"mapping_key":"PROMO_GIFT_EXPENSE","badge_color":"purple"}'::jsonb, 10, FALSE, TRUE, 'migration-000089', 'migration-000089'),
    ('COMP_REASON', 'BONUS_VIP',           'Bonus Pelanggan VIP',    NULL, '{"default_cost_bearer":"INTERNAL","require_pin":true,"mapping_key":"PROMO_GIFT_EXPENSE","badge_color":"indigo"}'::jsonb, 20, FALSE, TRUE, 'migration-000089', 'migration-000089'),
    ('COMP_REASON', 'PROMO_GWP',           'Gift With Purchase',     NULL, '{"default_cost_bearer":"INTERNAL","require_pin":false,"mapping_key":"PROMO_GIFT_EXPENSE","badge_color":"emerald"}'::jsonb,30, FALSE, TRUE, 'migration-000089', 'migration-000089'),
    ('COMP_REASON', 'KOMPENSASI_KOMPLAIN', 'Kompensasi Komplain',    NULL, '{"default_cost_bearer":"INTERNAL","require_pin":true,"mapping_key":"PROMO_GIFT_EXPENSE","badge_color":"amber"}'::jsonb,  40, FALSE, TRUE, 'migration-000089', 'migration-000089'),

    -- POS KASIR: SHIFT_CASH_REASON
    ('SHIFT_CASH_REASON', 'PETTY_SUPPLIES',   'Beli Perlengkapan Kasir', NULL, '{"direction":"OUT","mapping_key":"SHIFT_PETTY_EXPENSE"}'::jsonb, 10, FALSE, TRUE, 'migration-000089', 'migration-000089'),
    ('SHIFT_CASH_REASON', 'CHANGE_FLOAT_ADD', 'Tambah Modal Receh',      NULL, '{"direction":"IN","mapping_key":"CASH_DRAWER"}'::jsonb,          20, FALSE, TRUE, 'migration-000089', 'migration-000089'),
    ('SHIFT_CASH_REASON', 'SAFE_DROP',        'Setor Tunai ke Brankas',  NULL, '{"direction":"OUT","mapping_key":"CASH_IN_TRANSIT"}'::jsonb,     30, TRUE,  TRUE, 'migration-000089', 'migration-000089'),

    -- POS KASIR: VOID_REASON
    ('VOID_REASON', 'WRONG_ITEM',     'Salah Scan / Input Item',       NULL, '{"require_pin":true,"flag_fraud_alert":false}'::jsonb, 10, FALSE, TRUE, 'migration-000089', 'migration-000089'),
    ('VOID_REASON', 'CUST_CANCEL',    'Pembeli Batal Transaksi',       NULL, '{"require_pin":true,"flag_fraud_alert":false}'::jsonb, 20, FALSE, TRUE, 'migration-000089', 'migration-000089'),
    ('VOID_REASON', 'PAYMENT_FAILED', 'Gagal Pembayaran Non-Tunai',    NULL, '{"require_pin":true,"flag_fraud_alert":false}'::jsonb, 30, FALSE, TRUE, 'migration-000089', 'migration-000089'),

    -- EVENT & PIC: PIC_TYPE
    ('PIC_TYPE', 'KARYAWAN',        'Karyawan Internal',         NULL, '{"payout_open_item_cat":"AP_PIC_COMMISSION"}'::jsonb, 10, TRUE,  TRUE, 'migration-000089', 'migration-000089'),
    ('PIC_TYPE', 'TOUR_LEADER',     'Tour Leader / Pemandu',     NULL, '{"payout_open_item_cat":"AP_PIC_COMMISSION"}'::jsonb, 20, FALSE, TRUE, 'migration-000089', 'migration-000089'),
    ('PIC_TYPE', 'MITRA_EKSTERNAL', 'Mitra / Ketua Rombongan',   NULL, '{"payout_open_item_cat":"AP_PIC_COMMISSION"}'::jsonb, 30, FALSE, TRUE, 'migration-000089', 'migration-000089'),
    ('PIC_TYPE', 'OUTSOURCE_EO',    'EO / SPG Event',            NULL, '{"payout_open_item_cat":"AP_PIC_COMMISSION"}'::jsonb, 40, FALSE, TRUE, 'migration-000089', 'migration-000089'),

    -- SCM & GUDANG: GI_REASON (Goods Issue Non-Penjualan)
    ('GI_REASON', 'SPONSORSHIP',       'Sponsorship & Dukungan Acara',   NULL, '{"default_cost_bearer":"INTERNAL","mapping_key":"PROMO_GIFT_EXPENSE","require_3_signatures":true}'::jsonb,  10, FALSE, TRUE, 'migration-000089', 'migration-000089'),
    ('GI_REASON', 'WAKAF_CSR',         'Wakaf & Program CSR',            NULL, '{"default_cost_bearer":"INTERNAL","mapping_key":"PROMO_GIFT_EXPENSE","require_3_signatures":true}'::jsonb,  20, FALSE, TRUE, 'migration-000089', 'migration-000089'),
    ('GI_REASON', 'SAMPLE_DISPLAY',    'Sampel Display Toko / Pameran',  NULL, '{"default_cost_bearer":"INTERNAL","mapping_key":"PROMO_GIFT_EXPENSE","require_3_signatures":false}'::jsonb, 30, FALSE, TRUE, 'migration-000089', 'migration-000089'),
    ('GI_REASON', 'KONSUMSI_INTERNAL', 'Konsumsi / Operasional Internal',NULL, '{"default_cost_bearer":"INTERNAL","mapping_key":"PROMO_GIFT_EXPENSE","require_3_signatures":false}'::jsonb, 40, FALSE, TRUE, 'migration-000089', 'migration-000089'),

    -- SCM & GUDANG: OPNAME_REASON
    ('OPNAME_REASON', 'DAMAGED_GOODS',  'Barang Rusak / Cacat',        NULL, '{"mapping_key":"STOCK_OPNAME_VARIANCE","require_spv_pin":true}'::jsonb,  10, FALSE, TRUE, 'migration-000089', 'migration-000089'),
    ('OPNAME_REASON', 'LOST_SHRINKAGE', 'Selisih Hilang / Shrinkage',  NULL, '{"mapping_key":"STOCK_OPNAME_VARIANCE","require_spv_pin":true}'::jsonb,  20, FALSE, TRUE, 'migration-000089', 'migration-000089'),
    ('OPNAME_REASON', 'ADMIN_MISCOUNT', 'Koreksi Salah Hitung Admin',  NULL, '{"mapping_key":"STOCK_OPNAME_VARIANCE","require_spv_pin":false}'::jsonb, 30, FALSE, TRUE, 'migration-000089', 'migration-000089')
ON CONFLICT (lookup_code) DO NOTHING;

-- ============================================================================
-- 3. SEED PARAMETER KEBIJAKAN SKALAR BARU DI public.t_app_config
-- ============================================================================
INSERT INTO public.t_app_config (config_key, config_value)
VALUES
    ('event.dp_cutoff_days',       '3'),
    ('scm.packing_list_lead_days', '2'),
    ('acc.allow_backdate_days',    '3')
ON CONFLICT (config_key) DO NOTHING;

-- ============================================================================
-- 4. LEPAS CHECK CONSTRAINT KAKU PADA ALASAN/JENIS DOKUMEN (VALIDASI KE t_lookup)
-- ============================================================================
DO $$
BEGIN
    IF to_regclass('public.t_penjualan_detail') IS NOT NULL THEN
        ALTER TABLE public.t_penjualan_detail
            DROP CONSTRAINT IF EXISTS chk_penjualan_detail_comp_reason;
    END IF;
    IF to_regclass('public.t_goods_issue_master') IS NOT NULL THEN
        ALTER TABLE public.t_goods_issue_master
            DROP CONSTRAINT IF EXISTS t_goods_issue_master_issue_type_check;
    END IF;
END $$;

COMMIT;