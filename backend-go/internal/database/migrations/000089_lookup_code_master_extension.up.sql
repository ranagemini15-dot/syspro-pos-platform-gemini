BEGIN;

-- ============================================================================
-- 1. PERLUASAN ADITIF public.t_lookup SEBAGAI CODE MASTER TERPADU
--    Aman untuk FK t_payment.fk_payment_method -> t_lookup(lookup_code)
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

-- Lindungi kategori inti sistem eksisting
UPDATE public.t_lookup
SET is_system = TRUE
WHERE category IN ('payment_method', 'payment_status', 'sales_type', 'status_trans');

-- ============================================================================
-- 2. SEED KATEGORI DINAMIS LINTAS MODUL (POS, EVENT, SCM, AKUNTANSI)
--    Menggunakan lookup_code unik global + extra_value untuk kode kanonis
-- ============================================================================
DO $$
DECLARE
    rec RECORD;
BEGIN
    FOR rec IN
        SELECT * FROM (VALUES
            -- POS: Alasan Complimentary / Free Gift Kasir
            ('COMP_REASON', 'COMP_HADIAH_EVENT', 'Hadiah Event / Wisata',        'HADIAH_EVENT',        '{"default_cost_bearer":"INTERNAL","require_pin":true,"mapping_key":"PROMO_GIFT_EXPENSE","badge_color":"purple"}'::jsonb, 10, TRUE),
            ('COMP_REASON', 'COMP_BONUS_VIP',    'Bonus Pelanggan VIP',          'BONUS_VIP',           '{"default_cost_bearer":"INTERNAL","require_pin":true,"mapping_key":"PROMO_GIFT_EXPENSE","badge_color":"purple"}'::jsonb, 20, TRUE),
            ('COMP_REASON', 'COMP_PROMO_GWP',    'Promo Gift With Purchase',     'PROMO_GWP',           '{"default_cost_bearer":"INTERNAL","require_pin":true,"mapping_key":"PROMO_GIFT_EXPENSE","badge_color":"indigo"}'::jsonb, 30, TRUE),
            ('COMP_REASON', 'COMP_KOMPLAIN',     'Kompensasi Komplain',          'KOMPENSASI_KOMPLAIN', '{"default_cost_bearer":"INTERNAL","require_pin":true,"mapping_key":"PROMO_GIFT_EXPENSE","badge_color":"amber"}'::jsonb,  40, TRUE),
            ('COMP_REASON', 'COMP_SPONSORSHIP',  'Sponsorship / Dukungan Acara', 'SPONSORSHIP',         '{"default_cost_bearer":"INTERNAL","require_pin":true,"mapping_key":"PROMO_GIFT_EXPENSE","badge_color":"teal"}'::jsonb,   50, TRUE),

            -- SCM: Jenis Pengeluaran Barang Non-Penjualan (Goods Issue)
            ('GI_REASON', 'GI_SPONSORSHIP',      'Sponsorship & Dukungan Acara', 'SPONSORSHIP',         '{"default_cost_bearer":"INTERNAL","mapping_key":"PROMO_GIFT_EXPENSE","require_3_signatures":true}'::jsonb, 10, TRUE),
            ('GI_REASON', 'GI_HADIAH_EVENT',     'Hadiah Event / Doorprize',     'HADIAH_EVENT',        '{"default_cost_bearer":"INTERNAL","mapping_key":"PROMO_GIFT_EXPENSE","require_3_signatures":true}'::jsonb, 20, TRUE),
            ('GI_REASON', 'GI_WAKAF_CSR',        'Wakaf & Program CSR',          'WAKAF_CSR',           '{"default_cost_bearer":"INTERNAL","mapping_key":"PROMO_GIFT_EXPENSE","require_3_signatures":true}'::jsonb, 30, TRUE),
            ('GI_REASON', 'GI_SAMPLE_DISPLAY',   'Sampel & Display Toko',        'SAMPLE_DISPLAY',      '{"default_cost_bearer":"INTERNAL","mapping_key":"PROMO_GIFT_EXPENSE","require_3_signatures":true}'::jsonb, 40, TRUE),
            ('GI_REASON', 'GI_KONSUMSI_INT',     'Konsumsi / Operasional',       'KONSUMSI_INTERNAL',   '{"default_cost_bearer":"INTERNAL","mapping_key":"SHIFT_PETTY_EXPENSE","require_3_signatures":false}'::jsonb, 50, TRUE),

            -- Penanggung Beban (Cost Bearer)
            ('COST_BEARER', 'BEARER_INTERNAL',   'Internal (Toko / Marketing)',  'INTERNAL',            '{"post_to_gl":true,"bill_supplier":true}'::jsonb,  10, TRUE),
            ('COST_BEARER', 'BEARER_SUPPLIER',   'Dukungan Promo Supplier',      'SUPPLIER',            '{"post_to_gl":false,"bill_supplier":false}'::jsonb, 20, TRUE),

            -- POS: Alasan Kas Shift & Void Transaksi
            ('SHIFT_CASH_REASON', 'PETTY_SUPPLIES',   'Belanja Perlengkapan Kasir', 'PETTY_SUPPLIES',   '{"direction":"OUT","mapping_key":"SHIFT_PETTY_EXPENSE"}'::jsonb, 10, FALSE),
            ('SHIFT_CASH_REASON', 'CHANGE_FLOAT_ADD', 'Tambah Modal Uang Receh',    'CHANGE_FLOAT_ADD', '{"direction":"IN","mapping_key":"CASH_DRAWER"}'::jsonb,          20, FALSE),
            ('SHIFT_CASH_REASON', 'SAFE_DROP_OUT',    'Setor Tunai ke Brankas',     'SAFE_DROP',        '{"direction":"OUT","mapping_key":"CASH_IN_TRANSIT"}'::jsonb,     30, TRUE),

            ('VOID_REASON', 'VOID_WRONG_ITEM',   'Salah Scan / Input Item',      'WRONG_ITEM',          '{"require_pin":true,"flag_fraud_alert":false}'::jsonb, 10, FALSE),
            ('VOID_REASON', 'VOID_CUST_CANCEL',  'Pembeli Membatalkan Transaksi','CUST_CANCEL',         '{"require_pin":true,"flag_fraud_alert":false}'::jsonb, 20, FALSE),
            ('VOID_REASON', 'VOID_PAY_FAILED',   'Gagal Pembayaran Non-Tunai',   'PAYMENT_FAILED',      '{"require_pin":true,"flag_fraud_alert":false}'::jsonb, 30, FALSE),

            -- SCM: Alasan Selisih Stok Opname
            ('OPNAME_REASON', 'OPN_DAMAGED',     'Barang Rusak / Cacat Fisik',   'DAMAGED_GOODS',       '{"mapping_key":"STOCK_OPNAME_VARIANCE","require_spv_pin":true}'::jsonb, 10, FALSE),
            ('OPNAME_REASON', 'OPN_SHRINKAGE',   'Selisih Hilang / Shrinkage',   'LOST_SHRINKAGE',      '{"mapping_key":"STOCK_OPNAME_VARIANCE","require_spv_pin":true}'::jsonb, 20, FALSE),
            ('OPNAME_REASON', 'OPN_MISCOUNT',    'Koreksi Salah Hitung Admin',   'ADMIN_MISCOUNT',      '{"mapping_key":"STOCK_OPNAME_VARIANCE","require_spv_pin":false}'::jsonb, 30, FALSE),

            -- Event: Tipe PIC & Wiraniaga
            ('PIC_TYPE', 'KARYAWAN',             'Karyawan Internal',            'KARYAWAN',            '{"payout_open_item_cat":"AP_PIC_COMMISSION"}'::jsonb, 10, TRUE),
            ('PIC_TYPE', 'TOUR_LEADER',          'Tour Leader / Pemandu',        'TOUR_LEADER',         '{"payout_open_item_cat":"AP_PIC_COMMISSION"}'::jsonb, 20, FALSE),
            ('PIC_TYPE', 'MITRA_EKSTERNAL',      'Mitra / Ketua Rombongan',      'MITRA_EKSTERNAL',     '{"payout_open_item_cat":"AP_PIC_COMMISSION"}'::jsonb, 30, FALSE),
            ('PIC_TYPE', 'OUTSOURCE_EO',         'EO / SPG Event',               'OUTSOURCE_EO',        '{"payout_open_item_cat":"AP_PIC_COMMISSION"}'::jsonb, 40, FALSE),

            -- Akuntansi: Kode Pajak, Jenis Rekonsiliasi, & Alasan Jurnal Penyesuaian
            ('TAX_CODE', 'PPN_11',               'PPN Keluaran 11%',             '11',                  '{"rate":11,"is_inclusive":true,"mapping_key":"VAT_OUTPUT"}'::jsonb, 10, TRUE),
            ('TAX_CODE', 'PPN_12',               'PPN Keluaran 12%',             '12',                  '{"rate":12,"is_inclusive":true,"mapping_key":"VAT_OUTPUT"}'::jsonb, 20, FALSE),
            ('TAX_CODE', 'NON_PPN',              'Bebas / Non-PPN 0%',           '0',                   '{"rate":0,"is_inclusive":false,"mapping_key":"VAT_OUTPUT"}'::jsonb, 30, TRUE),

            ('RECON_TYPE', 'EDC_QRIS_SETTLEMENT','Settlement EDC / QRIS',        'EDC_QRIS_SETTLEMENT', '{"default_clearing_key":"PAYMENT_CLEARING","default_bank_key":"BANK_MAIN","allow_mdr":true}'::jsonb,  10, TRUE),
            ('RECON_TYPE', 'SAFE_DROP_DEPOSIT',  'Setoran Safe Drop ke Bank',    'SAFE_DROP_DEPOSIT',   '{"default_clearing_key":"CASH_IN_TRANSIT","default_bank_key":"BANK_MAIN","allow_mdr":false}'::jsonb,  20, TRUE),
            ('RECON_TYPE', 'BANK_STATEMENT',     'Mutasi Rekening Koran',        'BANK_STATEMENT',      '{"default_clearing_key":"PAYMENT_CLEARING","default_bank_key":"BANK_MAIN","allow_mdr":false}'::jsonb, 30, TRUE),

            ('ADJ_REASON', 'ACCRUAL_EXPENSE',    'Akrual Biaya Bulanan',         'ACCRUAL_EXPENSE',     '{"require_doc_ref":true}'::jsonb,  10, FALSE),
            ('ADJ_REASON', 'DEPRECIATION',       'Penyusutan Aset Tetap',        'DEPRECIATION',        '{"require_doc_ref":false}'::jsonb, 20, FALSE),
            ('ADJ_REASON', 'AUDIT_CORRECTION',   'Koreksi Audit / Reklasifikasi','AUDIT_CORRECTION',    '{"require_doc_ref":true}'::jsonb,  30, FALSE)
        ) AS v(cat, code, lbl, ext_val, meta, s_ord, sys_flag)
    LOOP
        INSERT INTO public.t_lookup (
            category, lookup_code, lookup_value, extra_value, meta_json,
            sort_order, is_system, is_active, created_at, created_by, updated_at, updated_by
        )
        SELECT
            rec.cat, rec.code, rec.lbl, rec.ext_val, rec.meta,
            rec.s_ord, rec.sys_flag, TRUE, NOW(), 'migration-lookup-ext', NOW(), 'migration-lookup-ext'
        WHERE NOT EXISTS (
            SELECT 1 FROM public.t_lookup WHERE lookup_code = rec.code
        );
    END LOOP;
