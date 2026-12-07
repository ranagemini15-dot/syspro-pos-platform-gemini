BEGIN;

DELETE FROM public.t_scm_goods_receipt
WHERE grn_no LIKE 'TI%'
  AND (
      notes LIKE '%[Import Legacy TI dari t_so_master]%'
      OR notes = 'Import Legacy Penerimaan Barang (TI) dari t_so_master'
  );

COMMIT;
