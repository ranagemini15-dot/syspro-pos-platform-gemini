-- 000100_erp_phase1_workflow_docflow_credit.down.sql
-- Rollback simetris ERP Fase 1

BEGIN;

DELETE FROM public.t_role_menu_access
WHERE menu_id IN (
    SELECT menu_id FROM public.t_menu
    WHERE LOWER(COALESCE(form_name, '')) = 'frmerpapprovals'
       OR LOWER(COALESCE(web_route, '')) = '/backoffice/approvals'
);

DELETE FROM public.t_menu
WHERE LOWER(COALESCE(form_name, '')) = 'frmerpapprovals'
   OR LOWER(COALESCE(web_route, '')) = '/backoffice/approvals';

DROP TABLE IF EXISTS public.t_erp_doc_link;
DROP TABLE IF EXISTS public.t_erp_approval_log;
DROP TABLE IF EXISTS public.t_erp_approval_request;
DROP TABLE IF EXISTS public.t_erp_approval_matrix;

ALTER TABLE public.t_suplier
    DROP COLUMN IF EXISTS credit_limit,
    DROP COLUMN IF EXISTS bank_account_name,
    DROP COLUMN IF EXISTS bank_account_no,
    DROP COLUMN IF EXISTS bank_name,
    DROP COLUMN IF EXISTS default_wht_rate,
    DROP COLUMN IF EXISTS default_wht_code,
    DROP COLUMN IF EXISTS is_pkp,
    DROP COLUMN IF EXISTS npwp;

ALTER TABLE public.t_customer
    DROP COLUMN IF EXISTS default_price_list_id,
    DROP COLUMN IF EXISTS customer_segment,
    DROP COLUMN IF EXISTS is_pkp,
    DROP COLUMN IF EXISTS npwp,
    DROP COLUMN IF EXISTS credit_hold_reason,
    DROP COLUMN IF EXISTS is_credit_hold,
    DROP COLUMN IF EXISTS payment_term_days,
    DROP COLUMN IF EXISTS credit_limit;

DELETE FROM public.t_erp_doc_sequence
WHERE doc_type IN ('PR','RFQ','SQ','SO','DO','PICK','PUT','CN','DN','BUD','APR');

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
            'ASN','STL','RTV','SINV'
        ));
END $$;

COMMIT;