END $$;

-- ============================================================================
-- 3. SEED PARAMETER KEBIJAKAN SKALAR DI public.t_app_config
-- ============================================================================
DO $$
DECLARE
    cfg RECORD;
BEGIN
    IF to_regclass('public.t_app_config') IS NOT NULL THEN
        FOR cfg IN
            SELECT * FROM (VALUES
                ('event.dp_cutoff_days',       '3'),
                ('scm.packing_list_lead_days', '2'),
                ('acc.allow_backdate_days',    '3')
            ) AS c(k, v)
        LOOP
            INSERT INTO public.t_app_config (config_key, config_value)
            SELECT cfg.k, cfg.v
            WHERE NOT EXISTS (
                SELECT 1 FROM public.t_app_config WHERE config_key = cfg.k
            );
        END LOOP;
    END IF;
END $$;

-- ============================================================================
-- 4. LEPAS CHECK CONSTRAINT KAKU PADA ALASAN HADIAH & GOODS ISSUE (ADITIF AMAN)
-- ============================================================================
DO $$
DECLARE
    con_rec RECORD;
BEGIN
    IF to_regclass('public.t_penjualan_detail') IS NOT NULL THEN
        ALTER TABLE public.t_penjualan_detail
            DROP CONSTRAINT IF EXISTS chk_penjualan_detail_comp_reason;
    END IF;

    IF to_regclass('public.t_goods_issue_master') IS NOT NULL THEN
        FOR con_rec IN
            SELECT conname
            FROM pg_constraint
            WHERE conrelid = 'public.t_goods_issue_master'::regclass
              AND contype = 'c'
              AND pg_get_constraintdef(oid) ILIKE '%issue_type%'
        LOOP
            EXECUTE format('ALTER TABLE public.t_goods_issue_master DROP CONSTRAINT IF EXISTS %I', con_rec.conname);
        END LOOP;
    END IF;
END $$;

COMMIT;