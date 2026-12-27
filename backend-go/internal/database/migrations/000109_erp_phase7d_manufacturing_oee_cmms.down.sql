-- 000109_erp_phase7d_manufacturing_oee_cmms.down.sql
-- Rollback simetris untuk ERP Fase 7D

BEGIN;

DELETE FROM public.t_role_menu_access
WHERE menu_id IN (
    SELECT menu_id FROM public.t_menu
    WHERE LOWER(COALESCE(form_name, '')) = 'frmerpmanufacturing'
       OR LOWER(COALESCE(web_route, '')) = '/backoffice/erp-manufacturing'
);

DELETE FROM public.t_menu
WHERE LOWER(COALESCE(form_name, '')) = 'frmerpmanufacturing'
   OR LOWER(COALESCE(web_route, '')) = '/backoffice/erp-manufacturing';

DROP TABLE IF EXISTS public.t_cmms_maint_wo;
DROP TABLE IF EXISTS public.t_cmms_pm_schedule;
DROP TABLE IF EXISTS public.t_cmms_machine;
DROP TABLE IF EXISTS public.t_mfg_shopfloor_log;
DROP TABLE IF EXISTS public.t_mfg_wo_operation;
DROP TABLE IF EXISTS public.t_mfg_wo_material;
DROP TABLE IF EXISTS public.t_mfg_work_order;
DROP TABLE IF EXISTS public.t_mfg_routing_op;
DROP TABLE IF EXISTS public.t_mfg_routing;
DROP TABLE IF EXISTS public.t_mfg_work_center;
DROP TABLE IF EXISTS public.t_mfg_bom_item;
DROP TABLE IF EXISTS public.t_mfg_bom;

DELETE FROM public.t_erp_doc_sequence WHERE doc_type IN ('BOM','WO','WOCI','WOR','MWO');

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
            'PR','RFQ','SQ','SO','DO','PICK','PUT','CN','DN','BUD','APR','LC','MOVE','BST',
            'ASM','SCT',
            'MKS','GIR','TI','AR_INV','AP_BIL',
            'EST','PB','RIU'
        ));
END $$;

COMMIT;
