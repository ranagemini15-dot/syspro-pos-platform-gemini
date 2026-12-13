-- 000098_accounting_product_line.up.sql
-- Master Product Line & Matriks Akun per Badan Usaha (entity_id) untuk memisahkan
-- perlakuan akuntansi Konsinyasi (PL_CONSIGNMENT), Beli Putus (PL_OUTRIGHT),
-- Paket Event (PL_EVENT_PKG), dan Jasa/Non-Stok (PL_NON_INV).

BEGIN;

-- ============================================================================
-- 1. MASTER PRODUCT LINE (PER TENANT)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_acc_product_line (
    product_line_id     BIGSERIAL PRIMARY KEY,
    tenant_id           BIGINT NOT NULL,
    product_line_code   VARCHAR(32) NOT NULL,
    product_line_name   VARCHAR(120) NOT NULL,
    inventory_ownership VARCHAR(20) NOT NULL DEFAULT 'CONSIGNMENT'
                        CHECK (inventory_ownership IN ('CONSIGNMENT','OWNED','NON_INVENTORY')),
    recognize_ap_on_grn BOOLEAN NOT NULL DEFAULT FALSE,
    cogs_recognition    VARCHAR(20) NOT NULL DEFAULT 'ON_SALE'
                        CHECK (cogs_recognition IN ('ON_SALE','ON_SETTLEMENT','NONE')),
    is_default          BOOLEAN NOT NULL DEFAULT FALSE,
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    description         TEXT,
    created_by          VARCHAR(50) NOT NULL DEFAULT 'migration_000098',
    updated_by          VARCHAR(50),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_acc_product_line_code UNIQUE (tenant_id, product_line_code)
);

CREATE INDEX IF NOT EXISTS idx_acc_pl_tenant_active
    ON public.t_acc_product_line (tenant_id, is_active, is_default);

-- ============================================================================
-- 2. MATRIKS AKUN COA PER ENTITY x PRODUCT LINE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.t_acc_product_line_account (
    pl_account_id              BIGSERIAL PRIMARY KEY,
    tenant_id                  BIGINT NOT NULL,
    entity_id                  BIGINT NOT NULL,
    product_line_id            BIGINT NOT NULL REFERENCES public.t_acc_product_line(product_line_id) ON DELETE CASCADE,
    inventory_account_id       BIGINT REFERENCES public.t_acc_coa(account_id),
    sales_account_id           BIGINT REFERENCES public.t_acc_coa(account_id),
    discount_account_id        BIGINT REFERENCES public.t_acc_coa(account_id),
    return_account_id          BIGINT REFERENCES public.t_acc_coa(account_id),
    cogs_account_id            BIGINT REFERENCES public.t_acc_coa(account_id),
    ap_account_id              BIGINT REFERENCES public.t_acc_coa(account_id),
    opname_variance_account_id BIGINT REFERENCES public.t_acc_coa(account_id),
    promo_expense_account_id   BIGINT REFERENCES public.t_acc_coa(account_id),
    updated_by                 VARCHAR(50),
    updated_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_acc_pl_account_ent UNIQUE (entity_id, product_line_id)
);

-- ============================================================================
-- 3. SEED 4 PRODUCT LINE DEFAULT & MATRIKS AKUN LINTAS ENTITAS
-- ============================================================================
WITH tenants AS (
    SELECT DISTINCT tenant_id FROM public.t_acc_coa
    UNION SELECT 1::bigint
),
pl_defs(code, name, own, ap_grn, cogs_rec, is_def, descr) AS (
    VALUES
        ('PL_CONSIGNMENT', 'Barang Konsinyasi / Titipan Stakeholder', 'CONSIGNMENT',   FALSE, 'ON_SALE', TRUE,  'Default Wisata Quran Store: GRN/IR tanpa utang & tanpa 1301.01; HPP & Utang Konsinyasi (5101.02 / 2101.02) diakui harian saat POS diposting.'),
        ('PL_OUTRIGHT',    'Barang Dagang Beli Putus (Milik Sendiri)', 'OWNED',        TRUE,  'ON_SALE', FALSE, 'Pembelian putus: GRN mencatat 1301.01 vs 2101.01; penjualan POS memotong 1301.01 ke 5101.01.'),
        ('PL_EVENT_PKG',   'Paket Wisata Quran & Program Event',      'NON_INVENTORY', FALSE, 'NONE',    FALSE, 'Paket kunjungan/acara yang ditagihkan lewat Booking Event & AR Invoice tanpa mutasi persediaan dagang.'),
        ('PL_NON_INV',     'Jasa, Layanan & Non-Persediaan',          'NON_INVENTORY', FALSE, 'NONE',    FALSE, 'Jasa tambahan (emboss, ongkir, biaya layanan) tanpa jurnal persediaan maupun HPP.')
)
INSERT INTO public.t_acc_product_line (
    tenant_id, product_line_code, product_line_name, inventory_ownership,
    recognize_ap_on_grn, cogs_recognition, is_default, is_active, description, created_by
)
SELECT
    t.tenant_id, d.code, d.name, d.own, d.ap_grn, d.cogs_rec, d.is_def, TRUE, d.descr, 'migration_000098'
