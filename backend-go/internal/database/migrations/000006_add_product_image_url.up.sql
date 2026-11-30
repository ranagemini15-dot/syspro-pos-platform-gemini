-- 000006_add_product_image_url.up.sql
-- Additive migration: add product image_url column on public.t_produk for POS Catalog & Backoffice frmProduk.

ALTER TABLE public.t_produk
    ADD COLUMN IF NOT EXISTS image_url TEXT;
