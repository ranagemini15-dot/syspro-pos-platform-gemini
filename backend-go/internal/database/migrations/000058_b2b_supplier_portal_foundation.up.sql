BEGIN;

-- 1. Metadata Bisnis & Pengaturan Portal B2B pada Master Supplier (public.t_suplier)
ALTER TABLE public.t_suplier
  ADD COLUMN IF NOT EXISTS business_model VARCHAR(20) NOT NULL DEFAULT 'OUTRIGHT',
  ADD COLUMN IF NOT EXISTS portal_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS portal_show_retail_price BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS lead_time_days INTEGER NOT NULL DEFAULT 7,
  ADD COLUMN IF NOT EXISTS payment_terms_days INTEGER NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS min_order_qty INTEGER NOT NULL DEFAULT 1;

COMMENT ON COLUMN public.t_suplier.business_model IS 'Model kerjasama supplier: OUTRIGHT (Beli Putus), CONSIGNMENT (Konsinyasi), atau HYBRID';
COMMENT ON COLUMN public.t_suplier.portal_enabled IS 'Mengaktifkan akses B2B Supplier Portal untuk supplier ini';
COMMENT ON COLUMN public.t_suplier.portal_show_retail_price IS 'Jika TRUE, supplier dapat melihat harga jual retail & diskon toko; jika FALSE hanya Qty & HPP/Nilai Beli';
COMMENT ON COLUMN public.t_suplier.lead_time_days IS 'Estimasi waktu kirim supplier (hari) untuk perhitungan DOI & Stockout Alert';
COMMENT ON COLUMN public.t_suplier.payment_terms_days IS 'Termin pembayaran (TOP) dalam hari';

-- 2. Pengikatan Akun User Eksternal Supplier pada public.t_user
ALTER TABLE public.t_user
  ADD COLUMN IF NOT EXISTS supplier_code VARCHAR(50),
  ADD COLUMN IF NOT EXISTS supplier_sub_role VARCHAR(30) DEFAULT 'OWNER';

COMMENT ON COLUMN public.t_user.supplier_code IS 'Kode supplier (t_suplier.kode_suplier) wajib untuk akun Portal B2B Supplier (role_id = 10)';
COMMENT ON COLUMN public.t_user.supplier_sub_role IS 'Sub-peran staf supplier: OWNER | SALES_OPS | FINANCE | WAREHOUSE';

CREATE INDEX IF NOT EXISTS idx_t_user_supplier_code
  ON public.t_user (tenant_id, supplier_code)
  WHERE supplier_code IS NOT NULL;

-- 3. Seed Role Numerik Khusus B2B Supplier Portal (role_id = 10)
-- Isolasi ketat: semua permission POS/Backoffice = FALSE, access_mode = SUPPLIER_ONLY
INSERT INTO public.t_user_role (
  role_id, role_name, description,
  can_cancel_transaction, can_edit_transaction, can_give_discount, can_issue_refund,
  can_manage_inventory, can_manage_users, can_view_reports, can_override_price, can_process_membership,
  access_mode, default_landing, created_at, created_by
)
VALUES (
  10, 'B2B Supplier Portal', 'Akun eksternal supplier B2B — terisolasi hanya untuk stok, penjualan, & dokumen produk milik supplier sendiri',
  FALSE, FALSE, FALSE, FALSE,
  FALSE, FALSE, FALSE, FALSE, FALSE,
  'SUPPLIER_ONLY', 'SUPPLIER', NOW(), 'SYSTEM'
)
ON CONFLICT (role_id) DO UPDATE SET
  role_name = EXCLUDED.role_name,
  description = EXCLUDED.description,
  access_mode = 'SUPPLIER_ONLY',
  default_landing = 'SUPPLIER';

COMMIT;
