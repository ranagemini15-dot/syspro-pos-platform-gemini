-- 000097_finance_phase1_3_menus.down.sql
BEGIN;

DELETE FROM public.t_role_menu_access
WHERE menu_id IN (
    SELECT menu_id FROM public.t_menu
    WHERE form_name IN ('frmFinanceCashbook', 'frmFinanceArap', 'frmFinanceFixedAssets', 'frmFinanceCurrencies')
);

DELETE FROM public.t_menu
WHERE form_name IN ('frmFinanceCashbook', 'frmFinanceArap', 'frmFinanceFixedAssets', 'frmFinanceCurrencies');

UPDATE public.t_menu SET menu_order = 5 WHERE LOWER(COALESCE(form_name, '')) = 'frmaccountingreconcile';
UPDATE public.t_menu SET menu_order = 6 WHERE LOWER(COALESCE(form_name, '')) = 'frmaccountingreports';

COMMIT;