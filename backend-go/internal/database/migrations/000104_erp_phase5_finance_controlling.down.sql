-- 000104_erp_phase5_finance_controlling.down.sql
-- Rollback simetris ERP Fase 5 Finance & Controlling

BEGIN;

DELETE FROM public.t_role_menu_access
WHERE menu_id IN (
    SELECT menu_id FROM public.t_menu
    WHERE LOWER(COALESCE(form_name, '')) = 'frmfinancecontrolling'
       OR LOWER(COALESCE(web_route, '')) = '/backoffice/finance-controlling'
);

DELETE FROM public.t_menu
WHERE LOWER(COALESCE(form_name, '')) = 'frmfinancecontrolling'
   OR LOWER(COALESCE(web_route, '')) = '/backoffice/finance-controlling';

ALTER TABLE public.t_erp_intercompany_tx
    DROP COLUMN IF EXISTS eliminated_in_consolidation,
    DROP COLUMN IF EXISTS buyer_ap_bill_id,
    DROP COLUMN IF EXISTS seller_ar_invoice_id;

DROP TABLE IF EXISTS public.t_fin_bank_statement_line;
DROP TABLE IF EXISTS public.t_fin_bank_statement;
DROP TABLE IF EXISTS public.t_fin_budget_line;
DROP TABLE IF EXISTS public.t_fin_budget;

DELETE FROM public.t_erp_doc_sequence WHERE doc_type = 'BST';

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
            'PR','RFQ','SQ','SO','DO','PICK','PUT','CN','DN','BUD','APR','LC','MOVE'
        ));
END $$;

COMMIT;
