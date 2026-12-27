-- 000102_erp_phase3_p2p_pr_rfq_rtv_dn_landed_cost.down.sql
-- Rollback simetris ERP Fase 3 P2P

BEGIN;

DELETE FROM public.t_role_menu_access
WHERE menu_id IN (
    SELECT menu_id FROM public.t_menu
    WHERE LOWER(COALESCE(form_name, '')) = 'frmprocurementp2p'
       OR LOWER(COALESCE(web_route, '')) = '/backoffice/procurement-p2p'
);

DELETE FROM public.t_menu
WHERE LOWER(COALESCE(form_name, '')) = 'frmprocurementp2p'
   OR LOWER(COALESCE(web_route, '')) = '/backoffice/procurement-p2p';

ALTER TABLE public.t_fin_ap_bill
    DROP COLUMN IF EXISTS dp_applied_base,
    DROP COLUMN IF EXISTS debit_note_id;

ALTER TABLE public.t_scm_purchase_order
    DROP COLUMN IF EXISTS dp_paid_amount,
    DROP COLUMN IF EXISTS dp_amount,
    DROP COLUMN IF EXISTS rfq_id,
    DROP COLUMN IF EXISTS pr_id;

DROP TABLE IF EXISTS public.t_pur_landed_cost_item;
DROP TABLE IF EXISTS public.t_pur_landed_cost;
DROP TABLE IF EXISTS public.t_pur_return_dn_item;
DROP TABLE IF EXISTS public.t_pur_return_dn;
DROP TABLE IF EXISTS public.t_pur_rfq_quote;
DROP TABLE IF EXISTS public.t_pur_rfq_item;
DROP TABLE IF EXISTS public.t_pur_rfq;
DROP TABLE IF EXISTS public.t_pur_requisition_item;
DROP TABLE IF EXISTS public.t_pur_requisition;

DELETE FROM public.t_erp_doc_sequence WHERE doc_type = 'LC';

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
            'PR','RFQ','SQ','SO','DO','PICK','PUT','CN','DN','BUD','APR'
        ));
END $$;

COMMIT;
