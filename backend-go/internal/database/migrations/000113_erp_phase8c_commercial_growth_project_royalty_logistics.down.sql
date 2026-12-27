-- 000113_erp_phase8c_commercial_growth_project_royalty_logistics.down.sql

BEGIN;

DELETE FROM public.t_role_menu_access
WHERE menu_id IN (SELECT menu_id FROM public.t_menu WHERE form_name = 'frmERPCommercialGrowth');

DELETE FROM public.t_menu WHERE form_name = 'frmERPCommercialGrowth';

DROP TABLE IF EXISTS public.t_wms_scan_audit_log;
DROP TABLE IF EXISTS public.t_wms_qr_label;
DROP TABLE IF EXISTS public.t_wms_sub_location;
DROP TABLE IF EXISTS public.t_sls_incentive_run;
DROP TABLE IF EXISTS public.t_sls_incentive_rule;
DROP TABLE IF EXISTS public.t_sls_royalty_line;
DROP TABLE IF EXISTS public.t_sls_royalty_run;
DROP TABLE IF EXISTS public.t_sls_royalty_rule;
DROP TABLE IF EXISTS public.t_sls_funnel_lead;
DROP TABLE IF EXISTS public.t_sls_plan_target;
DROP TABLE IF EXISTS public.t_sls_plan;
DROP TABLE IF EXISTS public.t_prj_marketing_order;
DROP TABLE IF EXISTS public.t_prj_boq_item;
DROP TABLE IF EXISTS public.t_prj_boq;
DROP TABLE IF EXISTS public.t_prj_project;

DELETE FROM public.t_erp_doc_sequence WHERE doc_type IN ('PRJ','BOQ','MKO','RYL','INC','QRL');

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
            'EST','PB','RIU',
            'BOM','WO','WOCI','WOR','MWO',
            'MRP','CRQ','DMS',
            'FA','DEP','FXR','ADV','CBG',
            'QCI','NCR','PMT'
        ));
END $$;

COMMIT;
