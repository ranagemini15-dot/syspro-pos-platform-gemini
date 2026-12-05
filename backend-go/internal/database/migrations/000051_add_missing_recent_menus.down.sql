-- Rollback Migration 000051: Remove the 6 newly added backoffice menus
BEGIN;

DELETE FROM public.t_role_menu_access
WHERE menu_id IN (
    SELECT menu_id
    FROM public.t_menu
    WHERE LOWER(COALESCE(form_name, '')) IN (
        'frmpaymentgateway',
        'frmeventapprovals',
        'frmeventscheduleconfig',
        'frmreportkomisipic',
        'frmreportfraudalerts',
        'frmdevicesessions'
    )
);

DELETE FROM public.t_menu
WHERE LOWER(COALESCE(form_name, '')) IN (
    'frmpaymentgateway',
    'frmeventapprovals',
    'frmeventscheduleconfig',
    'frmreportkomisipic',
    'frmreportfraudalerts',
    'frmdevicesessions'
);

COMMIT;
