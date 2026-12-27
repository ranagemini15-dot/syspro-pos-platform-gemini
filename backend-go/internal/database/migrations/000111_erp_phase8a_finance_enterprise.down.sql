-- 000111_erp_phase8a_finance_enterprise.down.sql

BEGIN;

DELETE FROM public.t_role_menu_access
WHERE menu_id IN (SELECT menu_id FROM public.t_menu WHERE form_name = 'frmERPFinanceEnterprise');

DELETE FROM public.t_menu WHERE form_name = 'frmERPFinanceEnterprise';

DROP TABLE IF EXISTS public.t_fin_rosetta_rule;
DROP TABLE IF EXISTS public.t_fin_rosetta_group;
DROP TABLE IF EXISTS public.t_fin_cf_rule;
DROP TABLE IF EXISTS public.t_fin_cross_budget;
DROP TABLE IF EXISTS public.t_fin_cash_advance;
DROP TABLE IF EXISTS public.t_fin_forex_reval;
DROP TABLE IF EXISTS public.t_fin_exchange_rate;
DROP TABLE IF EXISTS public.t_fin_currency;
DROP TABLE IF EXISTS public.t_fa_movement;
DROP TABLE IF EXISTS public.t_fa_depreciation_line;
DROP TABLE IF EXISTS public.t_fa_depreciation_run;
DROP TABLE IF EXISTS public.t_fa_asset;

DELETE FROM public.t_erp_doc_sequence WHERE doc_type IN ('FA','DEP','FXR','ADV','CBG');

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
            'MRP','CRQ','DMS'
        ));
END $$;

COMMIT;
