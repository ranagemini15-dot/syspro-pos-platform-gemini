-- 000103_erp_phase4_wms_enterprise.down.sql
-- Rollback simetris ERP Fase 4 WMS Enterprise

BEGIN;

DELETE FROM public.t_role_menu_access
WHERE menu_id IN (
    SELECT menu_id FROM public.t_menu
    WHERE LOWER(COALESCE(form_name, '')) = 'frmwmsenterprise'
       OR LOWER(COALESCE(web_route, '')) = '/backoffice/wms-enterprise'
);

DELETE FROM public.t_menu
WHERE LOWER(COALESCE(form_name, '')) = 'frmwmsenterprise'
   OR LOWER(COALESCE(web_route, '')) = '/backoffice/wms-enterprise';

DROP TABLE IF EXISTS public.t_wms_replenishment_rule;
DROP TABLE IF EXISTS public.t_wms_pick_wave_item;
DROP TABLE IF EXISTS public.t_wms_pick_wave;
DROP TABLE IF EXISTS public.t_wms_bin_move;
DROP TABLE IF EXISTS public.t_wms_putaway_task;
DROP TABLE IF EXISTS public.t_wms_stock_reservation;
DROP TABLE IF EXISTS public.t_wms_stock_lot;

DELETE FROM public.t_erp_doc_sequence WHERE doc_type = 'MOVE';

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'chk_erp_doc_sequence_doc_type'
          AND conrelid = 'public.t_erp_doc_sequence'::regclass
    ) THEN
        ALTER TABLE public.t_erp_doc_sequence
            DROP CONSTRAINT chk_erp_doc_sequence_doc_type;
    END IF;

    ALTER TABLE public.t_erp_doc_sequence
        ADD CONSTRAINT chk_erp_doc_sequence_doc_type
        CHECK (doc_type IN (
            'POS_INV','POS_RET','PO','IR','GRN','TRF','OPN','IC_INV','CASHFLOW',
            'ASN','STL','RTV','SINV',
            'PR','RFQ','SQ','SO','DO','PICK','PUT','CN','DN','BUD','APR','LC'
        ));
END $$;

COMMIT;
