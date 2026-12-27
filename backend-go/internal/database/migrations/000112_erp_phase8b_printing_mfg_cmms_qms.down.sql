-- 000112_erp_phase8b_printing_mfg_cmms_qms.down.sql

BEGIN;

DELETE FROM public.t_role_menu_access
WHERE menu_id IN (SELECT menu_id FROM public.t_menu WHERE form_name = 'frmERPMfgQuality');

DELETE FROM public.t_menu WHERE form_name = 'frmERPMfgQuality';

DROP TABLE IF EXISTS public.t_qms_ncr;
DROP TABLE IF EXISTS public.t_qms_inspection_item;
DROP TABLE IF EXISTS public.t_qms_inspection;
DROP TABLE IF EXISTS public.t_cmms_meter_log;
DROP TABLE IF EXISTS public.t_cmms_pm_template_task;
DROP TABLE IF EXISTS public.t_cmms_pm_template;
DROP TABLE IF EXISTS public.t_mfg_reason_code;
DROP TABLE IF EXISTS public.t_mfg_tool;
DROP TABLE IF EXISTS public.t_mfg_bom_substitute;
DROP TABLE IF EXISTS public.t_prn_moq_tier;
DROP TABLE IF EXISTS public.t_prn_rate_bop_btkl;
DROP TABLE IF EXISTS public.t_prn_rate_finishing;
DROP TABLE IF EXISTS public.t_prn_rate_imposition;
DROP TABLE IF EXISTS public.t_prn_rate_plate;
DROP TABLE IF EXISTS public.t_prn_rate_paper;

DELETE FROM public.t_erp_doc_sequence WHERE doc_type IN ('QCI','NCR','PMT');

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
            'FA','DEP','FXR','ADV','CBG'
        ));
END $$;

COMMIT;
