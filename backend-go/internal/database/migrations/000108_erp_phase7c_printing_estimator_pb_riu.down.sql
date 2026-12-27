-- 000108_erp_phase7c_printing_estimator_pb_riu.down.sql
-- Rollback simetris untuk ERP Fase 7C

BEGIN;

DELETE FROM public.t_role_menu_access
WHERE menu_id IN (
    SELECT menu_id FROM public.t_menu
    WHERE LOWER(COALESCE(form_name, '')) = 'frmerpprintingops'
       OR LOWER(COALESCE(web_route, '')) = '/backoffice/erp-printing-ops'
);

DELETE FROM public.t_menu
WHERE LOWER(COALESCE(form_name, '')) = 'frmerpprintingops'
   OR LOWER(COALESCE(web_route, '')) = '/backoffice/erp-printing-ops';

DROP TABLE IF EXISTS public.t_inv_unplanned_tx_item;
DROP TABLE IF EXISTS public.t_inv_unplanned_tx;
DROP TABLE IF EXISTS public.t_inv_internal_request_item;
DROP TABLE IF EXISTS public.t_inv_internal_request;
DROP TABLE IF EXISTS public.t_mfg_print_estimate_comp;
DROP TABLE IF EXISTS public.t_mfg_print_estimate;

DELETE FROM public.t_erp_doc_sequence WHERE doc_type IN ('EST','PB','RIU');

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
            'MKS','GIR','TI','AR_INV','AP_BIL'
        ));
END $$;

COMMIT;
