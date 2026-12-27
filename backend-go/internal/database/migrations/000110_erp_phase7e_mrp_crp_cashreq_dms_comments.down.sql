-- 000110_erp_phase7e_mrp_crp_cashreq_dms_comments.down.sql
-- Rollback simetris untuk ERP Fase 7E

BEGIN;

DELETE FROM public.t_role_menu_access
WHERE menu_id IN (
    SELECT menu_id FROM public.t_menu
    WHERE LOWER(COALESCE(form_name, '')) = 'frmerpplanningdms'
       OR LOWER(COALESCE(web_route, '')) = '/backoffice/erp-planning-dms'
);

DELETE FROM public.t_menu
WHERE LOWER(COALESCE(form_name, '')) = 'frmerpplanningdms'
   OR LOWER(COALESCE(web_route, '')) = '/backoffice/erp-planning-dms';

DROP INDEX IF EXISTS public.idx_erp_doc_comment_lookup;
DROP TABLE IF EXISTS public.t_erp_doc_comment;
DROP TABLE IF EXISTS public.t_dms_document_rev;
DROP TABLE IF EXISTS public.t_dms_document;
DROP TABLE IF EXISTS public.t_fin_cash_request;
DROP TABLE IF EXISTS public.t_mrp_planned_order;
DROP TABLE IF EXISTS public.t_mrp_run;
DROP TABLE IF EXISTS public.t_mrp_item_policy;

DELETE FROM public.t_erp_doc_sequence WHERE doc_type IN ('MRP','CRQ','DMS');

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
            'BOM','WO','WOCI','WOR','MWO'
        ));
END $$;

COMMIT;
