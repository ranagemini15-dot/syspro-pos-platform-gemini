BEGIN;

-- 1. Default settlement calculation basis & consignment margin % on public.t_suplier
ALTER TABLE public.t_suplier
  ADD COLUMN IF NOT EXISTS settlement_calc_basis VARCHAR(25) NOT NULL DEFAULT 'HPP',
  ADD COLUMN IF NOT EXISTS consignment_margin_pct NUMERIC(5,2) NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.t_suplier.settlement_calc_basis IS 'Dasar perhitungan hak supplier saat closing: HPP (Qty x HPP Produk) atau OMZET_MARGIN (Omzet Retail Bersih - Margin Toko %)';
COMMENT ON COLUMN public.t_suplier.consignment_margin_pct IS 'Persentase margin/komisi toko untuk basis OMZET_MARGIN (0% = 100% omzet bersih ke supplier internal, 20% = 80% ke supplier)';

-- 2. Immutable calculation snapshot on public.t_scm_supplier_settlement
ALTER TABLE public.t_scm_supplier_settlement
  ADD COLUMN IF NOT EXISTS calc_basis VARCHAR(25) NOT NULL DEFAULT 'HPP',
  ADD COLUMN IF NOT EXISTS margin_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS store_margin_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS gross_payable_amount NUMERIC(18,2) NOT NULL DEFAULT 0;

UPDATE public.t_scm_supplier_settlement
SET gross_payable_amount = total_hpp_payable
WHERE gross_payable_amount = 0 AND total_hpp_payable > 0;

-- 3. Line-level payable snapshot on public.t_scm_supplier_settlement_line
ALTER TABLE public.t_scm_supplier_settlement_line
  ADD COLUMN IF NOT EXISTS line_payable NUMERIC(18,2) NOT NULL DEFAULT 0;

UPDATE public.t_scm_supplier_settlement_line
SET line_payable = total_hpp
WHERE line_payable = 0 AND total_hpp > 0;

COMMIT;
