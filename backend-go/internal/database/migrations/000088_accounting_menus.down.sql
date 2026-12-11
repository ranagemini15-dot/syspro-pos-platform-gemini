BEGIN;
DELETE FROM public.t_role_menu_access
WHERE menu_id IN (
    SELECT menu_id FROM public.t_menu
    WHERE form_name IN (
        'frmAccountingGroup','frmAccountingCOA','frmAccountingMapping',
        'frmAccountingPeriods','frmAccountingJournals','frmAccountingReconcile','frmAccountingReports'
    )
);
DELETE FROM public.t_menu
WHERE form_name IN (
    'frmAccountingCOA','frmAccountingMapping','frmAccountingPeriods',
    'frmAccountingJournals','frmAccountingReconcile','frmAccountingReports','frmAccountingGroup'
);
COMMIT;