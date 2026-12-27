-- 000107_erp_phase7b_commercial_marketplace_giro_tax.down.sql
-- Rollback simetris untuk ERP Fase 7B

BEGIN;

DELETE FROM public.t_role_menu_access
WHERE menu_id IN (
    SELECT menu_id FROM public.t_menu
    WHERE LOWER(COALESCE(form_name, '')) = 'frmerpcommercial'
       OR LOWER(COALESCE(web_route, '')) = '/backoffice/erp-commercial'
);

DELETE FROM public.t_menu
WHERE LOWER(COALESCE(form_name, '')) = 'frmerpcommercial'
   OR LOWER(COALESCE(web_route, '')) = '/backoffice/erp-commercial';

DROP TABLE IF EXISTS public.t_fin_tax_invoice;
DROP TABLE IF EXISTS public.t_fin_tax_invoice_series;
DROP TABLE IF EXISTS public.t_fin_giro_cheque;
DROP TABLE IF EXISTS public.t_mkt_settlement_order;
DROP TABLE IF EXISTS public.t_mkt_settlement_batch;
DROP TABLE IF EXISTS public.t_fin_ap_bill_grn_link;
DROP TABLE IF EXISTS public.t_fin_ar_invoice_do_link;

ALTER TABLE public.t_scm_purchase_order
    DROP COLUMN IF EXISTS po_kind,
    DROP COLUMN IF EXISTS blanket_valid_until,
    DROP COLUMN IF EXISTS blanket_ceiling_amount;

DROP TABLE IF EXISTS public.t_pur_order_schedule;
DROP TABLE IF EXISTS public.t_sls_order_schedule;

DELETE FROM public.t_erp_doc_sequence WHERE doc_type IN ('MKS','GIR','TI','AR_INV','AP_BIL');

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
            'ASM','SCT'
        ));
END $$;

COMMIT;