FROM tenants t
CROSS JOIN pl_defs d
ON CONFLICT (tenant_id, product_line_code) DO NOTHING;

WITH ents AS (
    SELECT DISTINCT tenant_id, entity_id FROM public.t_acc_coa
)
INSERT INTO public.t_acc_product_line_account (
    tenant_id, entity_id, product_line_id,
    inventory_account_id, sales_account_id, discount_account_id, return_account_id,
    cogs_account_id, ap_account_id, opname_variance_account_id, promo_expense_account_id,
    updated_by
)
SELECT
    e.tenant_id,
    e.entity_id,
    pl.product_line_id,
    CASE WHEN pl.product_line_code = 'PL_OUTRIGHT'
         THEN (SELECT account_id FROM public.t_acc_coa c WHERE c.entity_id = e.entity_id AND c.account_code = '1301.01' LIMIT 1)
         ELSE NULL END,
    (SELECT account_id FROM public.t_acc_coa c WHERE c.entity_id = e.entity_id AND c.account_code = '4101.01' LIMIT 1),
    (SELECT account_id FROM public.t_acc_coa c WHERE c.entity_id = e.entity_id AND c.account_code = '4102.01' LIMIT 1),
    (SELECT account_id FROM public.t_acc_coa c WHERE c.entity_id = e.entity_id AND c.account_code = '4103.01' LIMIT 1),
    CASE pl.product_line_code
         WHEN 'PL_CONSIGNMENT' THEN (SELECT account_id FROM public.t_acc_coa c WHERE c.entity_id = e.entity_id AND c.account_code = '5101.02' LIMIT 1)
         WHEN 'PL_OUTRIGHT'    THEN (SELECT account_id FROM public.t_acc_coa c WHERE c.entity_id = e.entity_id AND c.account_code = '5101.01' LIMIT 1)
         ELSE NULL END,
    CASE pl.product_line_code
         WHEN 'PL_CONSIGNMENT' THEN (SELECT account_id FROM public.t_acc_coa c WHERE c.entity_id = e.entity_id AND c.account_code = '2101.02' LIMIT 1)
         WHEN 'PL_OUTRIGHT'    THEN (SELECT account_id FROM public.t_acc_coa c WHERE c.entity_id = e.entity_id AND c.account_code = '2101.01' LIMIT 1)
         ELSE NULL END,
    CASE WHEN pl.inventory_ownership IN ('OWNED','CONSIGNMENT')
         THEN (SELECT account_id FROM public.t_acc_coa c WHERE c.entity_id = e.entity_id AND c.account_code = '5102.01' LIMIT 1)
         ELSE NULL END,
    (SELECT account_id FROM public.t_acc_coa c WHERE c.entity_id = e.entity_id AND c.account_code = '6101.01' LIMIT 1),
    'migration_000098'
FROM ents e
INNER JOIN public.t_acc_product_line pl ON pl.tenant_id = e.tenant_id
ON CONFLICT (entity_id, product_line_id) DO NOTHING;

-- ============================================================================
-- 4. KOLOM ADITIF product_line_code DI MASTER PRODUK & SNAPSHOT TRANSAKSI
-- ============================================================================
ALTER TABLE public.t_produk
    ADD COLUMN IF NOT EXISTS product_line_code VARCHAR(32) NOT NULL DEFAULT 'PL_CONSIGNMENT';

UPDATE public.t_produk
SET product_line_code = 'PL_CONSIGNMENT'
WHERE NULLIF(BTRIM(COALESCE(product_line_code, '')), '') IS NULL;

CREATE INDEX IF NOT EXISTS idx_produk_product_line
    ON public.t_produk (product_line_code);

ALTER TABLE public.t_penjualan_detail
    ADD COLUMN IF NOT EXISTS product_line_code VARCHAR(32);

UPDATE public.t_penjualan_detail d
SET product_line_code = COALESCE(NULLIF(BTRIM(p.product_line_code), ''), 'PL_CONSIGNMENT')
FROM public.t_produk p
WHERE p.kode_produk = d.kode_produk
  AND NULLIF(BTRIM(COALESCE(d.product_line_code, '')), '') IS NULL;

UPDATE public.t_penjualan_detail
SET product_line_code = 'PL_CONSIGNMENT'
WHERE NULLIF(BTRIM(COALESCE(product_line_code, '')), '') IS NULL;

DO $$
BEGIN
    IF to_regclass('public.t_scm_goods_receipt_item') IS NOT NULL THEN
        ALTER TABLE public.t_scm_goods_receipt_item
            ADD COLUMN IF NOT EXISTS product_line_code VARCHAR(32);
    END IF;
    IF to_regclass('public.t_goods_issue_detail') IS NOT NULL THEN
        ALTER TABLE public.t_goods_issue_detail
            ADD COLUMN IF NOT EXISTS product_line_code VARCHAR(32);
    END IF;
END $$;

COMMIT;