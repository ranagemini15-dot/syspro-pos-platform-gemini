-- 000006_add_product_image_url.down.sql
ALTER TABLE public.t_produk
    DROP COLUMN IF EXISTS image_url;
