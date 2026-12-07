BEGIN;

DELETE FROM public.t_user_scope WHERE created_by = 'migration-000075';
DELETE FROM public.t_customer_membership WHERE created_by = 'migration-000075';
DELETE FROM public.t_payment WHERE device_id = 'LEGACY-POS';
DELETE FROM public.t_scm_goods_receipt
WHERE grn_no NOT LIKE 'TI%'
  AND (notes LIKE '%[Import Legacy t_so_master]%' OR notes = 'Import Legacy Penerimaan Barang dari t_so_master');

COMMIT;
